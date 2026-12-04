# Design: night score

The requirements in [requirements.md](requirements.md) were written by Kiro CLI from `lib/score.ts` and `lib/hours.ts`. This design is the shape those requirements sit in.

## Pieces

```mermaid
sequenceDiagram
  participant UI as Planner
  participant API as /api/plan
  participant OSRM
  participant Overpass
  participant Hours as resolveOpen
  participant Score as scoreRoute
  UI->>API: origin, destination, mode, hour, minute
  API->>OSRM: fastest route and one offset alternative
  API->>Overpass: open-place candidates, cameras, road class
  API->>Hours: each place at the destination's clock
  API->>Score: samples, places, mode, hour
  Score-->>API: NightScore, no chosen route
  API-->>UI: two routes, scores, pins, dark gap
```

`scoreRoute` does not fetch. `plan.ts` chooses which two routes to show: the fastest, and the other route with the higher night score when one exists inside the time limit. That choice is presentation. The scorer still returns one score per route and no recommendation.

## Data

A place arrives at the scorer already marked `open` and `alwaysOpen`. Hours are resolved once per trip, at a `Date` whose local getters match the clock at the destination, because the opening-hours parser reads `getHours()` and `getDay()`.

Road class is the nearest highway way within 42 m of each sample. Unknown class scores 0.5 and is called out in the detail instead of being described as a small street.

## Errors

If Overpass fails, routes still return. The warning says the score only reflects the streets. Camera score stays 50 because no cameras were supplied. The interface keeps the line that this is a guide, not a promise.

## Tests

`lib/score.test.ts` and `lib/hours.test.ts` lock requirements 2, 3, 4, 5, and 9 for the cases that are easy to fake without a map: spread versus cluster, residential walk versus drive, closed shops, 24/7 reach, a night bus stop, a hospital, and unknown hours.
