# Swamp

For small service companies anywhere in the United States. The mainland comes first. Puerto Rico is supported, never assumed.

| Question | Source |
| --- | --- |
| What can change, and who may do it? | `src/domain/actions.ts` |
| What does each person receive? | `src/domain/view.ts` |
| What may be a file, and who sees it? | `src/domain/files.ts` |
| Where does a job, an estimate or an invoice stand? | `src/domain/work.ts` and `src/domain/money.ts` |
| What waits for the owner? | `src/domain/attention.ts` |
| What day is it? | `src/domain/time.ts` |
| How is it saved? | `server/api.ts`, `server/data.ts` and `db/` |
| Where are the files, and how do they get there? | `server/storage.ts`, `server/files.ts` and `src/files.ts` |
| How does it run online, and how is a database prepared? | `README.md`, `server/site.ts`, `server/vercel.ts` and `server/setup.ts` |

## Rules

- This repository is public. Use made-up people, places and amounts only. No client data, keys, account names or project ids. The example is in English, with mainland addresses and 555-01xx phones.
- Swamp is the software. The business has its own name in Settings, and its papers show only that one.
- The crew never receives prices, private notes, estimates, invoices, payments, private comments or private files. `viewFor` writes the crew's copy field by field. Test any new field in `server/api.check.ts`.
- "Today" and every stored day are the company's, from `nowFor` and its `zone`. Never use the zone of the server or the phone. `ZONES` in `src/domain/types.ts` is the list, and `view.zone` is for showing hours.
- Tax is one optional percent with the name that the company wrote (`taxName`). Never decide whether something is taxed.
- Work and money are separate. A job can be billed and unfinished, or finished and not billed. `toBill` keeps a finished job in view until its whole approved price is billed, or the owner says that nothing is left (`settled`).
- A planned visit follows the crew when the crew changes (`editOrder`). Nobody changes their own email or access.
- A job can wait for an approved estimate (`quote`). `started` is the day it was approved or the owner began anyway, and its days count from there. While it waits, no task can be finished.
- An estimate or an invoice gets its number when the owner finishes it (E2026-001 and 2026-001). The code calls that `sent`, but the owner sends the paper, not the program, so no button or message says that the program sent it. After that it never changes: the owner makes another. One job never has two estimates waiting for an answer.
- Nobody types a percent. Progress is the number of finished tasks.
- `moveOrder` moves a card. `begun` says that the work started. A visit from before the approval never sets it. `phaseOf` only reads it.
- A change to a job writes its own line in `notes`, as a code and values, never a sentence. Lines about money are private.
- Every table and query names its company. The checks fail when one does not. The tables for sign-in are shared.
- Every change is a named action, checked in `server/input.ts`. New things bring their id, so a retry saves once.
- The limits of every field are `MAX` in `src/domain/actions.ts`. The forms and `server/input.ts` use the same ones.
- What an owner adds as a file starts private when its name speaks of money, or when nobody can tell what it is (`startsPrivate` in `src/domain/files.ts`). The server decides it, and the owner changes it in the file's row.
- A new field needs a column in a new numbered file in `db/`, and its name in `server/data.ts`. Never edit a file that was already applied. `applyFiles` runs them for tests and for real databases.
- Answers and logs never carry a database error's details, or say who may sign in.
- Run all four test and build commands after a change. GitHub runs them too.

## Design

- The code says `order` and `place`. The screens say Job / Trabajo and Customer / Cliente.
- Build with what is here: `src/components/ui` (shadcn on Radix), `src/ui/kit.tsx` for forms, `src/ui/bits.tsx` for screens. For something new, find a real component on 21st.dev, keep its behavior, use our tokens and write its address in the file.
- Icons come from Phosphor. Filled marks the active place. No second icon set.
- The page is a gray canvas with one white surface. Green is for the main button and what is chosen. Red is only for late or lost. Take colors, sizes and corners from `src/styles.css`.
- A status is `PhaseMark` and its words. The lily pad is the logo and fills as the job moves. No pills, gradients or tinted notice boxes. A notice is a plain sentence.
- One main button per screen: the next thing to do.
- Every state, date and problem gets its words from `useLabels` in `src/labels.ts`. A field says what is missing in our words, under it (`missing` and `wrong` in `src/ui/kit.tsx`).
- Only the checkbox finishes a task. The words open the job.
- What can be taken back shows a message with Undo (`useAct` and `useSay` in `src/ui/bits.tsx`). What cannot asks first (`Ask`).
- A sheet with something written asks before it closes. The X, Escape and the phone's Back all go through `Shell` in `src/ui/kit.tsx`. Anything else that covers the page uses `OnBack` (`src/ui/back.ts`), so Back closes it and stays on the page.
- A dialog gives the focus back to what opened it (`src/components/ui/dialog.tsx`). Do not write it again in a screen.
- Text at 200% on a 390 px phone has to fit. `max-[19rem]` is that case. Let fields and phone numbers wrap to a new line instead of giving them fixed columns.
- Dragging is for a mouse. Everything it does is also in the card's menu and on the keyboard.
- `vercel.json` blocks inline scripts and `<style>`. Put styles in `src/styles.css`, also the ones for printing. A library that adds its own `<style>` needs its styles imported.
- Write copy in Spanish and English together with `tx(es, en)`. English is the default. Short, active and specific. An empty list says what to do next.
- A link that covers a row is named by the job and its customer only. Status, dates and people sit beside the link.
- The board loads on wide screens only, through `late` in `src/ui/Late.tsx`. Its `Late` shows a message if it cannot load.
