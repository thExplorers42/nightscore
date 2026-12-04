import { averageSeparationM, haversineM, resampleLine } from "./geo";
import { dateAtClock, resolveOpen } from "./hours";
import { corridorVias, routeOsrm, type OsrmRoute } from "./osrm";
import { loadStreetContext, matchRoads, type RawPlace, type RawRoad } from "./overpass";
import { scoreRoute, type ScorePlace } from "./score";
import type { LatLon, Mode, PlacePin, PlanResult, RoutePlan } from "./types";

const TTL_MS = 8 * 60 * 1000;

export class PlanError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PlanError";
    this.status = status;
  }
}

interface Bundle {
  at: number;
  routes: OsrmRoute[];
  places: RawPlace[];
  roads: RawRoad[];
  warning?: string;
}

const cache = new Map<string, Bundle>();
const inflight = new Map<string, Promise<Bundle>>();

export interface TripRequest {
  origin: LatLon & { label?: string };
  destination: LatLon & { label?: string };
  mode: Mode;
  hour: number;
  minute: number;
}

export async function planTrip(request: TripRequest): Promise<PlanResult> {
  const { origin, destination, mode, hour, minute } = request;
  assertPoint(origin, "origin");
  assertPoint(destination, "destination");
  if (mode !== "walk" && mode !== "drive") throw new PlanError("Choose walk or drive.");
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new PlanError("Pick an hour.");
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) throw new PlanError("Pick a minute.");

  const apart = haversineM(origin, destination);
  if (apart < 40) throw new PlanError("Those two points are the same place.");
  const max = mode === "walk" ? 14000 : 45000;
  if (apart > max) {
    throw new PlanError(
      mode === "walk"
        ? "That's a long walk. Try driving, or pick somewhere closer."
        : "That's too far for one night trip. Try somewhere closer.",
    );
  }

  const bundle = await loadBundle(mode, origin, destination);
  const at = dateAtClock(destination.lat, destination.lon, hour, minute);
  const scored = await Promise.all(
    bundle.places.map(async (place) => {
      const state = await resolveOpen({
        openingHours: place.openingHours,
        kind: place.kind,
        hour,
        at,
        lat: place.lat,
        lon: place.lon,
      });
      const scoredPlace: ScorePlace = {
        id: place.id,
        kind: place.kind,
        name: place.name,
        lat: place.lat,
        lon: place.lon,
        open: state.open,
        alwaysOpen: state.alwaysOpen,
      };
      return scoredPlace;
    }),
  );

  const built = bundle.routes.map((route, index) =>
    describeRoute(route, index, mode, hour, scored, bundle.roads),
  );
  built.sort((a, b) => a.durationS - b.durationS);
  const chosen = presentRoutes(built);

  return {
    mode,
    hour,
    minute,
    warning: bundle.warning,
    routes: chosen,
  };
}

function assertPoint(point: LatLon, name: string) {
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) {
    throw new PlanError(`The ${name} isn't a place on the map.`);
  }
  if (point.lat < -90 || point.lat > 90 || point.lon < -180 || point.lon > 180) {
    throw new PlanError(`The ${name} is outside the map.`);
  }
}

function cacheKey(mode: Mode, origin: LatLon, destination: LatLon): string {
  const r = (n: number) => n.toFixed(3);
  return `${mode}:${r(origin.lat)},${r(origin.lon)}:${r(destination.lat)},${r(destination.lon)}`;
}

async function loadBundle(mode: Mode, origin: LatLon, destination: LatLon): Promise<Bundle> {
  const key = cacheKey(mode, origin, destination);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return cached;
  const pending = inflight.get(key);
  if (pending) return pending;
  const promise = fetchBundle(mode, origin, destination);
  inflight.set(key, promise);
  try {
    const bundle = await promise;
    if (!bundle.warning) cache.set(key, bundle);
    return bundle;
  } finally {
    inflight.delete(key);
  }
}

