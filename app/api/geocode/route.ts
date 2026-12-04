import { NextResponse } from "next/server";
import type { GeocodeHit } from "@/lib/types";

export const dynamic = "force-dynamic";

const USER_AGENT = "Nightscore/1.0 (night safety routing)";
let lastCall = 0;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  if (Number.isFinite(lat) && Number.isFinite(lon) && !params.get("q")) {
    return reverse(lat, lon);
  }
  const query = params.get("q")?.trim() ?? "";
  if (query.length < 2) return NextResponse.json({ results: [] as GeocodeHit[] });

  const wait = Math.max(0, 1100 - (Date.now() - lastCall));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastCall = Date.now();

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");

  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) {
      return NextResponse.json({ error: "Place search is busy. Try again." }, { status: 502 });
    }
    const rows = (await response.json()) as { display_name?: string; lat?: string; lon?: string }[];
    const results: GeocodeHit[] = rows
      .map((row) => ({
        label: shorten(row.display_name ?? ""),
        lat: Number(row.lat),
        lon: Number(row.lon),
      }))
      .filter((row) => row.label && Number.isFinite(row.lat) && Number.isFinite(row.lon));
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ error: "Place search didn't answer." }, { status: 502 });
  }
}

async function reverse(lat: number, lon: number) {
  const wait = Math.max(0, 1100 - (Date.now() - lastCall));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastCall = Date.now();
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ label: "" });
    const row = (await response.json()) as { display_name?: string };
    return NextResponse.json({ label: shorten(row.display_name ?? "") });
  } catch {
    return NextResponse.json({ label: "" });
  }
}

function shorten(display: string): string {
  const parts = display.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.slice(0, 3).join(", ");
}
