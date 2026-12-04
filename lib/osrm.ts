import { bearingDeg, destination, resampleLine } from "./geo";
import type { LatLon, Mode } from "./types";

const USER_AGENT = "Nightscore/1.0 (night safety routing)";

export interface OsrmRoute {
  durationS: number;
  distanceM: number;
  geometry: [number, number][];
}

function endpoint(mode: Mode): string {
  return mode === "drive"
    ? "https://router.project-osrm.org/route/v1/driving"
    : "https://routing.openstreetmap.de/routed-foot/route/v1/foot";
}

export async function routeOsrm(mode: Mode, points: LatLon[]): Promise<OsrmRoute[]> {
  const coords = points.map((point) => `${point.lon.toFixed(5)},${point.lat.toFixed(5)}`).join(";");
  const alternatives = points.length === 2 ? "&alternatives=3" : "";
  const url = `${endpoint(mode)}/${coords}?overview=full&geometries=geojson${alternatives}`;
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Routing service returned ${response.status}`);
  const body = (await response.json()) as {
    code?: string;
    message?: string;
    routes?: {
      duration: number;
      distance: number;
      geometry?: { coordinates?: [number, number][] };
    }[];
  };
  if (body.code !== "Ok" || !body.routes?.length) {
    throw new Error(body.message || "No route found");
  }
  return body.routes
    .filter((route) => (route.geometry?.coordinates?.length ?? 0) >= 2)
    .map((route) => ({
      durationS: route.duration,
      distanceM: route.distance,
      geometry: route.geometry!.coordinates!,
    }));
}

/** Points off the fastest line so the router can return roads it would otherwise skip. */
export function corridorVias(line: [number, number][], offsetM: number): LatLon[] {
  const samples = resampleLine(line, 40);
  if (samples.length < 3) return [];
  const vias: LatLon[] = [];
  for (const fraction of [0.34, 0.7]) {
    const index = Math.min(samples.length - 2, Math.max(1, Math.round(fraction * (samples.length - 1))));
    const a = samples[index - 1];
    const b = samples[index + 1] ?? samples[index];
    const bearing = bearingDeg(a, b);
    vias.push(destination(samples[index], bearing + 90, offsetM));
    vias.push(destination(samples[index], bearing - 90, offsetM));
  }
  return vias;
}
