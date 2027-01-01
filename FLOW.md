# System flow

Diagrams are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Before a run

1. `world/building.ts` builds one model: rooms, walls, furniture, doors, stairs and the navigation graph. Drawing and navigation both use it.
2. `world/routes.ts` runs A* from each occupant's start to both exits and stores two planned routes each.
3. The user picks Fire or Earthquake, a routing method and any conditions. `Simulation.reset` creates ten occupants, the hazard model and the direction signs.

## Every simulation step (1/30 second)

| Order | Input | Processing | Output |
| --- | --- | --- | --- |
| 1 | Scenario, elapsed time | `HazardModel.update` grows fire and smoke, or drops debris | Hazard level per zone, blocked edges, events |
| 2 | Occupants' remaining routes | `Simulation.world` counts users of each edge | Route load |
| 3 | Hazards, load, own state | `Agent.update` observes, checks the route, then walks or replans | Position, state, log |
| 4 | Blocked edges, chosen routes | `updateIndicators`, every 0.25 s or on a new blockage | Green, red, amber or gray arrows |
| 5 | Occupant states | Engine checks if everyone is safe or stranded | Finished status and results |

## When an occupant decides

1. Get the planned path to each exit.
2. Reject any path with an edge the occupant knows is blocked, and record the reason.
3. For each rejected path, ask A* for a detour to the same exit.
4. Score every feasible path for safety, distance and congestion.
5. Pick the highest utility, or keep the current route if the lead is under 0.05.
6. With no feasible path, enter *Assistance required*.

A decision happens after the reaction time, every 2 seconds, when the route is blocked, and when hazard on a remaining segment rises by more than 0.20.

An occupant learns of a blockage when the controller reports it, or at once if it is in the same or a connected zone. At a staircase that is at its limit, it waits until someone leaves.

## To the screen

`App.tsx` advances the simulation from `requestAnimationFrame`. The Canvas renderer draws the building, hazards, routes, signs and occupants, interpolating between steps. React panels read the same objects to show scores, rejected routes, logs and metrics. Nothing is sent to a server.

## Without the browser

`npm run simulate` and the `npm run evaluate` commands load the same simulation code in Node.js and write JSON and Markdown.

## Example: A06 in the fire

This is from `samples/fire.output.json`.

1. 3.4 s: Route B scores 0.97 and Route A 0.95. It heads for Staircase B.
2. 14.9 s: hazard on the route rises to 0.41. Route A leads by only 0.03, so it stays on Route B.
3. 15.6 s: fire blocks Staircase B. It stops and replans.
4. 16.1 s: Route A scores 0.94 and the detour 0.71. It turns toward Staircase A.
5. 45.0 s: it reaches Safe zone A.
