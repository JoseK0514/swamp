# NEVORA Field

For small service companies anywhere in the United States. The mainland comes first. Puerto Rico is supported, never assumed.

| Question | Source |
| --- | --- |
| What can change, and who may do it? | `src/domain/actions.ts` |
| What does each person receive? | `src/domain/view.ts` |
| What may be a file, and who sees it? | `src/domain/files.ts` |
| Where does a job, an estimate or an invoice stand? | `src/domain/work.ts` and `src/domain/money.ts` |
| What does a finished paper keep, and what does its customer get? | `src/domain/freeze.ts` and `src/domain/paper.ts` |
| What answers the customer's page? | `server/paper.ts`. The page is `p/index.html` and `src/customer/`, and its words are `src/paperWords.ts` |
| What does Today say, and which job needs what? | `src/domain/attention.ts` gives codes. `src/words.ts` turns them into both languages, without React. |
| When may a due date move, and when does a hold come back? | `src/domain/due.ts` |
| Who is already somewhere else at that time? | `overlaps` in `src/domain/work.ts`, `clashes` in `src/domain/attention.ts`, and `src/sheets/clash.ts` for the forms |
| What does a report send again after a lost answer? | `src/report.ts` |
| What day is it? | `src/domain/time.ts` |
| Which answer shows when several are on their way, and when does an open page read again? | `src/answers.ts`, used by `live` in `src/store.tsx` |
| What happens to words that somebody typed when the session ends or the phone takes the page away? | `src/ui/typed.ts` |
| How is it saved? | `server/api.ts`, `server/data.ts` and `db/` |
| Which jobs does a request read and send, and how do the older ones come? | `loadCurrent` and `loadOlder` in `server/data.ts`, `src/older.ts` and `src/ui/Older.tsx`. `server/older.check.ts` tries it with 5,000 jobs and prints how much is read and sent |
| Where are the files, and how do they get there? | `server/storage.ts`, `server/files.ts` and `src/files.ts` |
| Where are the photos, and how much space is there? | `server/photos.ts`, `server/room.ts` and `roomState` in `src/domain/files.ts` |
| How is the daily copy made, and restored? | `server/copies.ts` says when, `server/copy.ts` has the file itself |
| What does an owner download, and how do its totals match Money? | `src/export.ts`, `src/domain/zip.ts` and `server/export.ts` |
| How does it run online, and how is a database prepared? | `README.md`, `server/site.ts`, `server/vercel.ts` and `server/setup.ts` |

## Rules

