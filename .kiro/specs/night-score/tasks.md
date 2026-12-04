# Tasks: night score

Requirements are in [requirements.md](requirements.md). Kiro CLI wrote that file from the code. These tasks record what is already in the repo.

- [x] 1. Score a route as an integer from 0 to 100 from the five weighted factors, with no network inside the scorer. (Requirements 1, 10)
- [x] 2. Score spread by coverage, not by a raw count, and report the longest dark gap. (Requirements 2, 6)
- [x] 3. Resolve opening hours at the destination's clock, including unknown-hour assumptions and 24/7 reach. (Requirements 3, 4)
- [x] 4. Use different weights, reach, and road-class tables for walking and driving. (Requirements 5, 8)
- [x] 5. Count hospitals, police, pharmacies, clinics, and fuel as help, and keep a night bus stop from covering a point on its own. (Requirements 3, 7)
- [x] 6. Keep unmapped cameras at 50, and score mapped cameras by spread and count. (Requirement 9)
- [x] 7. Show two routes, the trade in minutes, the pins, and the dark stretch, and say the score is a guide. (Requirements 10, 11)
- [x] 8. Lock the rules in `lib/score.test.ts` and `lib/hours.test.ts`.
