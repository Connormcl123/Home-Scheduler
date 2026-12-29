import express from "express";
import { DEVICE_KINDS, isMac } from "./devices.js";
import type { NetworkMonitor } from "./monitor.js";
import { editDevice } from "./store.js";

export function createNetworkRouter(monitor: Pick<NetworkMonitor, "overview" | "scan" | "testSpeed">): express.Router {
  const router = express.Router();

  router.get("/", async (_req, res) => {
    res.json(await monitor.overview());
  });

  // Both take many seconds, so they answer at once; the panel polls while scanning or testing is true.
  router.post("/scan", async (_req, res) => {
    void monitor.scan();
    res.status(202).json(await monitor.overview());
  });

  router.post("/speed", async (_req, res) => {
    void monitor.testSpeed();
    res.status(202).json(await monitor.overview());
  });

  router.patch("/devices/:mac", async (req, res) => {
    const { name, kind } = (req.body ?? {}) as { name?: unknown; kind?: unknown };
    if (name !== undefined && typeof name !== "string") return res.status(400).json({ error: "The name must be text." });
    const known = DEVICE_KINDS.find((entry) => entry === kind);
    if (kind !== undefined && !known) return res.status(400).json({ error: "That is not a kind of device." });
    if (!isMac(req.params.mac) || !(await editDevice(req.params.mac, { name, kind: known }))) return res.status(404).json({ error: "That device is gone." });
    res.json(await monitor.overview());
  });

  return router;
}
