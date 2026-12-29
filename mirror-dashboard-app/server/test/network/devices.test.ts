import { test } from "node:test";
import assert from "node:assert/strict";
import { guessKind, isPrivateMac, parseDefaultRoute, parseNeighbours, readableHostname, sweepAddresses } from "../../src/services/network/devices.js";

test("only addresses that answered the sweep count as devices", () => {
  const text = [
    "192.168.1.254 lladdr 14:55:B9:06:0d:15 router REACHABLE",
    "192.168.1.70 dev wlan0 lladdr aa:bb:cc:dd:ee:01 STALE ",
    "192.168.1.71 dev wlan0 lladdr aa:bb:cc:dd:ee:02 PROBE",
    "192.168.1.72 dev wlan0 FAILED",
    "192.168.1.73 dev wlan0 INCOMPLETE",
    ""
  ].join("\n");
  assert.deepEqual(parseNeighbours(text), [
    { ip: "192.168.1.254", mac: "14:55:b9:06:0d:15" },
    { ip: "192.168.1.70", mac: "aa:bb:cc:dd:ee:01" }
  ]);
});

test("the router and its interface come from the default route", () => {
  assert.deepEqual(parseDefaultRoute("default via 192.168.1.254 dev wlan0 proto dhcp src 192.168.1.199 metric 600 \n"), { gateway: "192.168.1.254", iface: "wlan0" });
  assert.equal(parseDefaultRoute(""), null);
});

test("the sweep covers the block except the Pi itself", () => {
  const addresses = sweepAddresses("192.168.1.199");
  assert.equal(addresses.length, 253);
  assert.equal(addresses.includes("192.168.1.199"), false);
  assert.equal(addresses.at(-1), "192.168.1.254");
});

test("router names are tidied, and names made from the address are dropped", () => {
  assert.equal(readableHostname("Connors-iPhone.attlocal.net"), "Connors iPhone");
  assert.equal(readableHostname("mediabox.attlocal.net"), "mediabox");
  for (const none of [undefined, "", "unknown2cf432a330a7.attlocal.net", "2c-f4-32-a3-30-a7", "*"]) assert.equal(readableHostname(none), null, String(none));
});

test("the kind is guessed from the name", () => {
  const cases: Array<[string | null, string]> = [["Connors iPhone", "phone"], ["Living Room Roku", "tv"], ["mediabox", "tv"], ["DESKTOP 4KQ1", "computer"], ["Ring Doorbell", "home"], ["ESP A330A7", "home"], ["Zebra", "other"], [null, "other"]];
  for (const [name, kind] of cases) assert.equal(guessKind(name), kind, String(name));
});

test("a phone's made-up address is recognised", () => {
  assert.equal(isPrivateMac("fa:6a:72:08:c2:45"), true);
  assert.equal(isPrivateMac("2c:f4:32:a3:30:a7"), false);
});

test("smart home devices are recognised by the names seen in this house", () => {
  for (const name of ["KL125", "Rest2ndGen 7ED9AA", "lwip0", "espressif"]) assert.equal(guessKind(name), "home", name);
  for (const name of ["Front", "Linux", "Restaurant"]) assert.equal(guessKind(name), "other", name);
});
