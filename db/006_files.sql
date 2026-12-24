-- Files of a job or, without a job, of the business. The file itself is kept by server/storage.ts under company/id.

create table files (
  id text not null,
  company text not null references companies,
  job text,
  folder text not null check (folder in ('plans', 'permits', 'contracts', 'receipts', 'photos', 'other')),
  name text not null,
  type text not null,
  size int not null check (size > 0),
  by text,
  at timestamptz not null,
  private boolean not null,
  -- False while the file is still arriving.
  ready boolean not null,
  seq bigint generated always as identity,
  primary key (company, id),
  foreign key (company, job) references orders on delete cascade,
  foreign key (company, by) references people
);
create index on files (company, job);
