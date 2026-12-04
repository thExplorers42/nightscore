import { pointToSegmentM } from "./geo";
import { classifyTags, litTag, placeName } from "./osm";
import type { LatLon, Mode, PlaceKind } from "./types";

const USER_AGENT = "Nightscore/1.0 (night safety routing)";
const ENDPOINT = "https://overpass.openstreetmap.fr/api/interpreter";

export interface RawPlace {
  id: string;
  kind: PlaceKind;
  name: string;
  lat: number;
  lon: number;
  openingHours: string | null;
}

export interface RawRoad {
  highway: string;
  lit: boolean | null;
  coords: LatLon[];
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

function queryPoints(samples: { lat: number; lon: number; distanceM: number }[]): string {
  const picked: { lat: number; lon: number }[] = [];
  let last = -Infinity;
  const step = samples.length > 80 ? 260 : 170;
  for (const sample of samples) {
    if (sample.distanceM - last < step && picked.length) continue;
    picked.push(sample);
    last = sample.distanceM;
    if (picked.length >= 60) break;
  }
  const tail = samples[samples.length - 1];
  if (tail && picked[picked.length - 1] !== tail) picked.push(tail);
  return picked.map((point) => `${point.lat.toFixed(5)},${point.lon.toFixed(5)}`).join(",");
}

function placeQuery(points: string, mode: Mode): string {
  const placeR = mode === "drive" ? 280 : 160;
  const cameraR = mode === "drive" ? 160 : 110;
  return `[out:json][timeout:18];
(
  nwr(around:${placeR},${points})["amenity"~"^(pharmacy|hospital|clinic|doctors|police|fuel)$"];
  nwr(around:${placeR},${points})["shop"];
  node(around:${placeR},${points})["highway"="bus_stop"];
  node(around:${placeR},${points})["amenity"="bus_station"];
  node(around:${placeR},${points})["railway"~"^(station|halt|tram_stop|subway_entrance)$"];
  node(around:${cameraR},${points})["man_made"="surveillance"];
);
out tags center;`;
}

function roadQuery(points: string): string {
  return `[out:json][timeout:12];
way(around:30,${points})["highway"];
out tags geom;`;
}

async function interpret(query: string, timeoutMs: number): Promise<OverpassElement[]> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "User-Agent": USER_AGENT,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: `data=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Overpass ${response.status}`);
  const text = await response.text();
  if (!text.trimStart().startsWith("{")) throw new Error("Overpass returned a page instead of data");
  const body = JSON.parse(text) as { elements?: OverpassElement[]; remark?: string };
  if (body.remark && !body.elements?.length) throw new Error(body.remark);
  return body.elements ?? [];
}

function position(element: OverpassElement): LatLon | null {
  if (typeof element.lat === "number" && typeof element.lon === "number") {
    return { lat: element.lat, lon: element.lon };
  }
  if (element.center) return element.center;
  const geom = element.geometry;
  if (geom && geom.length) {
    const mid = geom[Math.floor(geom.length / 2)];
    return { lat: mid.lat, lon: mid.lon };
  }
  return null;
}

export async function loadStreetContext(
  mode: Mode,
  samples: { lat: number; lon: number; distanceM: number }[],
): Promise<{ places: RawPlace[]; roads: RawRoad[] }> {
  if (samples.length === 0) return { places: [], roads: [] };
  const points = queryPoints(samples);
  const [placeElements, roadElements] = await Promise.all([
    interpret(placeQuery(points, mode), 14000),
    interpret(roadQuery(points), 10000).catch(() => [] as OverpassElement[]),
  ]);
  const elements = [...placeElements, ...roadElements];
  const places: RawPlace[] = [];
  const roads: RawRoad[] = [];
  const seen = new Set<string>();

  for (const element of elements) {
    const kind = classifyTags(element.tags);
    if (kind === "road") {
      const coords = (element.geometry ?? []).filter(
        (point) => Number.isFinite(point.lat) && Number.isFinite(point.lon),
      );
      if (!element.tags?.highway || coords.length < 2) continue;
      const thinned = coords.length > 240 ? thin(coords, 240) : coords;
      let minLat = Infinity;
      let maxLat = -Infinity;
      let minLon = Infinity;
      let maxLon = -Infinity;
      for (const point of thinned) {
        minLat = Math.min(minLat, point.lat);
        maxLat = Math.max(maxLat, point.lat);
        minLon = Math.min(minLon, point.lon);
        maxLon = Math.max(maxLon, point.lon);
      }
      roads.push({
        highway: element.tags.highway,
        lit: litTag(element.tags),
        coords: thinned,
        minLat,
        maxLat,
        minLon,
        maxLon,
      });
      continue;
    }
    if (!kind) continue;
    const at = position(element);
    if (!at) continue;
    const id = `${element.type}/${element.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    places.push({
      id,
      kind,
      name: placeName(element.tags, kind),
      lat: at.lat,
      lon: at.lon,
      openingHours: element.tags?.opening_hours ?? null,
    });
  }
  return { places, roads };
}

function thin(coords: LatLon[], max: number): LatLon[] {
  if (coords.length <= max) return coords;
  const out: LatLon[] = [];
  const step = (coords.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(coords[Math.round(i * step)]);
  return out;
}

export function matchRoads(
  samples: { lat: number; lon: number; distanceM: number }[],
  roads: RawRoad[],
): { lat: number; lon: number; distanceM: number; highway: string; lit: boolean | null }[] {
  return samples.map((sample) => {
    let best = 42;
    let hit: RawRoad | null = null;
    for (const road of roads) {
      if (sample.lat < road.minLat - 0.0007 || sample.lat > road.maxLat + 0.0007) continue;
      if (sample.lon < road.minLon - 0.001 || sample.lon > road.maxLon + 0.001) continue;
      for (let i = 1; i < road.coords.length; i++) {
        const distance = pointToSegmentM(sample, road.coords[i - 1], road.coords[i]);
        if (distance < best) {
          best = distance;
          hit = road;
        }
      }
    }
    return {
      ...sample,
      highway: hit?.highway ?? "unknown",
      lit: hit?.lit ?? null,
    };
  });
}
