import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import type { Transfer } from "../../src/services/network/speed.js";

const dir = mkdtempSync(path.join(tmpdir(), "network-"));
process.env.DATABASE_PATH = path.join(dir, "test.sqlite");
const { getDb } = await import("../../src/db.js");
const { createNetworkMonitor } = await import("../../src/services/network/monitor.js");
const { createNetworkRouter } = await import("../../src/services/network/routes.js");
const { measureDownload, measureUpload, mbps } = await import("../../src/services/network/speed.js");

test.after(async () => {
  await (await getDb()).close();
  rmSync(dir, { recursive: true, force: true });
});

const PHONE = { mac: "fa:6a:72:08:c2:45", ip: "192.168.1.70", hostname: "Connors iPhone" };
const PLUG = { mac: "2c:f4:32:a3:30:a7", ip: "192.168.1.71", hostname: null };

async function setup(overrides = {}) {
  const db = await getDb();
  await db.exec("DELETE FROM network_devices; DELETE FROM speed_tests;");
  const clock = { now: new Date("2026-12-29T12:00:00.000Z") };
  const home = { devices: [PHONE, PLUG] };
  let tests = 0;
  const monitor = createNetworkMonitor({
    scan: async () => ({ gateway: "192.168.1.254", devices: home.devices }),
    speed: async () => { tests += 1; return { downMbps: 412.5, upMbps: 40, pingMs: 12 }; },
    online: async () => true,
    now: () => clock.now,
    ...overrides
  });
  const later = (minutes: number) => { clock.now = new Date(clock.now.getTime() + minutes * 60_000); };
  return { monitor, home, later, tests: () => tests };
}

test("a device that misses one sweep stays connected, and two sweeps show it gone", async () => {
  const { monitor, home, later } = await setup();
  await monitor.scan();
  home.devices = [PLUG];
  const phone = async () => (await monitor.overview()).devices.find((device) => device.mac === PHONE.mac);
  later(5);
  await monitor.scan();
  assert.equal((await phone())?.online, true);
  later(10);
  await monitor.scan();
  assert.equal((await phone())?.online, false);
  later(8 * 24 * 60);
  assert.equal(await phone(), undefined, "a week later it is no longer listed");
});

test("a failed scan keeps the devices already known and says why", async () => {
  const { monitor } = await setup();
  await monitor.scan();
  const broken = createNetworkMonitor({ scan: async () => { throw new Error("no router"); }, speed: async () => { throw new Error("x"); }, online: async () => false, now: () => new Date("2026-12-29T12:01:00.000Z") });
  await broken.scan();
  await broken.checkOnline();
  await broken.testSpeed();
  const overview = await broken.overview();
  assert.equal(overview.devices.length, 2);
  assert.equal(overview.scanError, "no router");
  assert.equal(overview.online, false);
  assert.equal(overview.speedError, "The last speed test did not finish.");
  assert.equal(overview.scanning || overview.testing, false);
});

test("speed is tested every six hours, not on every restart, and never twice at once", async () => {
  const { monitor, later, tests } = await setup();
  await monitor.testSpeedIfDue();
  await monitor.testSpeedIfDue();
  assert.equal(tests(), 1);
  later(6 * 60);
  await monitor.testSpeedIfDue();
  assert.equal(tests(), 2);
  await Promise.all([monitor.testSpeed(), monitor.testSpeed()]);
  assert.equal(tests(), 3);
  assert.deepEqual((await monitor.overview()).speeds[0], { measuredAt: "2026-12-29T12:00:00.000Z", downMbps: 412.5, upMbps: 40, pingMs: 12 });
});

test("a device can be named and sorted from the wall, and a later scan keeps that", async () => {
  const { monitor } = await setup();
  await monitor.scan();
  const app = express();
  app.use(express.json());
  app.use("/api/network", createNetworkRouter(monitor));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const patch = (mac: string, body: unknown) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/network/devices/${mac}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    assert.equal((await patch(PLUG.mac, { name: " Porch light ", kind: "home" })).status, 200);
    assert.equal((await patch(PLUG.mac, { kind: "toaster" })).status, 400);
    assert.equal((await patch("00:00:00:00:00:00", { name: "x" })).status, 404);
    await monitor.scan();
    const find = async (mac: string) => (await monitor.overview()).devices.find((device) => device.mac === mac);
    assert.deepEqual([(await find(PLUG.mac))?.name, (await find(PLUG.mac))?.kind], ["Porch light", "home"]);
    await patch(PHONE.mac, { name: "Dad" });
    await patch(PHONE.mac, { name: "" });
    assert.equal((await find(PHONE.mac))?.name, "Connors iPhone", "clearing a name goes back to the router's");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("speed is bits per second over the whole transfer, within its data budget", async () => {
  assert.equal(mbps(12_500_000, 1000), 100);
  let asked = 0;
  const limits = { workers: 2, chunk: 1000, budget: 5000, maxMs: 2000 };
  const fake: Transfer = async (_path, { onData }) => { asked += 1; onData?.(1000); };
  assert.ok((await measureDownload(fake, limits)) > 0);
  assert.equal(asked, 5);
  assert.ok((await measureUpload(fake, limits)) > 0);
  const refused: Transfer = async () => { throw new Error("answered 429"); };
  await assert.rejects(measureDownload(refused, limits), /429/);
});

test("a failed test waits an hour before using more data", async () => {
  let tries = 0;
  const { monitor, later } = await setup({ speed: async () => { tries += 1; throw new Error("cut off"); } });
  await monitor.testSpeedIfDue();
  later(15);
  await monitor.testSpeedIfDue();
  assert.equal(tries, 1);
  later(45);
  await monitor.testSpeedIfDue();
  assert.equal(tries, 2);
});
