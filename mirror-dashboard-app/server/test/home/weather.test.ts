import { test } from "node:test";
import assert from "node:assert/strict";
import { readWeather } from "../../src/services/weather.js";

const body = (temperature: number) => ({
  current: { temperature_2m: temperature, apparent_temperature: 15, wind_speed_10m: 4, weather_code: 0 },
  daily: { time: ["2026-12-31"], temperature_2m_max: [42], temperature_2m_min: [22], weather_code: [3] }
});
const answer = (temperature: number) => (async () => new Response(JSON.stringify(body(temperature)))) as unknown as typeof fetch;
const down = (async () => { throw new Error("fetch failed"); }) as unknown as typeof fetch;
const at = (minute: number) => () => new Date(2026, 11, 31, 8, minute);

test("a failed lookup keeps the last real reading and says when it was", async () => {
  const place = { latitude: "1", longitude: "1", timezone: "UTC" };
  await readWeather(place, answer(22), at(0));
  const kept = await readWeather(place, down, at(15));
  assert.equal(kept?.current.temperature, 22);
  assert.equal(kept?.asOf, at(0)().toISOString());
});

test("with no reading yet there is no weather, never invented numbers", async () => {
  assert.equal(await readWeather({ latitude: "2", longitude: "2", timezone: "UTC" }, down, at(0)), null);
});

test("a dropped connection is tried again", async () => {
  let calls = 0;
  const flaky = (async () => { calls += 1; if (calls < 3) throw new Error("timeout"); return new Response(JSON.stringify(body(70))); }) as unknown as typeof fetch;
  assert.equal((await readWeather({ latitude: "3", longitude: "3", timezone: "UTC" }, flaky, at(0)))?.current.temperature, 70);
});

test("another town never shows the last town's weather", async () => {
  await readWeather({ latitude: "4", longitude: "4", timezone: "UTC" }, answer(22), at(0));
  assert.equal(await readWeather({ latitude: "5", longitude: "5", timezone: "UTC" }, down, at(1)), null);
});
