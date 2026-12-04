# Requirements Document

## Introduction

Nightscore compares routes home by night safety. The night score is an integer from 0 to 100 computed for one route and one travel mode (walk or drive). It is a guide built from public OpenStreetMap data. It does not choose a route.

This document describes the score as `lib/score.ts` and `lib/hours.ts` behave today. Where the code differs from `.kiro/steering/scoring.md` or `.kiro/steering/product.md`, the requirement follows the code and the difference is listed under "Differences from steering" below.

### Differences from steering

1. **Fuel on foot.** Steering says fuel counts as help "when driving". The code adds 0.5 help points per open fuel station when walking and 2 when driving. Only the help detail text omits fuel when walking.
2. **Clinics.** The code treats clinics like pharmacies for coverage, help points, and assumed hours. Steering does not mention clinics.
3. **Lit streets.** The code adds 6 points to the walking road score when at least 200 m of the route has known lighting and at least half of that known length is lit. Steering does not mention lighting.
4. **24/7 weight.** Besides the longer reach, the code multiplies the coverage weight of a 24/7 place by 1.1, except for transit. Steering mentions only the longer reach.
5. **Night transit.** The 0.35 transit weight applies only between 23:00 and 04:59 and only when the place is already open. With unknown hours, `hours.ts` assumes transit is closed outside 05:00 to 22:59, so a transit stop without hours adds nothing at night.
6. **Unknown hours.** Steering says hours resolve to open, closed, unknown, or 24/7. The code returns a boolean `open` plus a `known` flag and an `alwaysOpen` flag. The `opening_hours` parser result is boolean, so a parser "unknown" state is not distinguished from closed.
7. **24/7 detection.** The code treats any hours string containing `24/7` or `00:00-24:00` (spaces and case ignored) as always open, without running the parser.
8. **Camera score with no coverage.** When cameras are mapped on the route, the camera score is 0.65 times the share of samples within camera range plus 0.35 times a per-kilometre count score. Neutral 50 applies only when zero cameras are mapped on the route.
9. **Hospitals and police as shops.** Open hospitals and police also cover route samples, with a coverage weight of 1.35. Steering lists them only as help.

## Glossary

- **Night_Scorer**: The pure function `scoreRoute` in `lib/score.ts` that turns a route's samples and nearby places into a `NightScore`.
- **Hours_Resolver**: The function `resolveOpen` in `lib/hours.ts` that decides whether a place is open at the chosen clock time.
- **Clock_Date**: A `Date` built by `dateAtClock` whose local getters report the chosen hour and minute on the destination's calendar day.
- **Route_Sample**: A point along a route with latitude, longitude, distance from the start in metres, road class (`highway`), and a lit flag that is true, false, or unknown.
- **Place**: A mapped feature near the route with a kind (shop, pharmacy, clinic, hospital, police, fuel, transit, or camera), an `open` flag, and an `alwaysOpen` flag.
- **Mode**: Either `walk` or `drive`.
- **Covered_Sample**: A Route_Sample for which the summed coverage weight of open, non-camera Places within reach is at least 1.
- **Coverage_Weight**: The contribution of one Place to a Route_Sample: shop and fuel 1, pharmacy and clinic 1.15, hospital and police 1.35, transit 1 (0.35 from 23:00 to 04:59), multiplied by 1.1 for an `alwaysOpen` Place other than transit.
- **Reach**: The distance within which a Place can cover a Route_Sample: 140 m for walk and 230 m for drive, multiplied by 1.25 for an `alwaysOpen` Place.
- **Spread_Score**: 100 times the number of Covered_Samples divided by the number of Route_Samples, rounded.
- **Dark_Gap**: A run of consecutive Route_Samples that are not Covered_Samples. The longest Dark_Gap is reported in metres with its start and end distance.
- **Gap_Score**: 100 times one minus the longest Dark_Gap divided by the gap limit (700 m for walk, 1600 m for drive), limited to the range 0 to 100 and rounded.
- **Help_Score**: A 0 to 100 value from help points on open Places within the route buffer, divided by route kilometres times a per-mode target.
- **Road_Score**: A 0 to 100 value from the length-weighted road class score of the route.
- **Camera_Score**: A 0 to 100 value from public cameras mapped within camera range of the route.
- **Weights**: The per-mode factor weights in `WEIGHTS`. Walk is spread 0.36, gap 0.26, help 0.18, roads 0.12, cameras 0.08. Drive is spread 0.22, gap 0.16, help 0.14, roads 0.30, cameras 0.18.
- **NightScore**: The result object holding the integer score, open count, closed nearby count, camera count, longest gap, main road share, and five explained factors.
- **Route_Selection**: The act of choosing which route the person takes. It belongs to the interface and is not part of the Night_Scorer.

