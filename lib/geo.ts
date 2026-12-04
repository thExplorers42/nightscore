import type { LatLon } from "./types";

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function haversineM(a: LatLon, b: LatLon): number {
  const R = 6371000;
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dp = ((b.lat - a.lat) * Math.PI) / 180;
  const dl = ((b.lon - a.lon) * Math.PI) / 180;
  const s =
    Math.sin(dp / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearingDeg(a: LatLon, b: LatLon): number {
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const λ = ((b.lon - a.lon) * Math.PI) / 180;
  const y = Math.sin(λ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(λ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function destination(start: LatLon, bearing: number, distanceM: number): LatLon {
  const R = 6371000;
  const δ = distanceM / R;
  const θ = (bearing * Math.PI) / 180;
  const φ1 = (start.lat * Math.PI) / 180;
  const λ1 = (start.lon * Math.PI) / 180;
  const φ2 = Math.asin(
    Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ),
  );
  const λ2 =
    λ1 +
    Math.atan2(
      Math.sin(θ) * Math.sin(δ) * Math.cos(φ1),
      Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2),
    );
  return { lat: (φ2 * 180) / Math.PI, lon: (((λ2 * 180) / Math.PI + 540) % 360) - 180 };
}

/** Evenly spaced points along a [lon, lat] line, including the end. */
export function resampleLine(
  line: [number, number][],
  stepM: number,
): { lat: number; lon: number; distanceM: number }[] {
  if (line.length === 0) return [];
  const first = { lon: line[0][0], lat: line[0][1], distanceM: 0 };
  if (line.length === 1) return [first];

  const out = [first];
  let carried = 0;
  let travelled = 0;
  let nextAt = stepM;

  for (let i = 1; i < line.length; i++) {
    const a = { lat: line[i - 1][1], lon: line[i - 1][0] };
    const b = { lat: line[i][1], lon: line[i][0] };
    const seg = haversineM(a, b);
    if (seg === 0) continue;
    while (carried + seg >= nextAt - travelled + carried) {
      const need = nextAt - travelled;
      if (need > seg + 0.01) break;
      const t = need / seg;
      const point = {
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        distanceM: nextAt,
      };
      out.push(point);
      nextAt += stepM;
    }
    travelled += seg;
    carried = travelled;
  }

  const end = line[line.length - 1];
  const last = out[out.length - 1];
  const endPoint = { lon: end[0], lat: end[1] };
  if (haversineM(last, endPoint) > 5) {
    out.push({ ...endPoint, distanceM: travelled });
  } else {
    last.distanceM = travelled;
    last.lat = endPoint.lat;
    last.lon = endPoint.lon;
  }
  return out;
}

export function lineLengthM(line: [number, number][]): number {
  let n = 0;
  for (let i = 1; i < line.length; i++) {
    n += haversineM(
      { lat: line[i - 1][1], lon: line[i - 1][0] },
      { lat: line[i][1], lon: line[i][0] },
    );
  }
  return n;
}

export function pointToSegmentM(p: LatLon, a: LatLon, b: LatLon): number {
  const lat0 = p.lat;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  const ax = (a.lon - p.lon) * kx;
  const ay = (a.lat - p.lat) * ky;
  const bx = (b.lon - p.lon) * kx;
  const by = (b.lat - p.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = 0;
  if (len2 > 0) t = clamp(-(ax * dx + ay * dy) / len2, 0, 1);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return Math.hypot(cx, cy);
}

export function averageSeparationM(
  a: { lat: number; lon: number }[],
  b: { lat: number; lon: number }[],
): number {
  if (a.length === 0 || b.length === 0) return Infinity;
  const n = Math.min(12, a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const ia = Math.round((i * (a.length - 1)) / Math.max(1, n - 1));
    const ib = Math.round((i * (b.length - 1)) / Math.max(1, n - 1));
    sum += haversineM(a[ia], b[ib]);
  }
  return sum / n;
}
