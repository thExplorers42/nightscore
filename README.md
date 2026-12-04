# Nightscore

The safest way home, not the fastest.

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
