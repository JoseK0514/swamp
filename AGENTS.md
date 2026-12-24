# Swamp

| Question | Source |
| --- | --- |
| What can change, and who may do it? | `src/domain/actions.ts` |
| What does each person receive? | `src/domain/view.ts` |
| Where does a job, an estimate or an invoice stand? | `src/domain/work.ts` and `src/domain/money.ts` |
| What waits for the owner? | `src/domain/attention.ts` |
| How is it saved? | `server/api.ts`, `server/data.ts` and `db/` |
| How does it run online, and how is a database prepared? | `README.md`, `server/site.ts`, `server/vercel.ts` and `server/setup.ts` |

- This repository is public. Use made-up people, places and amounts only. No client data, keys, account names or project ids.
- Swamp is the software. The business has its own name in Settings, and its papers show only that one.
- The crew never receives prices, private notes, estimates, invoices or payments. `viewFor` writes the crew's copy field by field. Test any new field in `server/api.check.ts`.
- Work and money are separate. A job can be billed and unfinished, or finished and not billed.
- A job can wait for an approved estimate (`quote`). `started` is the day it was approved or the owner began anyway, and its days count from there. While it waits, no task can be finished.
- An estimate or an invoice gets its number when it is sent (E2026-001 and 2026-001). After that it never changes: the owner makes another. One job never has two estimates waiting for an answer.
- Nobody types a percent. Progress is the number of finished tasks.
- Every change is a named action, checked in `server/input.ts`. New things bring their id, so a retry saves once.
- A new field needs a column in a new numbered file in `db/`, and its name in `server/data.ts`. Never edit a file that was already applied. `applyFiles` runs them for tests and for real databases.
- Answers and logs never carry a database error's details, or say who may sign in.
- `vercel.json` blocks inline scripts and `<style>`. Put styles in `src/styles.css`, also the ones for printing.
- Write copy in Spanish and English together with `tx(es, en)`.
- The look is a printed work sheet: white paper, black rules, square corners, boxes with a small name on top. Teal marks what is chosen, done or to press. Red marks a problem. No gradients, pills or tinted notice boxes. The squares show the tasks, and the mark (`src/ui/Mark.tsx`) is made of the same rules and squares.
- Run all four test and build commands after a change. GitHub runs them too.
