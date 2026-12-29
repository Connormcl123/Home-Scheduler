import { Agent, request as httpsRequest } from "node:https";
import { connect } from "node:net";

export type SpeedResult = { downMbps: number; upMbps: number; pingMs: number };

const HOST = "speed.cloudflare.com";
const MB = 1_000_000;

/** Bounds on one test, so four a day stay near half a gigabyte however fast the line is. */
export const DOWN = { workers: 4, chunk: 10 * MB, budget: 100 * MB, maxMs: 8000 };
export const UP = { workers: 3, chunk: 2 * MB, budget: 30 * MB, maxMs: 6000 };

export function mbps(bytes: number, ms: number): number {
  return ms > 0 ? Math.round((bytes * 8) / ms / 100) / 10 : 0;
}

/** Milliseconds to open a connection, or null if it did not open. */
export function connectTime(host: string, port = 443, timeoutMs = 3000): Promise<number | null> {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = connect({ host, port });
    const finish = (value: number | null) => { socket.destroy(); resolve(value); };
    socket.setTimeout(timeoutMs, () => finish(null));
    socket.once("connect", () => finish(performance.now() - start));
    socket.once("error", () => finish(null));
  });
}

/** Two unrelated companies' addresses, no DNS: both silent means the internet is down, not one site. */
export async function isOnline(): Promise<boolean> {
  const answers = await Promise.all([connectTime("1.1.1.1"), connectTime("8.8.8.8")]);
  return answers.some((answer) => answer !== null);
}

async function measurePing(): Promise<number> {
  const times: number[] = [];
  await connectTime(HOST); // the first one includes looking the name up
  for (let i = 0; i < 5; i += 1) {
    const time = await connectTime(HOST);
    if (time !== null) times.push(time);
  }
  if (!times.length) throw new Error("The speed test server did not answer.");
  return Math.round(times.sort((a, b) => a - b)[Math.floor(times.length / 2)]);
}

/** The free test server allows only so much an hour from one house. */
export class SpeedLimitError extends Error {}

/** One request to the test server: sends `body` if there is one, and reports each part of the answer. */
export type Transfer = (path: string, options: { body?: Buffer; signal: AbortSignal; onData?: (bytes: number) => void }) => Promise<void>;

/**
 * Gives a phase its own connections, closed when it ends. With fetch, whose
 * connections are shared, an upload that reuses a download's never finishes.
 */
export async function withConnections<T>(use: (transfer: Transfer) => Promise<T>): Promise<T> {
  const agent = new Agent({ keepAlive: true });
  try {
    return await use((path, { body, signal, onData }) => new Promise((resolve, reject) => {
      const request = httpsRequest({ host: HOST, path, agent, signal, method: body ? "POST" : "GET", headers: body ? { "Content-Length": body.length } : {} }, (response) => {
        response.on("error", reject);
        response.on("data", (part: Buffer) => { if (response.statusCode === 200) onData?.(part.length); });
        if (response.statusCode === 429) reject(new SpeedLimitError("The speed test server asked for a break."));
        response.on("end", () => (response.statusCode === 200 ? resolve() : reject(new Error(`The speed test server answered ${response.statusCode}.`))));
      });
      request.on("error", reject);
      request.end(body);
    }));
  } finally {
    agent.destroy();
  }
}

export async function measureDownload(transfer: Transfer, limits = DOWN): Promise<number> {
  const start = performance.now();
  const stop = AbortSignal.timeout(limits.maxMs);
  let asked = 0;
  let received = 0;
  await Promise.all(Array.from({ length: limits.workers }, async () => {
    while (asked < limits.budget && !stop.aborted) {
      asked += limits.chunk;
      try {
        await transfer(`/__down?bytes=${limits.chunk}`, { signal: stop, onData: (bytes) => { received += bytes; } });
      } catch (error) {
        if (!stop.aborted) throw error; // running out of time is how a slow line ends the test
      }
    }
  }));
  if (!received) throw new Error("Nothing was downloaded.");
  return mbps(received, performance.now() - start);
}

export async function measureUpload(transfer: Transfer, limits = UP): Promise<number> {
  const start = performance.now();
  const body = Buffer.alloc(limits.chunk);
  let asked = 0;
  let sent = 0;
  // An upload that has started is let finish, since only whole ones can be counted.
  const giveUp = AbortSignal.timeout(limits.maxMs * 5);
  await Promise.all(Array.from({ length: limits.workers }, async () => {
    while (asked < limits.budget && performance.now() - start < limits.maxMs) {
      asked += limits.chunk;
      await transfer("/__up", { body, signal: giveUp });
      sent += limits.chunk;
    }
  }));
  return mbps(sent, performance.now() - start);
}

export async function runSpeedTest(): Promise<SpeedResult> {
  const pingMs = await measurePing();
  const downMbps = await withConnections((transfer) => measureDownload(transfer));
  const upMbps = await withConnections((transfer) => measureUpload(transfer));
  return { downMbps, upMbps, pingMs };
}
