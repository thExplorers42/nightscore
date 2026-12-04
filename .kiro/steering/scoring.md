---
inclusion: fileMatch
fileMatchPattern: "lib/score.ts"
---

# Scoring rules

These rules are the product. A change that breaks one of them is a bug.

- Spread beats a raw count. The same number of open places scores higher when they cover the route than when they sit in one cluster.
- Walking and driving use different weights. Walking weighs spread and dark gaps more. Driving weighs main roads and cameras more.
- A residential street scores higher for walking than for driving.
- One shop can cover a point. One bus stop at 2 a.m. cannot. Transit at night is only a fraction of a shop.
- A 24/7 place reaches a little farther than a place with ordinary hours.
- Closed places never cover a point and never add to the open count.
- Zero mapped cameras score 50, not 0.
- The final score is an integer from 0 to 100.
- The formula does not select a route. Selection stays in the interface.

Clinics follow pharmacy hours and pharmacy help points. A fuel station adds a full help point when driving and a half point when walking. A lit residential street can add a small bonus to the walking road score. The exact numbers live in `lib/score.ts` and in `.kiro/specs/night-score/requirements.md`, which was written from the code.
