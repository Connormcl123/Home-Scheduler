import { test } from "node:test";
import assert from "node:assert/strict";
import type { NetworkDevice, SpeedReading } from "@mirror-dashboard/shared";
import { agoText, branchColumns, chartTop, groupDevices, speedText, speedVerdict, splitColumns } from "../src/network/networkText";

const device = (over: Partial<NetworkDevice>): NetworkDevice => ({ mac: "a", ip: "192.168.1.2", name: null, kind: "other", online: true, privateAddress: false, firstSeen: "", lastSeen: "", ...over });

test("the map has a branch only for kinds the house has", () => {
  const groups = groupDevices([device({ kind: "tv" }), device({ kind: "phone", online: false }), device({ kind: "phone" })]);
  assert.deepEqual(groups.map((group) => [group.kind, group.online, group.devices.length]), [["phone", 1, 2], ["tv", 1, 1]]);
});

test("a long branch spreads over the spare columns", () => {
  assert.deepEqual(branchColumns([4, 3, 4, 10, 3]), [1, 1, 1, 2, 1]);
  assert.deepEqual(branchColumns([4, 3]), [1, 1]);
  assert.deepEqual(branchColumns([]), []);
  assert.deepEqual(splitColumns([1, 2, 3, 4, 5], 2), [[1, 2, 3], [4, 5]]);
});

test("times read as a person would say them", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const said = ["2026-12-29T12:00:00Z", "2026-12-29T11:45:00Z", "2026-12-29T11:00:00Z", "2026-12-26T12:00:00Z"].map((at) => agoText(at, now));
  assert.deepEqual(said, ["just now", "15 min ago", "1 hour ago", "3 days ago"]);
});

test("speeds are rounded and explained", () => {
  assert.deepEqual([speedText(412.4), speedText(3.2)], ["412", "3.2"]);
  assert.equal(speedVerdict(412), "Plenty for the whole house at once");
  assert.equal(speedVerdict(50), "Enough for about 3 4K shows at once");
  assert.equal(speedVerdict(2), "Slow: shows may stop to load");
});

test("the chart ends at a round number above the fastest test", () => {
  const at = (downMbps: number) => chartTop([{ measuredAt: "", downMbps, upMbps: 1, pingMs: 1 } as SpeedReading]);
  assert.deepEqual([at(87), at(312), at(400), at(940)], [100, 400, 400, 1000]);
});
