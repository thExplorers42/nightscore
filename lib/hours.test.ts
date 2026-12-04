import assert from "node:assert/strict";
import test from "node:test";
import { dateAtClock, resolveOpen } from "./hours";

const london = { lat: 51.5, lon: -0.12 };
const now = new Date("2026-06-04T12:00:00Z");

test("opening hours follow the clock at the destination", async () => {
  const atTwo = dateAtClock(london.lat, london.lon, 2, 0, now);
  const atTwoPm = dateAtClock(london.lat, london.lon, 14, 0, now);
  assert.equal(atTwo.getHours(), 2);
  assert.equal(atTwoPm.getHours(), 14);

  const night = await resolveOpen({
    openingHours: "Mo-Su 09:00-17:00",
    kind: "shop",
    hour: 2,
    at: atTwo,
    ...london,
  });
  const day = await resolveOpen({
    openingHours: "Mo-Su 09:00-17:00",
    kind: "shop",
    hour: 14,
    at: atTwoPm,
    ...london,
  });
  assert.equal(night.open, false);
  assert.equal(night.known, true);
  assert.equal(day.open, true);

  const always = await resolveOpen({
    openingHours: "24/7",
    kind: "fuel",
    hour: 2,
    at: atTwo,
    ...london,
  });
  assert.equal(always.open, true);
  assert.equal(always.alwaysOpen, true);
});

test("missing hours assume shops shut at 2 a.m. and hospitals open", async () => {
  const atTwo = dateAtClock(london.lat, london.lon, 2, 0, now);
  const shop = await resolveOpen({
    openingHours: null,
    kind: "shop",
    hour: 2,
    at: atTwo,
    ...london,
  });
  const hospital = await resolveOpen({
    openingHours: "not hours",
    kind: "hospital",
    hour: 2,
    at: atTwo,
    ...london,
  });
  const clinic = await resolveOpen({
    openingHours: null,
    kind: "clinic",
    hour: 2,
    at: atTwo,
    ...london,
  });
  assert.equal(shop.open, false);
  assert.equal(shop.known, false);
  assert.equal(hospital.open, true);
  assert.equal(hospital.known, false);
  assert.equal(clinic.open, false);
});
