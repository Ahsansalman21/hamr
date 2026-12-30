# Team and contributions

| Member | Student ID |
| --- | --- |
| Ahsan Salman | F2024376264 |
| Mahnoor Sajjad | F2024376283 |
| Hijab Fatima | F2024376282 |

The initial code, evaluation and documents were generated with Claude. See [AI_USAGE.md](AI_USAGE.md).

## Assigned areas

Each member is assigned an area to study, review, maintain and explain. **These are responsibilities, not a record of who wrote the code.**

| Member | Area | Main files |
| --- | --- | --- |
| Ahsan Salman | Agents, decisions and simulation clock | `src/simulation/agents.ts`, `utility.ts`, `engine.ts` |
| Mahnoor Sajjad | Building, A* search and routes | `src/world/`, `src/simulation/navigation.ts`, `tests/world.test.ts` |
| Hijab Fatima | Hazards, lighting and evaluation | `src/simulation/hazards.ts`, `lighting.ts`, `variation.ts`, `evaluation/` |

Everyone should understand the whole system, because the viva is individual.

## Completed contributions

To be filled in by each member with work they did themselves, linked to commits, issues or pull requests.

| Member | Contribution | Link |
| --- | --- | --- |
| Ahsan Salman | | |
| Mahnoor Sajjad | | |
| Hijab Fatima | | |

## Making a change

1. Create a branch from `main` using your own GitHub account.
2. Make one focused change and add a test if behaviour changes.
3. Run `npm test` and `npm run build`.
4. If routing, hazards or movement changed, run `npm run evaluate` and check the numbers quoted in the documents.
5. Open a pull request and ask another member to review it.
