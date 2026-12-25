# NEVORA Field

Software for small service companies in the United States, the mainland first. The owner tracks jobs on a board, with their due dates, tasks, visits, files, comments, estimates, invoices and payments. A manager runs every job without seeing money. An employee sees only their own jobs, without prices. It works in English and Spanish, and one database serves several companies.

NEVORA Field is the name of the software. Each business writes its own name in Settings.

## Run it

It needs Node 22.18 or later.

| Command | What it does |
| --- | --- |
| `npm run demo` | Both sides with two made-up companies and no server |
| `npm run dev` | The real software. Without `DATABASE_URL` it starts a temporary database with made-up data. The sign-in link appears in the terminal. |
| `npm run preview` | The same as `npm run dev` with the finished site of `npm run build` and the headers of `vercel.json`, so what they block shows here |
| `npm test` | The rules in `src/domain`, the language and how a file is sent |
| `npm run test:db` | The server and the database commands, with a temporary Postgres 15 or later |
| `npm run build` and `npm run build:demo` | The site, and one HTML file with the example |

The site has two pages. `index.html` is the software. `p/index.html` is what a customer opens with a link, `/p/#` and a key, without signing in.

GitHub runs the type check and the last three rows on every push and pull request (`.github/workflows/check.yml`). It uses no keys.

## Who sees what

| | Owner | Manager | Crew |
| --- | --- | --- | --- |
| Jobs and schedule | All | All | Only their own |
| Create jobs, assign, plan visits, move dates, mark as done | Yes | Yes | No |
| Put on hold, resume, write reports, send to be checked | Yes | Yes | On their own jobs |
| Prices, estimates, invoices, private notes and files | Yes | No | No |
| Start without an approval, cancel a job, people, settings | Yes | No | No |
| Sign out on all phones | Theirs, and those of anybody in the company | Theirs | Theirs |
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
- The owner writes an estimate and finishes it. It gets a number such as E2026-001 and never changes. The owner shares its link, or prints it. A new price is a new estimate. It takes the place of the one that waits, and that link says so.
- With the link, the customer approves, asks for a change or says no, without an account. Nobody checks who they are. The owner gets an email that says only that there is an answer, and can record one by hand too. The due date is confirmed with the approval. The owner can also start without one.
- After an approval, another estimate either replaces the approved price or adds extra work. The owner chooses.
- An estimate can ask for a deposit. It is an invoice of its own, and the next invoice for the work subtracts it.
- Invoices have their own numbers, such as 2026-001. The job shows how much is left to pay. A finished job stays in To bill until all of it is billed, or the owner says that nothing is left.
- When a customer stops after paying a part, Cancel job (or Close with what was paid, on the invoice) keeps the payments and asks for nothing more. The owner can record money that went back, and the customer's link says both. When a payment that a later invoice already subtracted goes away, as with a check that bounced, the job says how much is missing.
- In Settings, an owner downloads one zip with lists for Excel: customers, jobs, estimates, invoices, tax, and payments and refunds. It is of this year, last year or everything. Pictures and files are not in it. Estimates, invoices, tax and payments keep the customer and the job as they were on the paper, and the last column has the customer's name of today.
- History in Money has the paid, closed and voided invoices, each with what the company kept of it.
- Estimates and invoices print from the browser, or save as PDF, in the language of the customer. A finished one keeps the name, address and words of its day.

## Prepare a database

Put `DATABASE_URL` in `.env.local`, or before the command.

| Command | What it does |
| --- | --- |
| `npm run db:apply` | Runs the files of `db/` that the database does not have yet, and writes down which ones. All of them or none. |
| `npm run db:apply -- --from 003` | Once, for a database whose first files were run by hand. The files before 003 are written down without running them. |
| `npm run db:restore -- copy.jsonl.gz` | Puts a daily copy in an empty database, and checks every row. With `--look` after the name, it only says what is in the file. |
| `npm run db:owner -- "Name" name@example.com "Company"` | Adds an owner to that company, and makes the company if it is new. Nobody can make one from the site. The owner adds everybody else in Settings. |

Run `db:apply` before the new version goes live. Nothing runs it for you.

`008_due_dates.sql` may run while the version before it is still answering. The column `days` stays, unused, and a small function in the database turns what that version saves into the new columns. Make a backup, run the file and put the new version live. Every job keeps the end date that it showed. A job that waits for its approval had only a number of days, which goes to its private note, such as "Agreed: 20 days after approval". The holds from before show as "other" and ask to be checked the same day. A page that was open since before may answer that a change was not saved, until somebody loads it again.

