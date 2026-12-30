# HAMR

**Hazard-Aware Multi-Agent Routing** (Project A03)
*A Utility-Based Multi-Agent Emergency Routing and Directional Lighting Simulator*
Predict. Adapt. Protect.

HAMR simulates ten occupants evacuating a two-storey residential building during a fire or an earthquake. Each occupant scores its own evacuation routes, and an emergency controller sets directional lighting to match. Everything runs locally in the browser, with no backend, external API or machine learning.

> **Educational simulation only.** Fire growth, smoke, earthquake damage and route safety values are simplified synthetic models. They are not validated engineering predictions, and HAMR must not be used as real-world emergency guidance.

## Run it

Requires Node.js 20.19 or newer.

```bash
npm install
npm run dev        # development server, http://localhost:5173
npm test           # simulation tests
npm run build      # type check and production build into dist/
npm run preview    # serve the production build
```

## Using the simulator

1. Choose **Fire** or **Earthquake**, then **Start simulation**.
2. Click an occupant on the plan, or an ID in the sidebar, to see its observations, routes, scores and decision log.
3. Turn on **Follow occupant** to track it across floors. Drag to pan, scroll to zoom, and use the frame button to reset the camera.
4. Pause, reset or change speed (0.5x, 1x, 2x) from the bottom bar. A results summary opens when the scenario ends.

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

**2. Observation.** Occupants sense hazards in their own zone and connected zones. The controller broadcasts blocked routes to everyone.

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

Both are deterministic, so every replay is identical.

**Fire.** Fire starts in the Apartment B living room on floor 1. It spreads to Staircase B, the east corridor, the Apartment B hallway and Exit lobby B. Smoke moves between connected rooms. A zone is impassable once its fire level reaches 0.50.

**Earthquake.** Occupants take protective action during 7 seconds of shaking. Falling debris blocks Staircase A and the Apartment B living room doorway on floor 2. A delayed ceiling fall blocks the east corridor on floor 1 at 13.5 seconds, after evacuation has begun.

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
  rendering/    floorplan.ts  static architecture
                renderer.ts   hazards, routes, lights, occupants
                camera.ts     overview and follow modes
  components/   dashboard panels
tests/          world, utility and simulation tests
```

Rendering and navigation read the same building model. Rendering uses `requestAnimationFrame` and interpolates between simulation steps, so playback speed does not affect results.

## Limitations

- Hazards are tracked per room or corridor section, not as a continuous field, and do not follow real fire or structural physics.
- Occupants are not injured, do not panic and do not help each other. Smoke only slows them.
- The controller shares blocked routes instantly and perfectly.
- Walking speeds, reaction times, hazard rates and utility weights are illustrative values, not calibrated ones.
- There is one fixed building, ten occupants and two scenarios.
- Occupants walk along graph edges. Crowding is modelled by queueing and by the congestion score, not by physical collisions.