- This repository is public. Use made-up people, places and amounts only. No client data, keys, account names or project ids. The example is in English, with mainland addresses and 555-01xx phones.
- NEVORA Field is the software. The business has its own name in Settings, and its papers show only that one.
- There are three roles: `owner`, `manager` (Encargado / Manager) and `crew`. `may` in `src/domain/actions.ts` lists what each one may do. `runs(me)` means an owner or a manager. Something about money, people, settings or cancelling asks for `owner`.
- A manager and the crew never receive prices, private notes, estimates, invoices, payments, private comments or private files. That includes history lines, search, file names, counts and error messages. `viewFor` writes their copy field by field. Test any new field in `server/api.check.ts`, for both.
- "Today" and every stored day are the company's, from `nowFor` and its `zone`. Never use the zone of the server or the phone. `ZONES` in `src/domain/types.ts` is the list, and `view.zone` is for showing hours.
- Tax is one optional percent with the name that the company wrote (`taxName`). Never decide whether something is taxed.
- Work and money are separate. A job can be billed and unfinished, or finished and not billed. `toBill` keeps a finished job in view until its whole approved price is billed, or an owner says that nothing is left (`settled`). Only owners receive or send `settled`.
- Nobody changes their own email or role (`ownAccess`).
- A job can wait for an approved estimate (`quote`). `started` is the day it was approved or the owner began anyway. While it waits, its date is only what the customer wants (never late), and no task can be finished.
- A job has one due date, `due`, and `first` is the first one that was promised. Only `setDue` moves it, plus the approval. It needs a reason when it goes away or later than where the day began. Undo removes the line that it wrote, also when an approval is taken back (`approvalMove`). A job on hold keeps its date and can be late.
- Ask `lateBy` before calling a job late. For 3 days after the date, a visit without its report leaves it as not known (`unknownBy`), and then no screen says late or uses red.
- A hold has a reason (`holdWhy`), a note (`hold`) and a day to check (`holdCheck`). It stays out of Needs you until that day. `holdWhy` says whether the job is on hold, never the note. A job that waits for its estimate has none.
- A task without `job` is a to-do. `seesTask` decides who receives it: who made it, who has it and the owners, except one that an active owner keeps. Today shows to its maker the ones that somebody else has (`given`).
- With a new date, to-do or visit, a form sends every value that it showed or sent (`from`, `useSeen`). When something else is saved now, somebody else changed it: the answer is `changed` and nothing is saved. What it sent counts too, because an answer can get lost.
- A form about a customer, a person, the settings or a job sends only the fields that somebody changed in it, with their `from` (`useChanges`), and the action puts them over what is saved now. The crew travels as who to add and who to take off (`crewChange`). Without `from` it is a page from before this, and every field counts.
- Words typed in Settings and not saved wait there (`useSettings`), as a comment does. They never cover what somebody else saved since.
- One rule says who goes to the visits to come when the crew of a job changes: `visitsAfter` in `src/domain/actions.ts`. All of the crew was going: the new crew goes. Otherwise only whoever left comes off, and somebody replaces them when nobody else is left. The forms show its answer before they save.
- Whoever goes to a visit joins the crew. Whoever is taken off a visit, and is still on the job, learns of it from `was`, with `off`.
- `planVisit` with `people: null` keeps who goes. A form sends it while nobody touched the names, so it does not undo a change of the crew. A report may name anybody of the company, because somebody who went can be off the crew by then.
- `was` in a visit holds what each person knew before a change, until that person opens it (`seeVisit`). Nobody in the crew learns who has not looked.
- A comment of the crew is `unseen` until that comment has been on the screen of an owner or a manager for a second, or has filled most of it when it is taller (`src/ui/read.ts`). `seeComments` names the ones that were seen in `notes`. Without them it is a page from before this, and all of the job count. Today shows the last one of each job, and `#job-ID-note-ID` goes to it.
- A phone number of the United States is saved by `phoneOf` (`src/phone.ts`), so all of them read the same.
- In a company with one active person (`alone`), nothing asks who goes, and it is always that person (`orAlone`).
- The number of a job is optional. One customer cannot have it twice.
- Today has two lists: Due dates (what has a day) and Needs you (what somebody must decide). A job is in one of them only. A to-do that this person has or gave shows its day in that list and not in Due dates. A new line there is a code with its place in the order, its words in `src/words.ts` and its tests: on a weekend, in two time zones, without a date, with one person and with no jobs.
- The page of a job has Details, Customer, Price and payments and Files, each a heading and one card. A row of Details has its name, its value and, at the right, the picture of what changes it. The whole row is the button. `notesOf` in `src/words.ts` says each fact in one row only.
- Lines in Due dates go: late, not known, then by date. On the same day a problem goes first, and its icon says which. An amount is typed in `Amount` (`src/ui/kit.tsx`), never in a number field. `readAmount` refuses a space or a sign in the middle, because "10 20" can be two amounts. A visit counts for a clash and for Schedule only while its job is open. `clashes` looks at seven days for Today and the next step. Schedule and the visits of a job ask `clashesAhead` once for the whole list.
- Before the first job, Today shows only Get started (`startRows`). Never say that all is well while a job has no date.
- An estimate or an invoice gets its number when the owner finishes it (E2026-001 and 2026-001). The code calls that `sent`, but the owner shares the paper, not the program, so no button or message says that the program sent it.
- A finished paper keeps its own copy of all that it says (`paper`, made by `freeze`). It never changes, whatever happens to the settings, the customer or the job, and a trigger in the database refuses it too. The print, the owner's screen and the customer's page all draw `paperOf`, in the language of the customer.
- To finish one is a single action with the whole draft. `total` is what the screen says, `from` is the saved draft that the form opened, and an invoice also sends `seen` (`moneyOf`). When something else is there now, the answer is `total` and nothing is saved.
- Saving, finishing and deleting a draft also send `was`: every whole draft that the form showed or sent. Two drafts can have one total. With another one there now, the answer is `changed`, and `Theirs` (`src/sheets/draft.tsx`) names what is different and lets the owner choose. When somebody else finished it, the form stays with what is written in it and offers the paper.
- One job never has two estimates waiting. A new one takes the place of the one that waits. After an approval the owner says whether a new one replaces it or is extra work (`replaces`). Ask `estimateState` and `finishedOf` where an estimate stands, never the order of the list.
- A link (`links`) opens one paper. Its key travels after # and in a header, never in an address, a reply or a log. A wrong key and a stopped one get the same answer. Only a tap on the page makes it Opened, and sharing makes it Shared: never say Sent, Delivered or Signed. A link never works again once an owner stops it.
- An answer by link goes through `answerByLink`, which uses the same rule as the owner's. It has no person: `by` is null and the lines say it with `byWhom`. An email about it never has the amount, the name or the words.
- A deposit is an invoice of the kind `deposit`: no tax, and it is not work. The next invoice for the work subtracts it (`credits`). Every screen takes the money of a job from `moneyOf`, and never adds it up again.
- `closeOrder` is the way out for a customer who stops after paying a part. It keeps the payments. An invoice that got money becomes closed: `void` with a day in `closed`, so the version from before it also asks for nothing. One without money is voided. That is final, but the job can open again, and its next invoice subtracts what the company kept. The sheet and the action both take what closes and what is voided from `closingOf`, and `seen` has everything that the sheet said. Something else there now is `changed`, and the sheet asks again.
- A refund (`refunds`) is money that went back. It is only for an invoice that asks for nothing more, never more than it received, and it never raises what somebody owes. In `moneyOf`, `paid` is all that came in and `returned` what went back. What a year collected subtracts the refunds of that year. Money that a later invoice subtracts goes back only when they owe nothing on that one, and then the payments of that one stay until the refund is taken back.
- A payment that a later invoice subtracts is removed only after that invoice is voided. When that one has payments it stays, and what is missing (`gapsOf`) goes back to what is left to bill. The owner records the new payment on the closed invoice, never on another one.
- History in Money shows what the company kept of each invoice that asks for nothing more, and its total under it when that is another amount. A voided or covered one shows $0.00. The amount and the words come from `endOf` in `src/states.ts`.
- Download in Settings gives an owner everything with `load`, also what a screen no longer loads. All balances in it add up to Unpaid in Money, and the payments and refunds of a year to what it collected. Words always go through `cell` in `src/export.ts`, so no spreadsheet runs one as a formula or turns 0042 into 42. The lists of papers and of payments take the customer and the job from the paper, and their last column, Customer now, has today's name. Private notes and drafts stay out. A new amount in Money needs its place there and in `src/export.test.ts`.
- The id of a payment is saved once. The same id with something else is `changed`, and one that somebody removed does not come back.
- A first report has `from: null`. It arrives once and never writes over another one, a correction or a task that somebody opened again. `coming` are its photos that have not arrived, and only whoever wrote the report may send those after the job closes.
- A visit may have a length (`minutes`). Two visits that overlap only warn, also past midnight against the next day. Nothing refuses them.
- The crew gets a customer without the email and the language. A manager gets both.
- Nobody types a percent. Progress is the number of finished tasks.
- `moveOrder` moves a card. `begun` says that the work started. A visit from before the approval never sets it. `phaseOf` only reads it.
- A change to a job writes its own line in `notes`, as a code and values, never a sentence. Lines about money are private.
- Every table and query names its company. The checks fail when one does not. The tables for sign-in are shared.
- A request has only the current jobs: open, closed in the last 90 days (`RECENT`), or, for an owner, with something left about money. `load` reads everything and is for copies and downloads, never for a request.
- An action also loads every job that one of its ids names. A rule that looks at more than one job does not see the older ones, so it takes what it needs from `rest` (`Rest` in `src/domain/types.ts`), as `nextNumber` does. Test it in `server/older.check.ts` with an older job. `server/same.check.ts` compares both copies of random companies after random actions: add a new action or list there. The SQL of `LEFT` in `server/data.ts` says the same as `src/domain/money.ts`: change both together.
- A manager and the crew never learn that an old job is here because it is not paid: `viewFor` takes it out (`left`).
- The search brings 50 older jobs at a time. What it says to a screen reader (`foundLine`) includes the ones that are not in the list yet, and never the button. `asksToFind` in `src/ui/keys.ts` leaves Ctrl K to a field on a Mac.
- `x-jobs` says which older jobs a page has open. The one in the address goes by itself, and `need` brings another one. A request without it is from a page before this and gets everything, for this release only.
- A list of jobs uses `current` and `useOlder`, and a count says whether the older ones are in it.
- Every change is a named action, checked in `server/input.ts`. New things bring their id, so a retry saves once.
- The limits of every field are `MAX` in `src/domain/actions.ts`. The forms and `server/input.ts` use the same ones.
- What an owner adds as a file starts private when its name speaks of money, or when nobody can tell what it is (`startsPrivate` in `src/domain/files.ts`). The server decides it, and the owner changes it in the file's row.
- A new field needs a column in a new numbered file in `db/`, and its name in `server/data.ts`. Never edit a file that was already applied. The version that is live keeps answering while a new file runs, so the file must let it go on reading and saving (see the function in `db/008_due_dates.sql`, and its test in `server/setup.check.ts`). `applyFiles` runs them for tests and for real databases.
- A change ends when the screen has it. Its answer shows only when it was asked after everything that is already there, and if not, the change waits for a reading (`inOrder`).
- 401 says `signed-out` when there is no session. It says `left` when that person is not in the company any more, or when somebody ended their sessions: the browser still has the cookie (`hadSession`). A session that ends keeps the page only while it has something typed (`keep`), and the sign-in opens over it. After signing out in any tab, after `left`, and when somebody else comes, nothing of the company stays on the screen or in the browser's storage. A new thing kept in the browser goes away in `leave` in `src/store.tsx` too.
- `typed.ts` reads the forms themselves. A sheet that uses `Sheet`, and a form of a page, get it without doing anything. A field needs its label. A form that stays on the page after it is saved calls `asSaved`.
- Each tab has its own company (`sessionStorage`). The phone remembers the last one that somebody chose, for a new tab.
- A photo is in the storage (`key`), in the database (`data`), or in both. Read `data` first. Its place is written in `strays` before it is sent, and leaves that table together with the row that names it. What stays there a day is removed. Never remove a picture any other way, and never talk to the storage while a company is locked.
- Photos and files share one limit (`roomOf`). It adds up all companies, because they share one storage. Only owners receive `room`.
- A new table goes in the daily copy without doing anything. One that must stay out is named `auth_...`, or goes in `OUT` in `server/copy.ts`. Two tables cannot point to each other. The copy never has a picture, a session or a sign-in link.
- `signOutPhones` ends every session and every waiting link of one email, in all of its companies, because it signs in once for all. So does `savePerson` when that email stops working here and works in no other company, or when it comes back (`server/sessions.ts`). The cookie cache of the library stays off, or an ended session would go on for minutes.
- Answers and logs never carry a database error's details, or say who may sign in.
- Run all four test and build commands after a change. GitHub runs them too.

