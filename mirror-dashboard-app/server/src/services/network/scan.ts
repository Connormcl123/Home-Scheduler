import { execFile } from "node:child_process";
import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";
import { networkInterfaces } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { parseDefaultRoute, parseNeighbours, readableHostname, sweepAddresses } from "./devices.js";

export type FoundDevice = { mac: string; ip: string; hostname: string | null };
export type ScanResult = { gateway: string; devices: FoundDevice[] };

/** Long enough for the kernel to re-ask an address it already knew (5s) and give up on it (3s). */
const SETTLE_MS = 10_000;

function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 5000 }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });
}

/** One byte to every address: the kernel has to find out who holds each one, and no root is needed. */
async function knock(addresses: string[]): Promise<void> {
  const socket = createSocket("udp4");
  socket.on("error", () => undefined);
  try {
    for (let start = 0; start < addresses.length; start += 32) {
      await Promise.all(addresses.slice(start, start + 32).map((ip) => new Promise<void>((resolve) => {
        socket.send(Buffer.from([0]), 9, ip, () => resolve());
      })));
      await sleep(50);
    }
  } finally {
    socket.close();
  }
}

/**
 * Finds everything on the home network from the Pi: knock on each address, read
 * which ones answered, then ask the router what it calls them. The router's
 * guest Wi-Fi is walled off and cannot be seen from here.
 */
export async function scanNetwork(): Promise<ScanResult> {
  if (process.platform !== "linux") throw new Error("Devices can only be found from the Pi.");
  const route = parseDefaultRoute(await run("ip", ["-4", "route", "show", "default"]));
  const own = route && networkInterfaces()[route.iface]?.find((entry) => entry.family === "IPv4");
  if (!route || !own) throw new Error("The Pi is not connected to the router.");

  await knock(sweepAddresses(own.address));
  await sleep(SETTLE_MS);
  const neighbours = parseNeighbours(await run("ip", ["-4", "neigh", "show", "dev", route.iface]));

  const names = new Resolver({ timeout: 2000, tries: 1 });
  names.setServers([route.gateway]);
  const devices = await Promise.all(neighbours.filter((entry) => entry.ip !== route.gateway).map(async (entry) => {
    const [hostname] = await names.reverse(entry.ip).catch(() => []);
    return { ...entry, hostname: readableHostname(hostname) };
  }));
  devices.push({ mac: own.mac.toLowerCase(), ip: own.address, hostname: "Home dashboard" });
  return { gateway: route.gateway, devices };
}
