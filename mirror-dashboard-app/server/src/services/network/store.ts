import type { NetworkDevice, NetworkDeviceKind, SpeedReading } from "@mirror-dashboard/shared";
import { getDb } from "../../db.js";
import { guessKind, isPrivateMac } from "./devices.js";
import type { FoundDevice } from "./scan.js";
import type { SpeedResult } from "./speed.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Sleeping phones miss a sweep now and then, so one is only gone after two in a row. */
export const ONLINE_FOR_MS = 12 * MINUTE;
const LISTED_FOR_MS = 7 * DAY;
const HISTORY_MS = 7 * DAY;

type DeviceRow = { mac: string; ip: string; hostname: string | null; name: string | null; kind: NetworkDeviceKind | null; first_seen: string; last_seen: string };

export async function recordScan(devices: FoundDevice[], now: Date): Promise<void> {
  const db = await getDb();
  const at = now.toISOString();
  for (const device of devices) {
    await db.run(
      `INSERT INTO network_devices (mac, ip, hostname, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(mac) DO UPDATE SET ip = excluded.ip, hostname = COALESCE(excluded.hostname, network_devices.hostname), last_seen = excluded.last_seen`,
      device.mac, device.ip, device.hostname, at, at
    );
  }
}

/** Everything seen this week: connected ones first, then by name. */
export async function listDevices(now: Date): Promise<NetworkDevice[]> {
  const db = await getDb();
  const rows = await db.all<DeviceRow[]>("SELECT * FROM network_devices WHERE last_seen >= ?", new Date(now.getTime() - LISTED_FOR_MS).toISOString());
  return rows.map((row) => ({
    mac: row.mac,
    ip: row.ip,
    name: row.name ?? row.hostname,
    kind: row.kind ?? guessKind(row.name ?? row.hostname),
    online: now.getTime() - Date.parse(row.last_seen) <= ONLINE_FOR_MS,
    privateAddress: isPrivateMac(row.mac),
    firstSeen: row.first_seen,
    lastSeen: row.last_seen
  })).sort((a, b) => Number(b.online) - Number(a.online)
    || Number(b.name !== null) - Number(a.name !== null)
    || (a.name ?? a.ip).localeCompare(b.name ?? b.ip, undefined, { numeric: true }));
}

/** An empty name goes back to what the router calls the device. */
export async function editDevice(mac: string, edit: { name?: string; kind?: NetworkDeviceKind }): Promise<boolean> {
  const db = await getDb();
  const row = await db.get<DeviceRow>("SELECT * FROM network_devices WHERE mac = ?", mac);
  if (!row) return false;
  const name = edit.name === undefined ? row.name : edit.name.trim().slice(0, 60) || null;
  await db.run("UPDATE network_devices SET name = ?, kind = ? WHERE mac = ?", name, edit.kind ?? row.kind, mac);
  return true;
}

export async function recordSpeed(result: SpeedResult, now: Date): Promise<void> {
  const db = await getDb();
  await db.run("INSERT INTO speed_tests (measured_at, down_mbps, up_mbps, ping_ms) VALUES (?, ?, ?, ?)", now.toISOString(), result.downMbps, result.upMbps, result.pingMs);
  await db.run("DELETE FROM speed_tests WHERE measured_at < ?", new Date(now.getTime() - 60 * DAY).toISOString());
}

/** This week's tests, oldest first; always at least the last one there was. */
export async function listSpeeds(now: Date): Promise<SpeedReading[]> {
  const db = await getDb();
  return db.all<SpeedReading[]>(
    `SELECT measured_at AS measuredAt, down_mbps AS downMbps, up_mbps AS upMbps, ping_ms AS pingMs FROM speed_tests
     WHERE measured_at >= ? OR id = (SELECT MAX(id) FROM speed_tests) ORDER BY measured_at`,
    new Date(now.getTime() - HISTORY_MS).toISOString()
  );
}