## Requirements

### Requirement 1: Final score range and composition

**User Story:** As a person leaving late, I want one comparable number per route, so that I can see the trade between routes at a glance.

#### Acceptance Criteria

1. WHEN the Night_Scorer scores a route, THE Night_Scorer SHALL return a score that is an integer from 0 to 100 inclusive.
2. WHEN the Night_Scorer scores a route, THE Night_Scorer SHALL compute the score as the Weights for the chosen Mode applied to the Spread_Score, Gap_Score, Help_Score, Road_Score, and Camera_Score.
3. THE Night_Scorer SHALL use Weights that sum to 1 for each Mode.
4. WHEN the Night_Scorer scores a route, THE Night_Scorer SHALL return five factors with the ids spread, gap, help, roads, and cameras, each with a label, an integer score, and a one-line detail.
5. THE Night_Scorer SHALL compute the score from its input alone, without network access.

### Requirement 2: Spread beats a raw count

**User Story:** As a person choosing a route, I want open places spread along the whole way to count for more than the same places in one cluster, so that a cluster followed by an empty stretch does not look safe.

#### Acceptance Criteria

1. WHEN two routes have the same number of open Places and the Places on the first route cover more Route_Samples, THE Night_Scorer SHALL give the first route a higher Spread_Score.
2. WHEN a Route_Sample has several open Places within Reach, THE Night_Scorer SHALL count that Route_Sample once in the Spread_Score.
3. WHEN the summed Coverage_Weight of open, non-camera Places within Reach of a Route_Sample is at least 1, THE Night_Scorer SHALL mark that Route_Sample as a Covered_Sample.
4. WHEN a route has the same open count but a shorter longest Dark_Gap, THE Night_Scorer SHALL give that route a higher Gap_Score and a higher or equal score.
5. THE Night_Scorer SHALL report the open count as the number of open, non-camera Places within 1.15 times the Reach base distance of any Route_Sample.
6. WHEN a route has no Route_Samples, THE Night_Scorer SHALL return a Spread_Score of 0.

### Requirement 3: Opening hours at the chosen clock time

**User Story:** As a person leaving at a chosen hour, I want only places that are open then to count, so that a shop that closes at 20:00 does not make a 02:00 route look busy.

#### Acceptance Criteria

1. WHEN the chosen time is given as an hour and minute, THE Hours_Resolver SHALL be called with a Clock_Date whose local `getHours()` and `getMinutes()` equal that hour and minute on the destination's calendar day.
2. WHEN a Place has an hours string that the `opening_hours` parser accepts, THE Hours_Resolver SHALL return the parser state at the Clock_Date as `open` and set `known` to true.
3. WHEN a Place has no hours string or an empty hours string, THE Hours_Resolver SHALL return `known` as false and `open` from the assumed hours for the Place kind.
4. WHEN the `opening_hours` parser rejects an hours string, THE Hours_Resolver SHALL return `known` as false and `open` from the assumed hours for the Place kind.
5. WHEN hours are unknown, THE Hours_Resolver SHALL assume hospital, police, and fuel Places are open at every hour.
6. WHEN hours are unknown, THE Hours_Resolver SHALL assume pharmacy and clinic Places are open from 08:00 to 19:59, transit Places from 05:00 to 22:59, and all other Places from 10:00 to 19:59.
7. IF a Place is closed at the chosen time, THEN THE Night_Scorer SHALL exclude that Place from coverage and from the open count.
8. WHEN a closed non-camera Place lies within the route buffer, THE Night_Scorer SHALL add it to the closed nearby count.
9. WHEN a Place is transit and open, THE Night_Scorer SHALL use a Coverage_Weight of 0.35 from 23:00 to 04:59 and 1 at other hours.
10. WHILE only one open transit Place is within Reach of a Route_Sample between 23:00 and 04:59, THE Night_Scorer SHALL leave that Route_Sample uncovered.

