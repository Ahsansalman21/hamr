# Reflection

## Technical challenges

- **Routes that fail mid-walk.** An occupant can be halfway along a segment when it becomes blocked. The code lets it back out the way it came and stops it crossing.
- **Avoiding dithering.** Two similar routes can swap places at every review. A 0.05 switching margin prevents this.
- **Fair comparison.** Both baselines had to share the same hazards, movement and seeds, so that only the routing differs.

## What the evaluation taught us

- Replanning made the big difference. The utility function did not clearly beat shortest path with replanning in the standard scenarios.
- Conditions decide whether the utility function helps. It saved time when blocked-route reports were late, because it was already moving away from rising hazard.
- A reasonable-looking formula still needs a baseline. Without one, 10 of 10 evacuated would have looked like proof that the scoring works.

## Limitations

- One fixed building, ten occupants and two scenarios.
- Hazard behaviour is synthetic and must not be used for real safety decisions.
- Blocked-route reports can be late, but are never wrong or lost, and hazard readings are always live.
- Occupants do not panic, get injured or help each other.
- Each occupant's two planned routes are almost equally long, so there is little for the utility function to choose between.
- Safety uses current hazard levels and does not predict where fire will spread.

## Future improvements

- Predicting hazard along a route at the time the occupant would arrive.
- Larger buildings with more exits and occupants, where congestion matters more.
- Missing or wrong reports, and late hazard readings.
- Capacity limits on corridors and doors, not only stairs.
- Testing a safety-heavier weighting on buildings it was not chosen from.

## Individual reflections

To be written by each member in their own words.

### Ahsan Salman

### Mahnoor Sajjad

### Hijab Fatima
