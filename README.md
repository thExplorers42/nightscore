# Nightscore

The safest way home, not the fastest.

## How Kiro built this

```mermaid
flowchart LR
  subgraph STEER["Steering: .kiro/steering"]
    stAlways["product.md, tech.md, structure.md<br/>inclusion: always"]
    stScore["scoring.md<br/>fileMatch lib/score.ts"]
    stUi["interface.md<br/>fileMatch components/**/*.tsx"]
  end

  subgraph SPEC["Spec: .kiro/specs/night-score"]
    req["requirements.md<br/>EARS criteria written by Kiro CLI<br/>in spec mode from the scorer"]
    des["design.md"]
    tsk["tasks.md<br/>6 tasks, each cites requirements"]
    req --> des --> tsk
  end

  bug[".kiro/specs/map-worker/bugfix.md<br/>the black-map fix"]

  subgraph CODE["Code"]
    score["lib/score.ts<br/>night-score formula"]
    hours["lib/hours.ts<br/>opening hours at the destination clock"]
    tests["lib/score.test.ts, lib/hours.test.ts"]
    ui["components/Planner.tsx<br/>components/NightMap.tsx"]
  end

  hook["hooks/night-score-tests.json<br/>PostFileSave on lib/score or lib/hours: npm test"]
  agent["agents/score-reviewer.json<br/>reads the scorer, runs npm test, writes denied"]
  skill["skills/night-score/SKILL.md<br/>how to change the formula safely"]
  mcp["settings/mcp.json<br/>fetch MCP server"]

  stAlways --> req
  stScore --> req
  score -->|"read by Kiro"| req
  hours -->|"read by Kiro"| req
  req -.->|"9 differences found, steering corrected"| stScore
  tsk --> score
  tsk --> hours
  stScore --> score
  stUi --> ui
  bug --> ui
  hook -.->|"on save"| tests
  tests --> score
  tests --> hours
  agent -.->|"checks against"| stScore
  agent -.-> tests
  skill -.-> stScore
  skill -.-> score
```

- Spec: [`.kiro/specs/night-score/requirements.md`](.kiro/specs/night-score/requirements.md), written by `kiro-cli chat --mode spec`, with [`design.md`](.kiro/specs/night-score/design.md) and [`tasks.md`](.kiro/specs/night-score/tasks.md); a bugfix spec in [`.kiro/specs/map-worker/bugfix.md`](.kiro/specs/map-worker/bugfix.md).
- Steering: [`.kiro/steering/`](.kiro/steering/), with [`scoring.md`](.kiro/steering/scoring.md) as the rules the score must keep.
- Hook, agent and skill: [`.kiro/hooks/night-score-tests.json`](.kiro/hooks/night-score-tests.json), [`.kiro/agents/score-reviewer.json`](.kiro/agents/score-reviewer.json), [`.kiro/skills/night-score/SKILL.md`](.kiro/skills/night-score/SKILL.md). What ran and what did not is in [KIRO.md](KIRO.md).

## Architecture

```mermaid
flowchart LR
  subgraph BROWSER["Browser"]
    geo["Geolocation API<br/>start = where you are"]
    clock["Device clock<br/>time = now, can be changed"]
    planner["components/Planner.tsx<br/>destination search, walk or drive"]
    map["components/NightMap.tsx<br/>MapLibre GL + maplibre-gl-worker.mjs"]
  end

  subgraph NEXT["Next.js App Router on Vercel"]
    apiGeo["app/api/geocode/route.ts<br/>search + reverse, 1.1 s throttle"]
    apiPlan["app/api/plan/route.ts"]
    plan["lib/plan.ts planTrip<br/>8 min cache"]
    osrm["lib/osrm.ts<br/>fastest route + a second route via corridorVias"]
    overpass["lib/overpass.ts + lib/osm.ts<br/>classify OSM tags along the route"]
    hours["lib/hours.ts<br/>geo-tz time zone at the destination<br/>+ opening_hours library"]
    score["lib/score.ts scoreRoute<br/>spread, dark gap, help, roads, cameras<br/>separate walk and drive weights"]
  end

  subgraph PUBLIC["Public services and OpenStreetMap data, no API key"]
    nominatim["Nominatim<br/>nominatim.openstreetmap.org"]
    osrmDrive["OSRM driving router<br/>router.project-osrm.org"]
    osrmFoot["FOSSGIS foot router<br/>routing.openstreetmap.de"]
    overpassApi["Overpass API<br/>overpass.openstreetmap.fr"]
    tiles["OpenFreeMap dark style<br/>tiles.openfreemap.org"]
  end

  subgraph TAGS["OpenStreetMap tags read through Overpass"]
    tPlaces["shop, pharmacy, hospital, clinic,<br/>doctors, police, fuel"]
    tHours["opening_hours"]
    tRoads["highway road class + lit"]
    tBus["highway=bus_stop, amenity=bus_station"]
    tCams["man_made=surveillance cameras"]
  end

  geo --> planner
  clock --> planner
  planner -->|"place search"| apiGeo
  apiGeo --> nominatim
  planner -->|"POST trip"| apiPlan
  apiPlan --> plan
  plan --> osrm
  osrm -->|"drive"| osrmDrive
  osrm -->|"walk"| osrmFoot
  plan --> overpass
  overpass --> overpassApi
  overpassApi --- tPlaces
  overpassApi --- tHours
  overpassApi --- tRoads
  overpassApi --- tBus
  overpassApi --- tCams
  plan --> hours
  plan --> score
  hours -->|"open or shut at that hour"| score
  plan -->|"two scored routes"| planner
  planner --> map
  map --> tiles
```

Stitched together, with no API key: browser geolocation, the device clock, `geo-tz`, Nominatim, the OSRM driving router, the FOSSGIS foot router, Overpass over OpenStreetMap (places, `opening_hours`, road class and `lit`, bus stops, cameras), the `opening_hours` parser, OpenFreeMap tiles and MapLibre GL.

Nightscore is for someone travelling late who wants to see two routes and what the night is like on each. One may be quicker. The other may stay among places that are still open, on bigger streets, with a shorter dark gap. The app does not pick. It shows the trade.

A night score is not a count of shops. Twenty open places in one cluster, then a long empty stretch, scores worse than fewer places spread the whole way. Walking and driving use different weights. Closed shops do not count. Public cameras come from OpenStreetMap, and if none are mapped that part stays neutral.

## Try it

Live: [https://kiroween-nightscore.vercel.app](https://kiroween-nightscore.vercel.app)

Type where you're going. The start is your current location. The time is now, and you can change the clock or switch between walking and driving. Search works in any city the public routers cover.

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## How the score is built

Public data only, no key:

- Routes from the public OSRM driving router and the FOSSGIS foot router
- Places, opening hours, road class, and cameras from OpenStreetMap through Overpass
- Map tiles from OpenFreeMap, drawn with MapLibre

Details of the formula are in [`.kiro/specs/night-score`](.kiro/specs/night-score/requirements.md). How Kiro was used is in [KIRO.md](KIRO.md).

This is a guide from public map data, not a promise about a street.
