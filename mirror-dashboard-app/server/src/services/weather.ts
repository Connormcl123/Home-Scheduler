import type { WeatherSummary } from "@mirror-dashboard/shared";
import { getSettings } from "./settings.js";

const weatherLabels: Record<number, string> = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Cloudy",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  80: "Rain showers",
  81: "Rain showers",
  82: "Heavy showers",
  95: "Thunderstorm"
};

const FRESH_MS = 4 * 60_000;
const ATTEMPTS = 3;

/** The latest real reading for each place, so a dropped connection never blanks or invents the weather. */
const readings = new Map<string, WeatherSummary>();

export type WeatherPlace = { latitude: string; longitude: string; timezone: string };

/** The current weather, else the last real reading (see `asOf`), else null. Never made-up numbers. */
export async function getWeather(): Promise<WeatherSummary | null> {
  const settings = await getSettings();
  return readWeather({ latitude: settings.weatherLatitude, longitude: settings.weatherLongitude, timezone: settings.weatherTimezone });
}

export async function readWeather(place: WeatherPlace, fetchImpl: typeof fetch = fetch, now: () => Date = () => new Date()): Promise<WeatherSummary | null> {
  const key = `${place.latitude},${place.longitude}`;
  const last = readings.get(key) ?? null;
  if (last?.asOf && now().getTime() - new Date(last.asOf).getTime() < FRESH_MS) return last;

  let failure: unknown;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      const reading = await fetchWeather(place, fetchImpl, now());
      readings.set(key, reading);
      return reading;
    } catch (error) {
      failure = error;
    }
  }
  console.warn(`Open-Meteo unavailable, ${last ? `keeping the reading from ${last.asOf}` : "no reading yet"}:`, failure instanceof Error ? failure.message : failure);
  return last;
}

async function fetchWeather(place: WeatherPlace, fetchImpl: typeof fetch, now: Date): Promise<WeatherSummary> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", place.latitude);
  url.searchParams.set("longitude", place.longitude);
  url.searchParams.set("timezone", place.timezone);
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("wind_speed_unit", "mph");
  url.searchParams.set("current", "temperature_2m,apparent_temperature,wind_speed_10m,weather_code");
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,weather_code");

  // Connections to it sometimes hang, and a fresh one then works, so give up early and try again.
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(4_000) });
  if (!response.ok) throw new Error(`Open-Meteo fetch failed: ${response.status}`);
  const data: any = await response.json();

  return {
    locationName: "Home",
    asOf: now.toISOString(),
    current: {
      temperature: Math.round(data.current.temperature_2m),
      apparentTemperature: Math.round(data.current.apparent_temperature),
      windSpeed: Math.round(data.current.wind_speed_10m),
      weatherCode: data.current.weather_code,
      description: weatherLabel(data.current.weather_code)
    },
    daily: data.daily.time.slice(0, 5).map((date: string, index: number) => ({
      date,
      high: Math.round(data.daily.temperature_2m_max[index]),
      low: Math.round(data.daily.temperature_2m_min[index]),
      weatherCode: data.daily.weather_code[index],
      description: weatherLabel(data.daily.weather_code[index])
    }))
  };
}

export async function getWeatherProviderStatus() {
  return {
    provider: "open-meteo",
    configured: true,
    message: "Open-Meteo weather provider enabled; the last real reading is kept when it cannot be reached."
  };
}

function weatherLabel(code: number) {
  return weatherLabels[code] || "Mixed";
}
