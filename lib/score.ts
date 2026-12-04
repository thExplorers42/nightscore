import { clamp, haversineM } from "./geo";
import type { Factor, Mode, NightScore, PlaceKind } from "./types";

export interface ScoreSample {
  lat: number;
  lon: number;
  distanceM: number;
  highway: string;
  lit: boolean | null;
}

export interface ScorePlace {
  id: string;
  kind: PlaceKind;
  lat: number;
  lon: number;
  name: string;
  open: boolean;
  alwaysOpen: boolean;
}

export interface ScoreInput {
  mode: Mode;
  hour: number;
  distanceM: number;
  samples: ScoreSample[];
  places: ScorePlace[];
}

/** Walk cares about people and gaps. Drive cares about the class of road and cameras. */
export const WEIGHTS: Record<Mode, Record<Factor["id"], number>> = {
  walk: { spread: 0.36, gap: 0.26, help: 0.18, roads: 0.12, cameras: 0.08 },
  drive: { spread: 0.22, gap: 0.16, help: 0.14, roads: 0.3, cameras: 0.18 },
};

const COVER_M: Record<Mode, number> = { walk: 140, drive: 230 };
const CAMERA_M: Record<Mode, number> = { walk: 120, drive: 180 };
const GAP_LIMIT_M: Record<Mode, number> = { walk: 700, drive: 1600 };
const ALWAYS_REACH = 1.25;

function activityWeight(place: ScorePlace, hour: number): number {
  let weight = 0;
  switch (place.kind) {
    case "shop":
      weight = 1;
      break;
    case "pharmacy":
    case "clinic":
      weight = 1.15;
      break;
    case "hospital":
    case "police":
      weight = 1.35;
      break;
    case "fuel":
      weight = 1;
      break;
    case "transit":
      weight = hour >= 23 || hour < 5 ? 0.35 : 1;
      break;
    default:
      return 0;
  }
  if (place.alwaysOpen && place.kind !== "transit") weight *= 1.1;
  return weight;
}

function reachM(place: ScorePlace, mode: Mode): number {
  const base = COVER_M[mode];
  return place.alwaysOpen && place.kind !== "camera" ? base * ALWAYS_REACH : base;
}

function near(sample: ScoreSample, place: ScorePlace, radius: number): boolean {
  return haversineM(sample, place) <= radius;
}

export function roadClassScore(highway: string, mode: Mode): number {
  const kind = highway.replace(/_link$/, "");
  if (mode === "drive") {
    if (kind === "motorway" || kind === "trunk" || kind === "primary") return 1;
    if (kind === "secondary") return 0.85;
    if (kind === "tertiary") return 0.55;
    if (kind === "unclassified" || kind === "residential") return 0.28;
    if (kind === "living_street" || kind === "service") return 0.12;
    if (kind === "track" || kind === "path" || kind === "footway" || kind === "cycleway") {
      return 0.05;
    }
    return 0.5;
  }
  if (kind === "primary" || kind === "secondary") return 1;
  if (
    kind === "tertiary" ||
    kind === "residential" ||
    kind === "pedestrian" ||
    kind === "living_street"
  ) {
    return 0.78;
  }
  if (kind === "unclassified") return 0.5;
  if (kind === "footway" || kind === "path" || kind === "cycleway") return 0.32;
  if (kind === "service" || kind === "track") return 0.18;
  if (kind === "motorway" || kind === "trunk") return 0.1;
  return 0.5;
}

function isMain(highway: string, mode: Mode): boolean {
  return roadClassScore(highway, mode) >= (mode === "drive" ? 0.85 : 0.78);
}

function placeOnRoute(place: ScorePlace, samples: ScoreSample[], radius: number): boolean {
  for (const sample of samples) {
    if (near(sample, place, radius)) return true;
  }
  return false;
}

