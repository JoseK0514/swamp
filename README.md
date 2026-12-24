# Swamp

Software for a small maintenance or construction business. The owner tracks jobs, estimates, visits, tasks, invoices and payments. An employee sees only their own jobs and never any money. The screens are in Spanish and English.

Swamp is the name of the software. The business writes its own name in Settings.

## Run it

It needs Node 22.18 or later.

| Command | What it does |
| --- | --- |
| `npm run demo` | Both sides with made-up data and no server |
| `npm run dev` | The real software. Without `DATABASE_URL` it starts a temporary database with made-up data. The sign-in link appears in the terminal. |
| `npm test` | The rules in `src/domain` |
| `npm run test:db` | The server and the database commands, with a temporary Postgres 15 or later |
| `npm run build` and `npm run build:demo` | The site, and one HTML file with the example |

GitHub runs the type check and the last three rows on every push and pull request (`.github/workflows/check.yml`). It uses no keys.

## How a job moves

- A job can start at once, or wait for an approved estimate. While it waits, its days do not count and nobody can finish tasks. A visit to look at it is fine.
- The owner writes an estimate and records that it was sent. It gets a number such as E2026-001 and never changes. A new price is a new estimate, and one job never has two waiting for an answer.
- The owner records the client's answer. An approval starts the clock. The owner can also start without one.
- Invoices have their own numbers, such as 2026-001. The job shows how much of the approved amount is left to bill.
- Estimates and invoices print from the browser, or save as PDF.

## Prepare a database

Put `DATABASE_URL` in `.env.local`, or before the command.

| Command | What it does |
| --- | --- |
| `npm run db:apply` | Runs the files of `db/` that the database does not have yet, and writes down which ones. All of them or none. |
| `npm run db:apply -- --from 003` | Once, for a database whose first files were run by hand. The files before 003 are written down without running them. |
| `npm run db:owner -- "Name" name@example.com` | Adds the first owner. The owner adds everybody else in Settings. |

Run `db:apply` before the new version goes live. Nothing runs it for you.

## Put it online

It runs on Vercel with a Neon database. Vercel builds the site and the three addresses in `api/`.

| Name | Use |
| --- | --- |
| `DATABASE_URL` | The pooled address that Neon gives, with `sslmode=verify-full` |
| `AUTH_SECRET` | 32 random bytes: `openssl rand -hex 32` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Send the sign-in links |
| `SITE_URL` | Only when Vercel's own answer is not the address people open. Set it for production only. |

- If one is missing on Vercel, no address in `api/` answers, and the log names it.
- Give test branches their own database and `AUTH_SECRET`. Open them at the branch address. The address of a single deployment refuses changes.
- `vercel.json` lets the page load only its own files. An inline script or `<style>` works in `npm run dev` and not online.

## Not here yet

- It does not email estimates or invoices. The owner prints or saves them, sends them and records it.
- It does not import from Excel.
