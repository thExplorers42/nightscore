import assert from "node:assert/strict";
import test from "node:test";
import { scoreRoute, WEIGHTS, type ScorePlace, type ScoreSample } from "./score";

function line(count: number, stepM: number, highway: string): ScoreSample[] {
  const dLat = stepM / 111320;
  return Array.from({ length: count }, (_, index) => ({
    lat: dLat * index,
    lon: 0,
    distanceM: stepM * index,
    highway,
    lit: null,
  }));
}

function place(
  id: string,
  lat: number,
  kind: ScorePlace["kind"] = "shop",
  open = true,
  alwaysOpen = false,
): ScorePlace {
  return { id, kind, lat, lon: 0, name: id, open, alwaysOpen };
}

test("weights sum to 1 and differ by mode", () => {
  for (const mode of ["walk", "drive"] as const) {
    const sum = Object.values(WEIGHTS[mode]).reduce((total, weight) => total + weight, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9);
  }
  assert.notEqual(WEIGHTS.walk.roads, WEIGHTS.drive.roads);
  assert.ok(WEIGHTS.drive.roads > WEIGHTS.walk.roads);
  assert.ok(WEIGHTS.walk.spread > WEIGHTS.drive.spread);
});

test("the same number of shops scores higher when they are spread out", () => {
  const samples = line(21, 100, "secondary");
  const clustered = Array.from({ length: 8 }, (_, index) =>
    place(`c${index}`, samples[0].lat + index * 0.000008),
  );
  const spread = [0, 3, 6, 9, 12, 15, 18, 20].map((index, nth) =>
    place(`s${nth}`, samples[index].lat),
  );
  const bunched = scoreRoute({
    mode: "walk",
    hour: 22,
    distanceM: 2000,
    samples,
    places: clustered,
  });
  const even = scoreRoute({
    mode: "walk",
    hour: 22,
    distanceM: 2000,
    samples,
    places: spread,
  });

  assert.equal(bunched.openCount, 8);
  assert.equal(even.openCount, 8);
  assert.ok(even.score > bunched.score);
  assert.ok(even.longestGapM < bunched.longestGapM);
  const spreadOf = (score: typeof even) => score.factors.find((factor) => factor.id === "spread")!;
  assert.ok(spreadOf(even).score > spreadOf(bunched).score);
});

test("a residential street is kinder to someone walking than driving", () => {
  const samples = line(11, 100, "residential");
  const walking = scoreRoute({ mode: "walk", hour: 2, distanceM: 1000, samples, places: [] });
  const driving = scoreRoute({ mode: "drive", hour: 2, distanceM: 1000, samples, places: [] });
  const roads = (score: typeof walking) => score.factors.find((factor) => factor.id === "roads")!.score;
  assert.ok(roads(walking) > roads(driving));
  assert.equal(walking.factors.find((factor) => factor.id === "cameras")!.score, 50);
  assert.equal(driving.factors.find((factor) => factor.id === "cameras")!.score, 50);
});

test("closed shops do not count as open and do not cover the route", () => {
  const samples = line(11, 100, "primary");
  const closed = samples.map((sample, index) => place(`c${index}`, sample.lat, "shop", false));
  const result = scoreRoute({ mode: "walk", hour: 2, distanceM: 1000, samples, places: closed });
  assert.equal(result.openCount, 0);
  assert.equal(result.factors.find((factor) => factor.id === "spread")!.score, 0);
  assert.ok(result.closedNearby >= 10);
  assert.ok(result.score <= 100 && result.score >= 0);
});

test("a 24/7 place covers a little farther than a place with ordinary hours", () => {
  const samples = line(3, 100, "primary");
  const lat = 0;
  const lon = 160 / 111320;
  const at = (id: string, alwaysOpen: boolean): ScorePlace => ({
    id,
    kind: "shop",
    lat,
    lon,
    name: id,
    open: true,
    alwaysOpen,
  });
  const ordinary = scoreRoute({
    mode: "walk",
    hour: 14,
    distanceM: 200,
    samples,
    places: [at("ordinary", false)],
  });
  const always = scoreRoute({
    mode: "walk",
    hour: 14,
    distanceM: 200,
    samples,
    places: [at("always", true)],
  });
  assert.equal(ordinary.factors.find((factor) => factor.id === "spread")!.score, 0);
  assert.ok(always.factors.find((factor) => factor.id === "spread")!.score > 0);
});

test("one open shop covers a point and one night bus stop does not", () => {
  const samples = line(5, 100, "residential");
  const stop = scoreRoute({
    mode: "walk",
    hour: 2,
    distanceM: 400,
    samples,
    places: [place("stop", samples[2].lat, "transit", true)],
  });
  const shop = scoreRoute({
    mode: "walk",
    hour: 2,
    distanceM: 400,
    samples,
    places: [place("shop", samples[2].lat)],
  });
  assert.equal(stop.factors.find((factor) => factor.id === "spread")!.score, 0);
  assert.ok(shop.factors.find((factor) => factor.id === "spread")!.score > 0);
});

test("a hospital raises the help score", () => {
  const samples = line(8, 100, "secondary");
  const shops = [place("shop", samples[3].lat)];
  const withHelp = [place("shop", samples[3].lat), place("hospital", samples[3].lat, "hospital")];
  const plain = scoreRoute({ mode: "walk", hour: 2, distanceM: 700, samples, places: shops });
  const helped = scoreRoute({ mode: "walk", hour: 2, distanceM: 700, samples, places: withHelp });
  assert.ok(
    helped.factors.find((factor) => factor.id === "help")!.score >
      plain.factors.find((factor) => factor.id === "help")!.score,
  );
});
