# How Kiro was used

Kiro CLI 3.8.1, signed in, wrote the night-score requirements. The rest of the app was built in this session around that formula. This file answers the Kiroween write-up questions from what actually happened.

## Which Kiro surfaces

Kiro CLI only. The Kiro provider inside this coding environment was turned off, so work went through `~/.local/bin/kiro-cli` in spec mode. IDE, Web, and Crew were not used.

## Spec-driven development

Command, from the project root:

```bash
kiro-cli chat --no-interactive --trust-all-tools --trust-workspace --mode spec
```

The prompt asked for requirements, design, and tasks that describe the scorer as it behaves, with EARS criteria, and told Kiro not to edit application code.

Spec mode stopped on two questions it could not ask in a non-interactive run ("new feature or bugfix?", "requirements or design first?"). It assumed a new feature, started at requirements, and wrote [`.kiro/specs/night-score/requirements.md`](.kiro/specs/night-score/requirements.md). That file is the useful part. It names nine places the code is more specific than the steering notes, including clinics, the walking fuel weight, the lit-street bonus, and cameras dropping below 50 once any are mapped.

Design and the task list were written afterwards in the same folder so the spec is complete. The tasks are checked because the code and the tests already exist. Compared with asking for the whole app in one chat, the spec is the part that will still be true when the interface changes: the acceptance criteria name the numbers.

## Steering

[`.kiro/steering/`](.kiro/steering/) holds product, tech, structure, scoring (`fileMatch` on `lib/score.ts`), and interface (`fileMatch` on components). Scoring steering is what Kiro read. After the requirements came back, the steering file was updated so clinics and the fuel-on-foot rule are not contradicted.

## Hooks

[`.kiro/hooks/night-score-tests.json`](.kiro/hooks/night-score-tests.json) runs `npm test` after a save of `lib/score.ts` or `lib/hours.ts`. It is a CLI hook definition. This session's edits were not made inside a Kiro session, so the hook did not fire here. The same test command was run directly. Nine tests passed, including spread versus a cluster of the same eight shops.

## Custom agent

[`.kiro/agents/score-reviewer.json`](.kiro/agents/score-reviewer.json) can read the scorer and run `npm test`. It cannot write product code. It was not launched in this session.

## Skills

[`.kiro/skills/night-score/SKILL.md`](.kiro/skills/night-score/SKILL.md) is the short procedure for changing the formula without breaking the spread rule.

## MCP

[`.kiro/settings/mcp.json`](.kiro/settings/mcp.json) points at the fetch MCP server. Kiro's spec run did not call it. It read the local files.

## Powers

None. No power was a better fit than the public map services the app already calls.

## What Kiro did not do

Kiro did not build the interface, the routers, or the tests. Those were written in this session, then checked in the browser. A production build left the map black because MapLibre's worker URL did not survive the bundle. That bug and the fix are in [`.kiro/specs/map-worker/bugfix.md`](.kiro/specs/map-worker/bugfix.md).
