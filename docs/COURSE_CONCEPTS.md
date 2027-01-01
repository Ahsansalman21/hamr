# Course concepts in HAMR

## 1. Agents and environments (PEAS)

| | HAMR occupant |
| --- | --- |
| **Performance** | Reach a safe zone, with low hazard exposure, short distance and little congestion |
| **Environment** | Two-storey building with fire, smoke, debris, other occupants and signs |
| **Actuators** | Walk, turn back, use stairs, stay in protective action, ask for assistance |
| **Sensors** | Hazard levels in its own and connected zones, blocked routes from the controller, number of occupants on each route |

The environment is multi-agent, dynamic and sequential. The scripted scenarios are deterministic. An optional seed varies speed, reaction and hazard timing between runs, but nothing is random within a run. With late reports the environment is also partially observable: an occupant may not yet know that a distant route is blocked.

Observations shown in the sidebar are local to the occupant. Route scoring uses shared hazard levels for the whole route, so it assumes building sensors that report to everyone.

- **Code:** `src/simulation/agents.ts` (`Agent`, `observe`, `update`), `src/simulation/engine.ts` (`world`)
- **Evidence:** `tests/simulation.test.ts`, occupant logs in `samples/`

## 2. Informed search (A*)

- **State:** a node in a graph with 84 nodes and 84 edges. **Action:** cross an edge. **Goal:** a safe zone node.
- **Cost g:** edge length in metres. Detours multiply it by at least 1, more where hazard is high.
- **Heuristic h:** straight-line plan distance to the goal.
- **Why h is admissible:** every edge, stairs included, is at least as long as the plan distance between its ends, and multipliers are never below 1. So h never overestimates.
- **Why h is consistent:** by the triangle inequality, h(a) is at most the edge cost plus h(b). A node never needs to be reopened, so the closed set is safe.
- **Code:** `src/simulation/navigation.ts` (`findPath`), `src/world/routes.ts` (`plannedPath`)
- **Evidence:** `tests/world.test.ts`, "finds the same distance as an exhaustive search"

### A* compared with uninformed search

| Search | Order of expansion | Mean nodes expanded | Mean distance |
| --- | --- | --- | --- |
| A* | g + h | 30.75 | 31.56 m |
| Uniform-cost (Dijkstra) | g only, which is A* with h = 0 | 46.25 | 31.56 m |
| Breadth-first | fewest segments | 44.60 | 31.56 m |

All three found equally short routes here, and A* expanded about a third fewer nodes. Breadth-first search is not optimal in general, because it ignores segment length. This graph has few alternative paths, so it happened to match. See [SEARCH.md](../evaluation/SEARCH.md) and `tests/search.test.ts`.

## 3. Rational decisions with a utility function

```
Utility = 0.50 x Safety + 0.30 x DistanceEfficiency + 0.20 x CongestionScore
```

The occupant picks the feasible route with the highest utility. It switches from a route that is still open only if the new one leads by 0.05, which stops it dithering. The weights are design choices, not learned or calibrated.

- **Code:** `src/simulation/utility.ts`, `Agent.evaluate`
- **Evidence:** `tests/utility.test.ts`, comparison in `evaluation/`
- **How much the weights matter:** little in the earthquake, more in the fire. See [WEIGHTS.md](../evaluation/WEIGHTS.md)

## Supporting: rules and explanations

Rules decide what is allowed before utility decides what is best: a route with a blocked segment is rejected, and nobody moves while the ground shakes. Each decision is logged with its scores and main reason. See `Agent.evaluate`, `explainChoice` and `src/simulation/lighting.ts`.

## Not implemented

HAMR does not use a CSP solver, Bayesian networks, MDPs, machine learning or a language model. The seeded runs vary the inputs. They are not probabilistic reasoning by the agents.

## Tools and techniques explored

| Tool or technique | Use in HAMR | Limits |
| --- | --- | --- |
| Fixed-timestep simulation with Canvas interpolation | Results do not depend on frame rate or playback speed | Movement is only as fine as the 1/30 s step |
| Seeded paired simulation runs | Compares strategies on identical conditions, with intervals | Ranges are illustrative, and 30 seeds cannot show very small effects |
| Vitest invariant tests | Checks rules at every step, such as "never selects a blocked route" | Covers this building and these scenarios only |
| Claude, an agentic development tool | Wrote code, tests and documents from a specification | See [AI_USAGE.md](../AI_USAGE.md) |