export function scoreRoute(input: ScoreInput): NightScore {
  const { mode, hour, samples, places } = input;
  const distanceM = Math.max(input.distanceM, samples.at(-1)?.distanceM ?? 0);
  const km = Math.max(distanceM / 1000, 0.7);

  const covered = samples.map((sample) => {
    let weight = 0;
    for (const place of places) {
      if (!place.open || place.kind === "camera") continue;
      if (!near(sample, place, reachM(place, mode))) continue;
      weight += activityWeight(place, hour);
      if (weight >= 1) break;
    }
    return weight >= 1;
  });

  const coveredCount = covered.filter(Boolean).length;
  const spreadScore =
    samples.length === 0 ? 0 : Math.round((100 * coveredCount) / samples.length);

  let longest = 0;
  let gapStartM = 0;
  let gapEndM = 0;
  let runStart: number | null = samples.length && !covered[0] ? 0 : null;
  for (let i = 0; i < samples.length; i++) {
    if (!covered[i]) {
      if (runStart === null) {
        runStart = i === 0 ? 0 : samples[i - 1].distanceM;
      }
      continue;
    }
    if (runStart !== null) {
      const gap = samples[i].distanceM - runStart;
      if (gap > longest) {
        longest = gap;
        gapStartM = runStart;
        gapEndM = samples[i].distanceM;
      }
      runStart = null;
    }
  }
  if (runStart !== null) {
    const gap = distanceM - runStart;
    if (gap >= longest) {
      longest = gap;
      gapStartM = runStart;
      gapEndM = distanceM;
    }
  }
  const gapScore = Math.round(100 * (1 - clamp(longest / GAP_LIMIT_M[mode], 0, 1)));

  const buffer = COVER_M[mode] * 1.15;
  const onRoute = places.filter(
    (place) => place.kind !== "camera" && placeOnRoute(place, samples, buffer),
  );
  const openPlaces = onRoute.filter((place) => place.open);
  const closedNearby = onRoute.length - openPlaces.length;

  let helpPoints = 0;
  for (const place of openPlaces) {
    if (place.kind === "hospital" || place.kind === "police") helpPoints += 4;
    else if (place.kind === "pharmacy" || place.kind === "clinic") helpPoints += 2;
    else if (place.kind === "fuel") helpPoints += mode === "drive" ? 2 : 0.5;
  }
  const helpTarget = mode === "walk" ? 3 : 1.4;
  const helpScore = Math.round(100 * clamp(helpPoints / (km * helpTarget), 0, 1));

  let roadAcc = 0;
  let mainLen = 0;
  let len = 0;
  let litYes = 0;
  let litKnown = 0;
  for (let i = 0; i < samples.length; i++) {
    const seg =
      i < samples.length - 1 ? samples[i + 1].distanceM - samples[i].distanceM : 0;
    const span = seg > 0 ? seg : samples.length === 1 ? distanceM : 0;
    if (span <= 0) continue;
    roadAcc += roadClassScore(samples[i].highway, mode) * span;
    if (isMain(samples[i].highway, mode)) mainLen += span;
    len += span;
    if (samples[i].lit !== null) {
      litKnown += span;
      if (samples[i].lit) litYes += span;
    }
  }
  let roadScore = Math.round(100 * (len > 0 ? roadAcc / len : 0.5));
  if (mode === "walk" && litKnown >= 200 && litYes / litKnown >= 0.5) {
    roadScore = Math.min(100, roadScore + 6);
  }
  const mainRoadShare = len > 0 ? mainLen / len : 0;

  const cameraRadius = CAMERA_M[mode];
  const cameras = places.filter(
    (place) => place.kind === "camera" && placeOnRoute(place, samples, cameraRadius),
  );
  let cameraScore = 50;
  if (cameras.length > 0 && samples.length > 0) {
    const camCovered = samples.filter((sample) =>
      cameras.some((camera) => near(sample, camera, cameraRadius)),
    ).length;
    const camSpread = (100 * camCovered) / samples.length;
    const perKmTarget = mode === "walk" ? 4 : 2.5;
    const countScore = 100 * clamp(cameras.length / km / perKmTarget, 0, 1);
    cameraScore = Math.round(0.65 * camSpread + 0.35 * countScore);
  }

  const weights = WEIGHTS[mode];
  const score = clamp(
    Math.round(
      weights.spread * spreadScore +
        weights.gap * gapScore +
        weights.help * helpScore +
        weights.roads * roadScore +
        weights.cameras * cameraScore,
    ),
    0,
    100,
  );

  const factors: Factor[] = [
    {
      id: "spread",
      label: "Open along the way",
      score: spreadScore,
      detail: spreadDetail(openPlaces.length, spreadScore),
    },
    {
      id: "gap",
      label: "Dark gaps",
      score: gapScore,
      detail: gapDetail(longest),
    },
    {
      id: "help",
      label: "Help nearby",
      score: helpScore,
      detail: helpDetail(openPlaces, mode),
    },
    {
      id: "roads",
      label: mode === "walk" ? "Street type" : "Main roads",
      score: roadScore,
      detail: samples.some((sample) => sample.highway && sample.highway !== "unknown")
        ? roadDetail(mainRoadShare, mode)
        : "Street type wasn't in the map data",
    },
    {
      id: "cameras",
      label: "Public cameras",
      score: cameraScore,
      detail: cameraDetail(cameras.length, cameraScore),
    },
  ];

  return {
    score,
    openCount: openPlaces.length,
    closedNearby,
    cameraCount: cameras.length,
    longestGapM: longest,
    gapStartM,
    gapEndM,
    mainRoadShare,
    factors,
  };
}

