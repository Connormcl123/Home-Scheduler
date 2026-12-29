import type { NetworkOverview } from "@mirror-dashboard/shared";
import { scanNetwork, type ScanResult } from "./scan.js";
import { isOnline, runSpeedTest, SpeedLimitError, type SpeedResult } from "./speed.js";
import { listDevices, listSpeeds, recordScan, recordSpeed } from "./store.js";

const MINUTE = 60_000;
export const SPEED_EVERY_MS = 6 * 60 * MINUTE;
/** A failed test may still have used its data, so it is not tried again straight away. */
const SPEED_RETRY_MS = 60 * MINUTE;

export type MonitorDeps = {
  scan: () => Promise<ScanResult>;
  speed: () => Promise<SpeedResult>;
  online: () => Promise<boolean>;
  now: () => Date;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Watches the home network: who is on it, whether the internet answers, and how fast it is. */
export function createNetworkMonitor(deps: MonitorDeps = { scan: scanNetwork, speed: runSpeedTest, online: isOnline, now: () => new Date() }) {
  let online: boolean | null = null;
  let gateway: string | null = null;
  let lastScanAt: string | null = null;
  let scanError: string | null = null;
  let speedError: string | null = null;
  let speedFailedAt = 0;
  let scanning: Promise<void> | null = null;
  let testing: Promise<void> | null = null;

  async function checkOnline() {
    online = await deps.online();
  }

  /** A second request joins the scan or test already running instead of starting another. */
  function scan(): Promise<void> {
    scanning ??= (async () => {
      try {
        const result = await deps.scan();
        const now = deps.now();
        await recordScan(result.devices, now);
        gateway = result.gateway;
        lastScanAt = now.toISOString();
        scanError = null;
      } catch (error) {
        scanError = message(error);
      } finally {
        scanning = null;
      }
    })();
    return scanning;
  }

  function testSpeed(): Promise<void> {
    testing ??= (async () => {
      try {
        await recordSpeed(await deps.speed(), deps.now());
        speedError = null;
      } catch (error) {
        console.error("Speed test failed:", message(error));
        speedError = error instanceof SpeedLimitError ? "Too many tests this hour. Try again in an hour." : "The last speed test did not finish.";
        speedFailedAt = deps.now().getTime();
      } finally {
        testing = null;
      }
    })();
    return testing;
  }

  /** The last test is read from the database, so a restart does not run another. */
  async function testSpeedIfDue() {
    const latest = (await listSpeeds(deps.now())).at(-1);
    if (latest && deps.now().getTime() - Date.parse(latest.measuredAt) < SPEED_EVERY_MS) return;
    if (deps.now().getTime() - speedFailedAt < SPEED_RETRY_MS) return;
    if (online !== false) await testSpeed();
  }

  async function overview(): Promise<NetworkOverview> {
    const now = deps.now();
    return {
      online, gateway, lastScanAt, scanError, speedError,
      scanning: scanning !== null,
      testing: testing !== null,
      devices: await listDevices(now),
      speeds: await listSpeeds(now)
    };
  }

  function start() {
    const every = (ms: number, first: number, job: () => Promise<void>) => {
      const tick = () => { job().catch((error) => console.error("Network check failed:", message(error))); };
      setTimeout(tick, first).unref();
      setInterval(tick, ms).unref();
    };
    every(MINUTE, 1000, checkOnline);
    every(5 * MINUTE, 15_000, scan);
    every(15 * MINUTE, 90_000, testSpeedIfDue);
  }

  return { checkOnline, scan, testSpeed, testSpeedIfDue, overview, start };
}

export type NetworkMonitor = ReturnType<typeof createNetworkMonitor>;
