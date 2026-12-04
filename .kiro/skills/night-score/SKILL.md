---
name: night-score
description: Review or explain Nightscore's night-activity score, including spread versus count, opening hours, walk versus drive weights, and public cameras.
---

# Night score

Use this when changing how a route gets its night score.

1. Read `.kiro/steering/scoring.md` before editing `lib/score.ts`.
2. Keep the score a comparison aid. Do not make it pick the route.
3. A closed place never covers a point. Unknown shop hours at night stay closed. Unknown hospitals, police, and fuel stay open. Clinics follow shop hours unless they publish hours.
4. Zero mapped cameras score 50. Do not treat missing camera data as danger.
5. Run `npm test`. The spread-versus-cluster test is the one that must stay true: the same count of open places scores higher when they are spread out.