function spreadDetail(openCount: number, spreadScore: number): string {
  if (openCount === 0) return "Nothing open along this route";
  const noun = openCount === 1 ? "place" : "places";
  if (spreadScore >= 70) return `${openCount} open ${noun}, spread along the way`;
  if (spreadScore >= 40) return `${openCount} open ${noun}, with empty stretches`;
  return `${openCount} open ${noun}, bunched in one part of the trip`;
}

function gapDetail(longest: number): string {
  if (longest < 80) return "No long stretch without an open place";
  if (longest < 950) return `Longest empty stretch ${Math.round(longest / 10) * 10} m`;
  return `Longest empty stretch ${(longest / 1000).toFixed(1)} km`;
}

function helpDetail(openPlaces: ScorePlace[], mode: Mode): string {
  const hospitals = openPlaces.filter((p) => p.kind === "hospital").length;
  const police = openPlaces.filter((p) => p.kind === "police").length;
  const pharmacies = openPlaces.filter((p) => p.kind === "pharmacy").length;
  const clinics = openPlaces.filter((p) => p.kind === "clinic").length;
  const fuel = openPlaces.filter((p) => p.kind === "fuel").length;
  const bits: string[] = [];
  if (hospitals) bits.push(`${hospitals} hospital${hospitals > 1 ? "s" : ""}`);
  if (police) bits.push(`${police} police`);
  if (pharmacies) bits.push(`${pharmacies} pharmac${pharmacies > 1 ? "ies" : "y"}`);
  if (clinics) bits.push(`${clinics} clinic${clinics > 1 ? "s" : ""}`);
  if (fuel && mode === "drive") bits.push(`${fuel} fuel`);
  if (!bits.length) return "No hospital, pharmacy, or police along the route";
  return `${bits.join(" · ")} open`;
}

function roadDetail(share: number, mode: Mode): string {
  const pct = `${Math.round(share * 100)}%`;
  if (mode === "drive") {
    if (share >= 0.65) return `${pct} main roads`;
    if (share >= 0.35) return `${pct} main roads, the rest smaller streets`;
    return `${pct} main roads — mostly internal streets`;
  }
  if (share >= 0.65) return `${pct} ordinary streets, not back paths`;
  if (share >= 0.35) return `${pct} on streets, the rest paths or service roads`;
  return `${pct} on streets — a lot of this is paths or yards`;
}

function cameraDetail(count: number, score: number): string {
  if (count === 0) return "No public cameras mapped here. That part stays neutral.";
  const noun = count === 1 ? "camera" : "cameras";
  if (score >= 70) return `${count} public ${noun}, spread along the route`;
  return `${count} public ${noun}, clustered rather than spread`;
}