## Design

- The code says `order` and `place`. The screens say Job / Trabajo and Customer / Cliente.
- Build with what is here: `src/components/ui` (shadcn on Radix), `src/ui/kit.tsx` for forms, `src/ui/bits.tsx` for screens. `src/ui/form.tsx` has the parts that know nothing of the store, and `src/customer/` uses only those. For something new, find a real component on 21st.dev, keep its behavior, use our tokens and write its address in the file.
- Icons come from Phosphor. Filled marks the active place. No second icon set.
- The page is a gray canvas with one white surface. Green is for the main button and what is chosen. Red is only for late or lost. Take colors, sizes and corners from `src/styles.css`.
- The logo is the Flag of NEVORA Field. The whole signature (`src/assets/nevora-field.svg`, with the NEVORA wordmark) is on the sign-in page. `Logo` in `src/ui/Mark.tsx` and `public/icon-*.png` are the app's icon. Never redraw, recolor or stretch them. A customer's page and papers show neither.
- A status is `PhaseMark` and its words, and fills as the job moves. No pills, gradients or tinted notice boxes. A notice is a plain sentence.
- One main button per screen: the next thing to do.
- Every state, date and problem gets its words from `useLabels` in `src/labels.ts`. A field says what is missing in our words, under it (`missing` and `wrong` in `src/ui/kit.tsx`).
- Only the checkbox finishes a task. The words open the job.
- What can be taken back shows a message with Undo (`useAct` and `useSay` in `src/ui/bits.tsx`). Its first action says with `from` what it takes back, so it does nothing when somebody else changed that later. What cannot asks first (`Ask`). The message goes away with the page. Nobody closes a job, or sends it to be checked, with open tasks or visits without being asked once (`useMove`).
- A sheet with something written asks before it closes. A change made without typing tells `Shell` with `written`. A question over a sheet goes in `Over`, so the words stay. The X, Escape and the phone's Back all go through `Shell` in `src/ui/kit.tsx`. Anything else that covers the page uses `OnBack` (`src/ui/back.ts`), so Back closes it and stays on the page.
- A dialog gives the focus back to what opened it (`src/components/ui/dialog.tsx`), and a menu too. Neither one moves the page. Do not write it again in a screen.
- Text at 200% on a 390 px phone has to fit. `max-[19rem]` is that case. Let fields and phone numbers wrap to a new line instead of giving them fixed columns. Try it with Chrome's `--blink-settings=defaultFontSize=32`: a change to the size of `html` does not reach `max-[19rem]`. An email goes in `Mail` (`src/ui/bits.tsx`).
- Never change the `min` or `max` of a date field while somebody types in it: Chrome starts the date over. Say the limit with `wrong` (`useDueLimit`).
- Dragging is for a mouse. Everything it does is also in the card's menu and on the keyboard.
- `vercel.json` blocks inline scripts and `<style>`. Put styles in `src/styles.css`, also the ones for printing. A library that adds its own `<style>` needs its styles imported, and a line in `noStyles` in `vite.config.ts`, so the console stays quiet.
- Write copy in Spanish and English together with `tx(es, en)`. English is the default. Short, active and specific. An empty list says what to do next.
- A link that covers a row is named by the job and its customer only. Status, dates and people sit beside the link.
- The board loads on wide screens only, through `late` in `src/ui/Late.tsx`. Its `Late` shows a message if it cannot load.