### Requirement 4: 24/7 places reach farther

**User Story:** As a person walking at night, I want a 24/7 place to count for a slightly wider stretch, so that places I can rely on are credited.

#### Acceptance Criteria

1. WHEN an hours string, ignoring spaces and letter case, contains `24/7` or `00:00-24:00`, THE Hours_Resolver SHALL return `open` and `alwaysOpen` as true and `known` as true without running the parser.
2. WHEN a Place is `alwaysOpen` and is not a camera, THE Night_Scorer SHALL use a Reach of 1.25 times the Mode's base Reach for that Place.
3. WHEN an open `alwaysOpen` Place lies farther from a Route_Sample than the base Reach but within 1.25 times the base Reach, THE Night_Scorer SHALL count that Route_Sample as covered by that Place.
4. WHEN a Place has ordinary hours and lies farther than the base Reach from a Route_Sample, THE Night_Scorer SHALL not count that Route_Sample as covered by that Place.
5. WHEN a Place is `alwaysOpen` and is not transit, THE Night_Scorer SHALL multiply its Coverage_Weight by 1.1.

### Requirement 5: Walk and drive use different weights

**User Story:** As a person on foot or in a car, I want the score to weigh what matters for my mode, so that a route is judged the way I will travel it.

#### Acceptance Criteria

1. WHEN the Mode is walk, THE Night_Scorer SHALL use the walk Weights.
2. WHEN the Mode is drive, THE Night_Scorer SHALL use the drive Weights.
3. THE Night_Scorer SHALL give the walk Weights a larger spread weight and a larger gap weight than the drive Weights.
4. THE Night_Scorer SHALL give the drive Weights a larger roads weight and a larger cameras weight than the walk Weights.
5. WHEN the Mode is walk, THE Night_Scorer SHALL use a Reach base of 140 m, a camera range of 120 m, and a gap limit of 700 m.
6. WHEN the Mode is drive, THE Night_Scorer SHALL use a Reach base of 230 m, a camera range of 180 m, and a gap limit of 1600 m.

### Requirement 6: Dark gaps

**User Story:** As a person leaving late, I want to know the longest stretch with nothing open, so that I can see where the route goes quiet.

#### Acceptance Criteria

1. WHEN the Night_Scorer scores a route, THE Night_Scorer SHALL report the longest Dark_Gap in metres together with its start and end distance from the route start.
2. WHEN the first Route_Sample is not a Covered_Sample, THE Night_Scorer SHALL start the Dark_Gap at distance 0.
3. WHEN the last Route_Sample is not a Covered_Sample, THE Night_Scorer SHALL end the Dark_Gap at the route's total distance.
4. WHEN every Route_Sample is a Covered_Sample, THE Night_Scorer SHALL report a longest Dark_Gap of 0 m and a Gap_Score of 100.
5. WHEN the longest Dark_Gap is at least the gap limit for the Mode, THE Night_Scorer SHALL return a Gap_Score of 0.
6. WHEN the longest Dark_Gap is under 80 m, THE Night_Scorer SHALL describe the gap factor as "No long stretch without an open place".
7. WHEN the longest Dark_Gap is 950 m or more, THE Night_Scorer SHALL describe it in kilometres with one decimal place, and otherwise in metres rounded to the nearest 10.

### Requirement 7: Help points

**User Story:** As a person leaving late, I want to know whether a hospital, police station, or pharmacy is near the route, so that help is within reach if I need it.

#### Acceptance Criteria

1. WHEN an open hospital or police Place lies within the route buffer, THE Night_Scorer SHALL add 4 help points.
2. WHEN an open pharmacy or clinic Place lies within the route buffer, THE Night_Scorer SHALL add 2 help points.
3. WHEN an open fuel Place lies within the route buffer, THE Night_Scorer SHALL add 2 help points for drive and 0.5 help points for walk.
4. THE Night_Scorer SHALL compute the Help_Score as 100 times help points divided by route kilometres times the target, limited to 0 to 100 and rounded, where the target is 3 for walk and 1.4 for drive.
5. THE Night_Scorer SHALL use at least 0.7 km as the route length for the Help_Score.
6. IF a Place is closed, THEN THE Night_Scorer SHALL add no help points for that Place.
7. WHEN no hospital, pharmacy, clinic, or police Place is open within the route buffer, THE Night_Scorer SHALL describe the help factor as "No hospital, pharmacy, or police along the route".
8. WHEN the Mode is walk, THE Night_Scorer SHALL leave fuel out of the help factor detail text.

