# Guide for AI coding agents

HAMR is a browser simulation of ten occupants evacuating a two-storey building in a fire or earthquake. It is an academic project (A03) and an educational simulation only.

## Commands

```bash
npm install
npm run dev
npm test
npm run build        # type check and production build
npm run simulate -- --scenario fire --strategy utility --seed 7
npm run evaluate     # rewrites evaluation/RESULTS.md and results.json
npm run evaluate:search | evaluate:conditions | evaluate:weights
```

## Structure

- `src/world/` building model and precomputed routes
- `src/simulation/` clock, occupants, utility, A*, hazards, lighting, seeded variation
- `src/rendering/` Canvas drawing and camera
- `src/components/` React panels
- `evaluation/`, `scripts/`, `samples/` baselines, command line and example runs
- `tests/` Vitest tests

## Constraints

- No backend, external API, machine learning or 3D.
- Keep `src/simulation/` and `src/world/` free of React and browser APIs.
- Without a seed, both scenarios must replay identically. Use `variation.ts` for randomness, never `Math.random`.
- Keep the A* heuristic admissible: edge weights must be at least 1.
- New conditions must be off by default, so the sample outputs do not change.
- An occupant must never select a route it knows is blocked, enter a blocked segment, cross a wall or jump between positions.
- Log messages must come from calculated values.
- Do not tune weights or scenarios to improve the evaluation result.
- Keep the "educational simulation only" notice in the README.

## Conventions

- TypeScript strict mode, two-space indent, single quotes.
- Comments explain why, not what.
- Units are metres and seconds. Scores and hazard levels run from 0 to 1.
- Do not write claims about team members' work. They fill in those sections themselves.
