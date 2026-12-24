-- The board, who does each task, and the conversation and history of each job.

-- "begun": the day the work began. "hold": why it is stopped, or empty.
alter table orders add column begun date, add column hold text not null default '', add column urgent boolean not null default false;
-- Until now the first finished task or visit said it.
update orders o set begun = (
  select min(day) from (
    select done as day from tasks t where t.company = o.company and t.job = o.id and done is not null
    union all
    select day from visits v where v.company = o.company and v.job = o.id and report is not null and day >= coalesce(o.started, day)
  ) as work
) where not o.quote or o.started is not null;

alter table tasks add column who text, add column due date, add foreign key (company, who) references people;

-- A comment has words. An event has "data": a code and its values.
create table notes (
  id text not null,
  company text not null references companies,
  job text not null,
  by text,
  at timestamptz not null,
  kind text not null check (kind in ('comment', 'event')),
  text text not null,
  data jsonb,
  private boolean not null,
  seq bigint generated always as identity,
  primary key (company, id),
  foreign key (company, job) references orders on delete cascade,
  foreign key (company, by) references people,
  check ((kind = 'event') = (data is not null))
);
create index on notes (company, job);
