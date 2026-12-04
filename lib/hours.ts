import { find as findTimeZone } from "geo-tz";
import type { PlaceKind } from "./types";

type HoursCtor = new (
  value: string,
  nominatim?: { lat: number; lon: number } | null,
) => { getState(date?: Date): boolean };

async function hoursCtor(): Promise<HoursCtor> {
  const mod = (await import("opening_hours")) as unknown as { default?: HoursCtor };
  if (!mod.default) throw new Error("opening_hours did not load");
  return mod.default;
}

let ctorPromise: Promise<HoursCtor> | null = null;

function getCtor(): Promise<HoursCtor> {
  ctorPromise ??= hoursCtor();
  return ctorPromise;
}

/**
 * A Date whose local getters match the clock at `lat,lon`.
 * opening_hours reads getHours/getDay, not the instant's UTC time.
 */
export function dateAtClock(
  lat: number,
  lon: number,
  hour: number,
  minute: number,
  now = new Date(),
): Date {
  const timeZone = findTimeZone(lat, lon)[0] ?? "UTC";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(pick("year"), pick("month") - 1, pick("day"), hour, minute, 0, 0);
}

export function looksAlwaysOpen(value: string | null | undefined): boolean {
  if (!value) return false;
  const compact = value.toLowerCase().replace(/\s+/g, "");
  return compact.includes("24/7") || compact.includes("00:00-24:00");
}

function assumeOpen(kind: PlaceKind, hour: number): boolean {
  if (kind === "hospital" || kind === "police" || kind === "fuel") return true;
  if (kind === "pharmacy" || kind === "clinic") return hour >= 8 && hour < 20;
  if (kind === "transit") return hour >= 5 && hour < 23;
  return hour >= 10 && hour < 20;
}

export async function resolveOpen(args: {
  openingHours: string | null | undefined;
  kind: PlaceKind;
  hour: number;
  at: Date;
  lat: number;
  lon: number;
}): Promise<{ open: boolean; alwaysOpen: boolean; known: boolean }> {
  const raw = args.openingHours?.trim();
  if (!raw) {
    return { open: assumeOpen(args.kind, args.hour), alwaysOpen: false, known: false };
  }
  if (looksAlwaysOpen(raw)) {
    return { open: true, alwaysOpen: true, known: true };
  }
  try {
    const Ctor = await getCtor();
    const parsed = new Ctor(raw, { lat: args.lat, lon: args.lon });
    return { open: parsed.getState(args.at), alwaysOpen: false, known: true };
  } catch {
    return { open: assumeOpen(args.kind, args.hour), alwaysOpen: false, known: false };
  }
}
