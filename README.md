# HAMR

**Hazard-Aware Multi-Agent Routing** (Project A03)
*A Utility-Based Multi-Agent Emergency Routing and Directional Lighting Simulator*
Predict. Adapt. Protect.

HAMR simulates ten occupants evacuating a two-storey residential building during a fire or an earthquake. Each occupant scores its own evacuation routes, and an emergency controller sets directional lighting to match. Everything runs locally in the browser, with no backend, external API or machine learning.

> **Educational simulation only.** Fire growth, smoke, earthquake damage and route safety values are simplified synthetic models. They are not validated engineering predictions, and HAMR must not be used as real-world emergency guidance.

## Problem

In an emergency, the nearest exit is not always the safest, and a planned route can become blocked while people are on it. HAMR explores how agents can choose and change evacuation routes as conditions change, and tests that against shortest-path-only routing.

## Features

- Ten independent occupants with local observations, route scores and decision logs
- A* routing, with replanning when a route is blocked or becomes hazardous
- Fire, smoke and earthquake debris that change which routes are open
- Directional emergency lighting that follows the current safe routes
- Follow camera, floor switching, playback speeds and a results summary
- A switch between HAMR and two shortest-path baselines
- Optional harder conditions: a second fire location, varied speeds, limited staircases and late reports
- Repeatable evaluation of routing, search methods, conditions and utility weights

**Stack:** React, TypeScript, Vite, HTML Canvas and Vitest. `package.json` and `package-lock.json` list every dependency, the equivalent of `requirements.txt`. No environment variables are needed.

## Run it

Requires Node.js 20.19 or newer.

```bash
npm install
npm run dev        # development server, http://localhost:5173
npm test           # simulation tests
npm run build      # type check and production build into dist/
npm run preview    # serve the production build
npm run evaluate   # compare with the shortest-path baselines
npm run evaluate:search       # compare A* with Dijkstra and breadth-first search
npm run evaluate:conditions   # compare under harder conditions, about a minute
npm run evaluate:weights      # vary the utility weights, about a minute
npm run simulate -- --scenario fire --seed 7   # one run, printed as JSON
```

## Using the simulator

1. Choose **Fire** or **Earthquake**, then **Start simulation**.
2. Click an occupant on the plan, or an ID in the sidebar, to see its observations, routes, scores and decision log.
3. Turn on **Follow occupant** to track it across floors. Drag to pan, scroll to zoom, and use the frame button to reset the camera.
4. Use **Routing** to replay the same emergency with a baseline, and **Conditions** to make it harder. Changing either resets the run. An amber dot means the conditions are not standard.
5. Pause, reset or change speed (0.5x, 1x, 2x) from the bottom bar. A results summary opens when the scenario ends.

Good occupants to watch:

| Scenario | Occupant | What it shows |
| --- | --- | --- |
| Fire | A06, A07 | Head for Staircase B, then cross the building when fire takes it |
| Fire | A02 | Backs out of the east corridor when fire blocks it mid-crossing |
| Earthquake | A01 | Reroutes after a delayed ceiling fall |
| Earthquake | A09 | Has no feasible route and asks for assistance |

## AI methodology

HAMR uses rule-constrained, utility-based agents. Rules decide which actions are allowed, and utility decides which allowed route is best.

**1. Route knowledge.** The building model generates a weighted navigation graph. `world/routes.ts` precomputes two routes per starting location using A*, one to each exit. On floor 2 each uses a different staircase.

**2. Observation.** Occupants sense hazards in their own zone and connected zones. The controller broadcasts blocked routes to everyone, at once by default or after a chosen delay.

**3. Feasibility.** Any route with a blocked segment is rejected before scoring. A* then looks for a detour to the same exit.

**4. Utility.** Each feasible route is scored, with every term between 0 and 1:

```
Utility = 0.50 × Safety + 0.30 × DistanceEfficiency + 0.20 × CongestionScore
```

| Term | Calculation |
| --- | --- |
| Safety | 1 − exposure, where exposure is half the length-weighted mean hazard and half the worst segment |
| Distance efficiency | shortest feasible distance ÷ this route's distance |
| Congestion | 1 − (average number of other occupants sharing the route ÷ 8) |

**5. Selection.** The highest utility wins. An occupant changes from a route that is still feasible only if the new one leads by at least 0.05, which prevents dithering.

**6. Re-evaluation.** Occupants re-evaluate every 2 seconds, at once when their route is blocked, and when hazard on a remaining segment rises by more than 0.20. With no feasible route they enter *Assistance required*.

Log messages are generated from these values as they are calculated. No dialogue, score or confidence figure is scripted or random.

**Route recalculations** counts evaluations forced by a blockage or rising hazard, plus periodic checks that changed the route. Routine checks that change nothing are not counted.

