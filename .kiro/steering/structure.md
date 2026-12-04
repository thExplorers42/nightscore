---
inclusion: always
---

# Structure

- `app/page.tsx` renders `components/Planner.tsx`.
- `components/NightMap.tsx` draws routes, the dark gap, and pins. It does not score.
- `lib/plan.ts` fetches routes and street context, then scores.
- `lib/score.ts` is the night-score formula. Change weights only here, and keep `lib/score.test.ts` in step.
- `lib/hours.ts` decides open, closed, unknown, and 24/7.
- `lib/overpass.ts` and `lib/osrm.ts` talk to public services.
- `lib/palette.ts` is the shared pin and route colors.

Tests run with `npm test`. Do not add a database. Do not store trips.
