import type { NetworkDeviceKind } from "@mirror-dashboard/shared";

export const DEVICE_KINDS: NetworkDeviceKind[] = ["phone", "computer", "tv", "home", "other"];

export type Neighbour = { ip: string; mac: string };

/**
 * Who answered, from `ip -4 neigh show`. The sweep has just written to every
 * address, so an entry the kernel is still unsure of (FAILED, INCOMPLETE,
 * PROBE, DELAY) did not reply.
 */
export function parseNeighbours(text: string): Neighbour[] {
  const found: Neighbour[] = [];
  for (const line of text.split("\n")) {
    const match = /^(\d+\.\d+\.\d+\.\d+)\s.*\blladdr ([0-9a-f:]{17})\b.*\b(REACHABLE|STALE|PERMANENT)\b/i.exec(line.trim());
    if (match) found.push({ ip: match[1], mac: match[2].toLowerCase() });
  }
  return found;
}

/** The router's address and the interface that leads to it, from `ip -4 route show default`. */
export function parseDefaultRoute(text: string): { gateway: string; iface: string } | null {
  const match = /^default via (\d+\.\d+\.\d+\.\d+) dev (\S+)/m.exec(text);
  return match ? { gateway: match[1], iface: match[2] } : null;
}

/** Every other address in the home's block of 254; a larger network is only swept near the Pi. */
export function sweepAddresses(own: string): string[] {
  const [a, b, c] = own.split(".");
  return Array.from({ length: 254 }, (_, index) => `${a}.${b}.${c}.${index + 1}`).filter((ip) => ip !== own);
}

/** "Connors-iPhone.attlocal.net" to "Connors iPhone"; null when the router only made a name up from the MAC. */
export function readableHostname(hostname: string | undefined): string | null {
  const host = (hostname ?? "").split(".")[0].trim();
  if (!host || /^(unknown|dhcp|host|ip|\*)?[-_]?([0-9a-f]{2}[-_:]?){4,6}$/i.test(host) || /^(unknown|localhost|\*)$/i.test(host)) return null;
  return host.replace(/[-_]+/g, " ").trim().slice(0, 60) || null;
}

const KIND_WORDS: Array<[NetworkDeviceKind, RegExp]> = [
  ["tv", /\b(tv|appletv|roku|fire ?tv|firestick|aft\w+|chromecast|shield|bravia|webos|samsung ?tv|mediabox|kodi|xbox|playstation|ps[45]|nintendo|switch|sonos|homepod)\b|roku|chromecast/i],
  ["phone", /iphone|ipad|android|galaxy|pixel|\bphone\b|tablet|kindle|\bwatch\b|\bsm [a-z]\d/i],
  ["computer", /macbook|imac|mac ?mini|laptop|desktop|\bpc\b|windows|thinkpad|surface|raspberry|raspberrypi|\blt \w+|printer|epson|canon|brother|^hp/i],
  ["home", /\b(echo|alexa|amazon|nest|ring|doorbell|camera|\bcam\b|thermostat|ecobee|plug|bulb|light|lamp|hue|wyze|kasa|tapo|tuya|esp|shelly|wemo|vacuum|roomba|roborock|washer|dryer|fridge|oven|garage|myq|hub|sensor|hatch|k[lps]\d{2,3}\b|rest ?\d|lwip)/i]
];

export function guessKind(name: string | null): NetworkDeviceKind {
  if (!name) return "other";
  return KIND_WORDS.find(([, words]) => words.test(name))?.[0] ?? "other";
}

/** Phones hide their real address behind a made-up one, marked by this bit. */
export function isPrivateMac(mac: string): boolean {
  return (Number.parseInt(mac.slice(0, 2), 16) & 2) === 2;
}

export function isMac(value: string): boolean {
  return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(value);
}