### Directional lighting

Each sign tests whether an exit can be reached in every direction it points.

| Light | Meaning |
| --- | --- |
| Green | Recommended direction, at most one per sign |
| Red cross | Blocked, or leads to no reachable exit |
| Amber | Open but hazardous, or on hold during shaking |
| Gray | Inactive or not recommended |

Green follows the majority of occupants routed through that point. If there are none, it follows the lowest hazard-weighted path.

## Scenarios

Both are deterministic, so every replay is identical. A numbered variation changes speeds, reactions and hazard pace, and repeats exactly too.

**Fire.** Fire starts in the Apartment B living room on floor 1. It spreads to Staircase B, the east corridor, the Apartment B hallway and Exit lobby B. Smoke moves between connected rooms. A zone is impassable once its fire level reaches 0.50. Under **Conditions** it can start in the Apartment A living room on floor 2 instead, which cuts off Staircase A.

**Earthquake.** Occupants take protective action during 7 seconds of shaking. Falling debris blocks Staircase A and the Apartment B living room doorway on floor 2. A delayed ceiling fall blocks the east corridor on floor 1 at 13.5 seconds, after evacuation has begun.

## Evaluation

Mean over 30 seeded runs, with the same seeds for each strategy:

| | HAMR utility | Shortest path, replans if blocked | Shortest path only |
| --- | --- | --- | --- |
| Fire: evacuated of 10 | 10.00 | 10.00 | 6.70 |
| Fire: total evacuation time | 47.15 s | 47.36 s | 39.91 s* |
| Earthquake: evacuated of 10 | 9.00 | 9.00 | 4.00 |
| Earthquake: total evacuation time | 47.94 s | 47.94 s | 44.17 s* |

*Shorter only because fewer people got out.

Replanning made the difference. Utility scoring showed no clear gain over a shortest-path router that can also replan. The [evaluation notes](evaluation/README.md) explain why, and the [full results](evaluation/RESULTS.md) include congestion and hazard exposure.

HAMR did gain time in two [harder conditions](evaluation/CONDITIONS.md), again over 30 seeds. It was 9.45 s faster (95% interval 7.12 to 11.79) when blocked-route reports came 10 s late, and 1.72 s faster (0.68 to 2.75) when fire started upstairs. It did not evacuate more people in either. The first gain depends on HAMR still receiving live hazard readings.

## Structure

```
src/
  world/        building.ts   rooms, walls, furniture, stairs, graph, occupants
                routes.ts     precomputed route knowledge
  simulation/   engine.ts     fixed 30 Hz clock, reset, results
                agents.ts     occupant states and decisions
                utility.ts    scoring
                navigation.ts A* search
                hazards.ts    fire, smoke, debris
                lighting.ts   directional signs
                variation.ts  optional seeded variation
  rendering/    floorplan.ts  static architecture
                renderer.ts   hazards, routes, lights, occupants
                camera.ts     overview and follow modes
  components/   dashboard panels
evaluation/     metrics, method and results
scripts/        command-line simulation and evaluation
samples/        example inputs and outputs
docs/           architecture and course concepts
tests/          world, utility, search, simulation and baseline tests
```

Rendering and navigation read the same building model. Rendering uses `requestAnimationFrame` and interpolates between simulation steps, so playback speed does not affect results.

## Limitations

- Hazards are tracked per room or corridor section, not as a continuous field, and do not follow real fire or structural physics.
- Occupants are not injured, do not panic and do not help each other. Smoke only slows them.
- Blocked-route reports can be late but are never wrong or lost. Hazard readings used for scoring are always live.
- Walking speeds, reaction times, hazard rates and utility weights are illustrative values, not calibrated ones.
- There is one fixed building, ten occupants, two scenarios and two fire locations.
- Occupants walk along graph edges. Crowding is modelled by queueing and by the congestion score, not by physical collisions.

## Documents

| Document | Contents |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Component, state and decision diagrams |
| [docs/COURSE_CONCEPTS.md](docs/COURSE_CONCEPTS.md) | PEAS, A* and utility, mapped to code and tests |
| [FLOW.md](FLOW.md) | Data flow from scenario to screen |
| [DECISIONS.md](DECISIONS.md) | Technical decisions and trade-offs |
| [AI_USAGE.md](AI_USAGE.md) | How AI tools were used and checked |
| [REFLECTION.md](REFLECTION.md) | Challenges, limitations and future work |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Team responsibilities and workflow |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents |

## Team

Ahsan Salman (F2024376264), Mahnoor Sajjad (F2024376283) and Hijab Fatima (F2024376282). CC371 Artificial Intelligence, University of Management and Technology.
