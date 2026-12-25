# Swamp

Software for small service companies in the United States, the mainland first. The owner tracks jobs on a board, with their due dates, tasks, visits, files, comments, estimates, invoices and payments. A manager runs every job without seeing money. An employee sees only their own jobs, without prices. It works in English and Spanish, and one database serves several companies.

Swamp is the name of the software. Each business writes its own name in Settings.

## Run it

It needs Node 22.18 or later.

| Command | What it does |
| --- | --- |
| `npm run demo` | Both sides with two made-up companies and no server |
| `npm run dev` | The real software. Without `DATABASE_URL` it starts a temporary database with made-up data. The sign-in link appears in the terminal. |
| `npm test` | The rules in `src/domain`, the language and how a file is sent |
| `npm run test:db` | The server and the database commands, with a temporary Postgres 15 or later |
| `npm run build` and `npm run build:demo` | The site, and one HTML file with the example |

GitHub runs the type check and the last three rows on every push and pull request (`.github/workflows/check.yml`). It uses no keys.

## Who sees what

| | Owner | Manager | Crew |
| --- | --- | --- | --- |
| Jobs and schedule | All | All | Only their own |
| Create jobs, assign, plan visits, move dates, mark as done | Yes | Yes | No |
| Put on hold, resume, write reports, send to be checked | Yes | Yes | On their own jobs |
| Prices, estimates, invoices, private notes and files | Yes | No | No |
| Start without an approval, cancel a job, people, settings | Yes | No | No |
| To-dos | All, except one that another owner keeps | The ones they made or have | The ones they have |

## What Today says

- Before the first job, it shows three steps to get started.
- Due dates has what is late or due in the next 7 days. Needs you has what somebody must decide, such as a job without a crew or two visits at the same time.
- It also has today's visits, the ones that changed, and the to-dos of each person. Whoever gives a to-do to somebody else sees when it is done. Due dates has only the to-dos that are in neither list.
- After a due date passes, a visit without its report leaves the job as not known for 3 days. Then it is late.

## How a job moves

- A job can start at once, or wait for an approved estimate. While it waits, its date is only what the customer wants, so it is never late, and nobody can finish tasks. A visit to look at it is fine.
- On the board, a job goes from To do to In progress, Ready to check and Done. Only an owner or a manager marks it as done, or says what is missing and sends it back. With open tasks or visits, the software asks first.
- A job may have a due date. To move it later or remove it, the software asks why, once a day. The job keeps the first date and the history has every change.
- A job on hold has a reason and a day to check it again. It comes back to Today on that day. Its due date does not move. Its planned visits stay, marked as on hold, unless somebody deletes them there.
- When the crew of a job changes, its planned visits follow, and the form says who will go before it is saved.
- The owner writes an estimate and finishes it. It gets a number such as E2026-001 and never changes. The owner prints it or saves the PDF, and sends it. A new price is a new estimate, and one job never has two waiting for an answer.
- The owner records the customer's answer. The due date is confirmed with the approval. The owner can also start without one.
- Invoices have their own numbers, such as 2026-001. The job shows how much of the approved amount is left to bill. A finished job stays in To bill until all of it is billed, or the owner says that nothing is left.
- Estimates and invoices print from the browser, or save as PDF.

## Prepare a database

Put `DATABASE_URL` in `.env.local`, or before the command.

| Command | What it does |
| --- | --- |
| `npm run db:apply` | Runs the files of `db/` that the database does not have yet, and writes down which ones. All of them or none. |
| `npm run db:apply -- --from 003` | Once, for a database whose first files were run by hand. The files before 003 are written down without running them. |
| `npm run db:owner -- "Name" name@example.com "Company"` | Adds an owner to that company, and makes the company if it is new. Nobody can make one from the site. The owner adds everybody else in Settings. |

Run `db:apply` before the new version goes live. Nothing runs it for you.

`008_due_dates.sql` may run while the version before it is still answering. The column `days` stays, unused, and a small function in the database turns what that version saves into the new columns. Make a backup, run the file and put the new version live. Every job keeps the end date that it showed. A job that waits for its approval had only a number of days, which goes to its private note, such as "Agreed: 20 days after approval". The holds from before show as "other" and ask to be checked the same day. A page that was open since before may answer that a change was not saved, until somebody loads it again.

## Put it online

It runs on Vercel with a Neon database and a private Vercel Blob store. Vercel builds the site and the addresses in `api/`.

| Name | Use |
| --- | --- |
| `DATABASE_URL` | The pooled address that Neon gives, with `sslmode=verify-full` |
| `AUTH_SECRET` | 32 random bytes: `openssl rand -hex 32` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Send the sign-in links |
| `SITE_URL` | Only when Vercel's own answer is not the address people open. Set it for production only. |
| `BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN` | The Blob store. Vercel adds one of them when the store is connected to the project. Without either, only the files are off. |

- If one of the first four is missing on Vercel, no address in `api/` answers, and the log names it.
- Give test branches their own database and `AUTH_SECRET`. Open them at the branch address. The address of a single deployment refuses changes.
- `vercel.json` lets the page load only its own files. An inline script or `<style>` works in `npm run dev` and not online.

## Not here yet

- It does not email estimates or invoices. The owner prints or saves them, sends them and records it.
- It has no import from Excel, no public sign-up and no billing for the companies that use it.
