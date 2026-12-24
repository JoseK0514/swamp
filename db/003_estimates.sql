-- Estimates, and jobs that wait for the client's approval before anybody starts.

-- "quote": this job needs an approved estimate first. "started": the day it was approved or the owner said to begin.
alter table orders add column quote boolean not null default false;
alter table orders add column started date;
alter table orders add check (started is null or quote);

-- What a printed estimate or invoice says about the business, besides its name.
alter table settings add column contact text not null default '';

-- A sent estimate keeps its number and never changes. A new price is a new estimate.
create table estimates (
  id text primary key,
  job text not null references orders,
  number text unique,
  what text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  tax_rate numeric(5, 2) check (tax_rate between 0 and 100),
  sent date,
  answer text check (answer in ('approved', 'declined', 'withdrawn')),
  answered date,
  who text not null,
  seq bigint generated always as identity,
  check ((sent is null) = (number is null)),
  check ((answer is null) = (answered is null)),
  check (answer is null or sent is not null)
);
create index on estimates (job);
-- One question at a time: a job never has two estimates waiting for an answer.
create unique index on estimates (job) where sent is not null and answer is null;