`009_papers.sql` only adds. First run the file, then put the new version live. Each paper that was finished before gets its own copy with today's names, once, and the total that it had. Those have no last day and no link until an owner makes one. The version before it goes on reading and saving meanwhile. A page that was open since before cannot finish a paper until somebody loads it again.

`010_unread_comments.sql` adds one column. First run the file, then put the new version live. What the crew wrote before counts as read.

`011_photos_outside.sql` only adds, and moves no picture. First run the file, then put the new version live. The version before it, and a page that was open, go on sending photos. If you go back to that version, the photos saved with the new one do not open until the new one is live again. They are not lost.

`012_close_with_what_was_paid.sql` only adds. First run the file, then put the new version live. The version before it goes on saving, and sees a closed invoice as a voided one.

## Put it online

It runs on Vercel with a Neon database and a private Vercel Blob store. Vercel builds the site and the addresses in `api/`.

| Name | Use |
| --- | --- |
| `DATABASE_URL` | The pooled address that Neon gives, with `sslmode=verify-full` |
| `AUTH_SECRET` | 32 random bytes: `openssl rand -hex 32` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Send the sign-in links |
| `SITE_URL` | Only when Vercel's own answer is not the address people open. Set it for production only. |
| `BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN` | The Blob store. Vercel adds one of them when the store is connected to the project. Without either, there are no files and no daily copy, and photos stay in the database. |
| `CRON_SECRET` | Lets Vercel ask for the daily copy: `openssl rand -hex 32`. Set it for production only. Without it there is no daily copy. |
| `COPY_EMAIL` | Optional. Who gets an email when the daily copy fails, and one a month to say that it works. |

- If one of the first four is missing on Vercel, no address in `api/` answers, and the log names it.
- Give test branches their own database and `AUTH_SECRET`. Open them at the branch address. The address of a single deployment refuses changes.
- `vercel.json` lets the page load only its own files. An inline script or `<style>` works in `npm run dev` and not online.

## Space for photos and files

Photos and files go to the Blob store. The free plan of Vercel gives [1 GB](https://vercel.com/docs/vercel-blob/usage-and-pricing) in all. Whoever goes over it, or over its other limits, loses the store for 30 days. So the software stops before that: 600 MB for each company, and 900 MB for all of them together. The numbers are in `src/domain/files.ts`.

- Settings says how much is used. From 80% on it says what to do, and from 95% on Today does too.
- After 1,800 uploads of photos and files in 30 days, new photos go to the database for a while, up to 300 MB for each company. The plan allows 2,000.
- Photos from before stay in the database. The daily copy also puts them in the store, 200 a day.

## The daily copy

Every day between 09:20 and 10:19 UTC, Vercel opens `/api/copy`. It writes the data of all companies to the Blob store, in `copies/`, and reads it back. The copies of the last 14 days stay, and the first one of each month for 6 months. Nobody can open them from the site.

To check it:

- In Vercel, open the Blob store and look for today's file in `copies/`.
- Or open the Cron Jobs of the project and then View Logs. 200 is good. 500 says in the log what failed.
- To make one now: `curl -H "Authorization: Bearer $CRON_SECRET" https://your-site.example.com/api/copy`. `"ok":true` means that it was read back.
- Vercel does not try again until the next day. With `COPY_EMAIL`, a failure sends an email. A day when Vercel did not call sends nothing, so look when the email of the month does not come.

To restore:

1. Download the file from `copies/`.
2. Make a new, empty database.
3. `DATABASE_URL=... npm run db:restore -- 2026-01-31.jsonl.gz`. It refuses a database with anything in it.
4. Put that `DATABASE_URL` in Vercel and deploy again. Keep the same Blob store. Everybody signs in again.

What it does not cover:

- What somebody saved after the last copy.
- The pictures and files themselves. The copy says where they are in the store, and there is no second one. A deleted file is gone, and a deleted photo is gone after a day.
- The loss of the Blob store or of the Vercel account, because the copies are there too. Download one from time to time.
- Only one company. Restore the whole copy in another database and look there.

## Not here yet

- It does not email estimates or invoices to customers. The owner shares the link from the phone, or prints the paper.
- It takes no payments. The owner records them.
- It does not work without internet.
- It has no import from Excel, no public sign-up and no billing for the companies that use it.