## Movement and waiting

Everything that arrives, waits, changes or leaves uses one of these. Do not write another time, easing, spinner or keyframe in a screen.

| State | Piece |
| --- | --- |
| The times and easings | The tokens in `src/styles.css`: `duration-quick`, `duration-move`, `duration-leave`, `ease-arrive`, `ease-leave`. A plain `transition-colors` already uses the quick one. |
| A button works, or it worked | `Button`. Return the promise from `onClick`, and `true` in it shows a check for a moment. A form uses `busy` and `done`. It never changes its size. |
| A box or a choice without a button is being saved | `useSoon` in `src/ui/bits.tsx`. It shows the new choice at once and goes back if the save fails. A job that changes status uses `along` and `useGoing` in `src/screens/Jobs.tsx`. |
| Something worked | `Done`, with `big` for a finished paper, a payment, an answer or a sent report. A message has the small one already. When a sheet closes with a payment or an approval, the third part of `say` gives its message the big one and a second line. The words say it too. |
| Something is on its way | `WaitRows`, `WaitPaper`, `WaitJob`, `WaitBoard` or `WaitPage` in `src/ui/Waiting.tsx`, with `says` for a screen reader. They stay hidden for the first moment. When a page changes its shape, change its outline. |
| The first opening | `vite.config.ts` writes the outlines into the HTML. `public/inside.js` shows the app's only on a phone that somebody of a company used, and `WaitDoor`, the sign-in card, to everybody else. `since()` lets the program go on with the same outline. |
| The customer answers | The bar at the bottom of `src/customer/CustomerPage.tsx`. The form and the confirmation open in it, over the paper, which does not move. |
| A line, a notice or a part opens, closes or changes its height | `<Grow>{wrong && <p>…</p>}</Grow>` in `src/ui/flow.tsx`. It stays in its place, and only what is inside comes and goes. `show` brings it into view. |
| Rows arrive, leave or change places | `Rows`, or `Flow` without the card. Each child needs its key. In a table, `Places` around the rows and `Grow` around the table: a row that leaves fades, and the others take its room. |
| A row changed in its place | `useSettle(value)` as its `ref`. |
| A button says other words in its place | Give it the room of the longest ones from the start, like `ShareButton`. The buttons beside it keep their order while the sheet is open. |
| A page arrives | Nothing to do: `App` has `data-page`. For what a tab or a filter shows, `className="arrive"` with a `key`. |
| Going back | `src/ui/place.tsx` returns to the same height and the same row. A tab or a filter that has to be there too uses `useKept`. A link to the page above is a `BackLink`. |
| A sheet, or one sheet after another | `Sheet` and `Frame`. Close it at once, without waiting: its picture leaves by itself. |
| A message | `useSay` and `useAct`. In a sheet it has its own room over the buttons. Something else fixed at the bottom of the screen tells `useFloor`. |

- Only opacity and place move. A height moves through `Grow` and `Flow` only. Nothing makes the next tap wait.
- With less motion the state still shows, at once.
- `src/ui/flow.tsx` and `src/ui/Waiting.tsx` know nothing of the store. The customer's page uses them, and it stays small.