### Requirement 8: Road class

**User Story:** As a person choosing a route, I want to know whether it follows main roads or small internal streets, with a view that fits how I travel.

#### Acceptance Criteria

1. WHEN the Mode is drive, THE Night_Scorer SHALL score motorway, trunk, and primary roads at 1, secondary at 0.85, tertiary at 0.55, unclassified and residential at 0.28, living street and service at 0.12, and track, path, footway, and cycleway at 0.05.
2. WHEN the Mode is walk, THE Night_Scorer SHALL score primary and secondary roads at 1, tertiary, residential, pedestrian, and living street at 0.78, unclassified at 0.5, footway, path, and cycleway at 0.32, service and track at 0.18, and motorway and trunk at 0.1.
3. WHEN a road class is not listed for the Mode, THE Night_Scorer SHALL score it at 0.5.
4. WHEN a road class ends in `_link`, THE Night_Scorer SHALL score it as the same class without the suffix.
5. THE Night_Scorer SHALL give a residential street a higher road class score for walk than for drive.
6. THE Night_Scorer SHALL compute the Road_Score as the length-weighted mean of the road class scores along the route, multiplied by 100 and rounded.
7. WHEN the Mode is walk, at least 200 m of the route has known lighting, and at least half of that known length is lit, THE Night_Scorer SHALL add 6 to the Road_Score, up to a maximum of 100.
8. THE Night_Scorer SHALL report the main road share as the fraction of route length whose road class score is at least 0.85 for drive or 0.78 for walk.
9. IF no Route_Sample has a known road class, THEN THE Night_Scorer SHALL describe the roads factor as "Street type wasn't in the map data".

### Requirement 9: Public cameras stay neutral when none are mapped

**User Story:** As a person choosing a route, I want missing camera data not to be read as danger, so that routes in areas with sparse mapping are not penalised.

#### Acceptance Criteria

1. WHEN no public camera is mapped within the camera range of any Route_Sample, THE Night_Scorer SHALL return a Camera_Score of 50.
2. WHEN no public camera is mapped within the camera range of any Route_Sample, THE Night_Scorer SHALL describe the cameras factor as "No public cameras mapped here. That part stays neutral."
3. WHEN public cameras are mapped within the camera range of the route, THE Night_Scorer SHALL compute the Camera_Score as 0.65 times the share of Route_Samples within camera range of a camera plus 0.35 times a count score, rounded.
4. THE Night_Scorer SHALL compute the count score as 100 times the cameras per route kilometre divided by 4 for walk or 2.5 for drive, limited to 0 to 100.
5. THE Night_Scorer SHALL exclude camera Places from coverage, from the open count, from the closed nearby count, and from help points.
6. WHEN the Camera_Score is at least 70, THE Night_Scorer SHALL describe the cameras as spread along the route, and otherwise as clustered rather than spread.
7. THE Night_Scorer SHALL report the camera count from cameras mapped in the OpenStreetMap data supplied to it and SHALL NOT add cameras that the input does not contain.

### Requirement 10: The score does not choose the route

**User Story:** As a person leaving late, I want to see both routes and decide myself, so that the app informs my choice without making it.

#### Acceptance Criteria

1. THE Night_Scorer SHALL accept one route per call and return one NightScore for it.
2. THE Night_Scorer SHALL return no recommendation, ranking, or preferred-route field.
3. THE Night_Scorer SHALL leave Route_Selection to the interface.

### Requirement 11: Honest, calm wording

**User Story:** As a person reading the score, I want calm, specific wording that does not promise safety, so that I can trust what it says.

#### Acceptance Criteria

1. WHEN the Night_Scorer writes a factor detail, THE Night_Scorer SHALL state what the route contains, such as counts, distances, and percentages taken from the input.
2. THE Night_Scorer SHALL write factor details without safety promises, warnings aimed at the person, or jokes about danger.
3. WHEN the interface shows a night score, THE interface SHALL state that the score is a guide built from public map data.