async function fetchBundle(mode: Mode, origin: LatLon, destination: LatLon): Promise<Bundle> {
  let direct: OsrmRoute[];
  try {
    direct = await routeOsrm(mode, [origin, destination]);
  } catch {
    throw new PlanError("The routing service didn't answer. Try again in a moment.", 502);
  }
  if (!direct.length) throw new PlanError("No route between those places.", 404);

  const straight = haversineM(origin, destination);
  const offset = Math.min(1800, Math.max(mode === "drive" ? 450 : 220, straight * 0.28));
  const vias = corridorVias(direct[0].geometry, offset);
  const extras = await Promise.all(
    vias.map(async (via) => {
      try {
        return await routeOsrm(mode, [origin, via, destination]);
      } catch {
        return [] as OsrmRoute[];
      }
    }),
  );
  const routes = dedupeRoutes([...direct, ...extras.flat()]);
  const guide = thinPoints(
    routes.flatMap((route) => resampleLine(route.geometry, 280)),
    260,
    32,
  );

  let places: RawPlace[] = [];
  let roads: RawRoad[] = [];
  let warning: string | undefined;
  try {
    const context = await loadStreetContext(mode, guide);
    places = context.places;
    roads = context.roads;
  } catch (error) {
    console.error("street context failed", error);
    warning = "Open places didn't load. Scores use the streets only.";
  }

  return { at: Date.now(), routes, places, roads, warning };
}

function dedupeRoutes(routes: OsrmRoute[]): OsrmRoute[] {
  const kept: OsrmRoute[] = [];
  const ordered = [...routes].sort((a, b) => a.durationS - b.durationS);
  for (const route of ordered) {
    const samples = resampleLine(route.geometry, 220);
    const duplicate = kept.some((existing) => {
      const other = resampleLine(existing.geometry, 220);
      return averageSeparationM(samples, other) < 85;
    });
    if (!duplicate) kept.push(route);
  }
  return kept.slice(0, 6);
}

function describeRoute(
  route: OsrmRoute,
  index: number,
  mode: Mode,
  hour: number,
  places: ScorePlace[],
  roads: RawRoad[],
): RoutePlan {
  const sampled = resampleLine(route.geometry, 90);
  const samples = matchRoads(sampled, roads);
  const distanceM = route.distanceM || sampled.at(-1)?.distanceM || 0;
  const score = scoreRoute({ mode, hour, distanceM, samples, places });
  const gapPoints = samples.filter(
    (sample) => sample.distanceM >= score.gapStartM && sample.distanceM <= score.gapEndM,
  );
  const darkGap: [number, number][] =
    score.longestGapM >= 80 && gapPoints.length >= 2
      ? gapPoints.map((sample) => [sample.lon, sample.lat])
      : [];

  return {
    id: `route-${index}-${Math.round(route.durationS)}`,
    role: "alternate",
    durationS: route.durationS,
    distanceM,
    geometry: route.geometry,
    darkGap,
    places: pinsAlong(places, samples, mode),
    score,
  };
}

function pinsAlong(
  places: ScorePlace[],
  samples: { lat: number; lon: number }[],
  mode: Mode,
): PlacePin[] {
  const placeR = mode === "drive" ? 265 : 165;
  const cameraR = mode === "drive" ? 180 : 120;
  const rank = (kind: ScorePlace["kind"]) =>
    kind === "shop" || kind === "pharmacy" || kind === "fuel" ? 0 : kind === "hospital" || kind === "police" || kind === "clinic" ? 1 : kind === "transit" ? 2 : 3;
  const ordered = [...places].sort((a, b) => rank(a.kind) - rank(b.kind));
  const pins: PlacePin[] = [];
  for (const place of ordered) {
    const radius = place.kind === "camera" ? cameraR : placeR;
    if (place.kind !== "camera" && !place.open) continue;
    if (!samples.some((sample) => haversineM(sample, place) <= radius)) continue;
    pins.push({
      id: place.id,
      kind: place.kind,
      name: place.name,
      lat: place.lat,
      lon: place.lon,
      alwaysOpen: place.alwaysOpen,
    });
    if (pins.length >= 80) break;
  }
  return pins;
}

function presentRoutes(routes: RoutePlan[]): RoutePlan[] {
  if (!routes.length) return [];
  const fastest = routes[0];
  const pool = routes
    .filter((route, index) => index === 0 || route.durationS <= fastest.durationS * 2.4)
    .slice(0, 6);
  const safest = pool.reduce((best, route) => (route.score.score > best.score.score ? route : best));
  return pool.map((route) => ({
    ...route,
    role:
      route.id === fastest.id
        ? "faster"
        : route.id === safest.id && safest.score.score > fastest.score.score
          ? "safer"
          : "alternate",
  }));
}

function thinPoints(
  points: { lat: number; lon: number }[],
  gapM: number,
  max: number,
): { lat: number; lon: number; distanceM: number }[] {
  const kept: { lat: number; lon: number }[] = [];
  for (const point of points) {
    if (kept.some((existing) => haversineM(existing, point) < gapM)) continue;
    kept.push(point);
    if (kept.length >= max) break;
  }
  return kept.map((point, index) => ({ ...point, distanceM: index * gapM }));
}
