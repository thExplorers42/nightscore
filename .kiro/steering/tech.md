---
inclusion: always
---

# Tech

Next.js App Router, React, TypeScript. The map is MapLibre with the OpenFreeMap dark style. No API key is required.

- Routing: OSRM public driving router, and the FOSSGIS foot router. A second route is requested through a point beside the fastest one when the router returns only one alternative.
- Places, opening hours, cameras, and road class: Overpass, from OpenStreetMap tags.
- Opening hours: the `opening_hours` parser, evaluated at the clock time of the destination. The Date passed in must report that clock through local getters, because the parser uses `getHours()` and `getDay()`.
- Time zone of the destination: `geo-tz`, used only to pick the calendar day.

Server routes live in `app/api`. Scoring is a pure function in `lib/score.ts` so it can be tested without the network. Do not put secrets in the repo. Public routing endpoints are called from the server, with a short in-memory cache, and the client never talks to them directly.
