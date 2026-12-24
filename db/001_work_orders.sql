-- One table for each list in src/domain/types.ts. The ids come from the phone, so a retry never saves twice.
-- "seq" keeps the order in which things arrived.

create table settings (
  id text primary key check (id = 'main'),
  company text not null,
  tax_rate numeric(5, 2) check (tax_rate between 0 and 100),
  pay_days int not null check (pay_days between 0 and 365),
  seq bigint generated always as identity
);

create table people (
  id text primary key,
  name text not null,
  email text unique check (email = lower(email)),
  role text not null check (role in ('owner', 'crew')),
  active boolean not null,
  seq bigint generated always as identity
);

create table places (
  id text primary key,
  name text not null,
  town text not null,
  address text not null,
  contact text not null,
  phone text not null,
  active boolean not null,
  seq bigint generated always as identity
);

create table orders (
  id text primary key,
  number text not null,
  place text not null references places,
  title text not null,
  about text not null,
  issued date not null,
  days int check (days > 0),
  crew text[] not null,
  stage text not null check (stage in ('open', 'review', 'done', 'cancelled')),
  closed date,
  "limit" numeric(12, 2) check ("limit" >= 0),
  note text not null,
  seq bigint generated always as identity,
  check ((closed is not null) = (stage in ('done', 'cancelled')))
);
create unique index on orders (lower(trim(number)));

create table tasks (
  id text primary key,
  job text not null references orders on delete cascade,
  position int not null,
  what text not null,
  done date,
  done_by text references people,
  seq bigint generated always as identity
);
create index on tasks (job);

create table visits (
  id text primary key,
  job text not null references orders on delete cascade,
  day date not null,
  "time" text,
  people text[] not null,
  plan text not null,
  report text,
  by text references people,
  seq bigint generated always as identity
);
create index on visits (job);

create table photos (
  id text primary key,
  visit text not null references visits on delete cascade,
  size int not null,
  data bytea not null,
  seq bigint generated always as identity
);
create index on photos (visit);

-- An invoice that was sent keeps its number, even when it is voided.
create table invoices (
  id text primary key,
  job text not null references orders,
  number text unique,
  what text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  tax_rate numeric(5, 2) check (tax_rate between 0 and 100),
  sent date,
  due date,
  void boolean not null,
  seq bigint generated always as identity,
  check ((sent is null) = (number is null))
);
create index on invoices (job);

create table payments (
  id text primary key,
  invoice text not null references invoices,
  day date not null,
  amount numeric(12, 2) not null check (amount > 0),
  how text not null,
  seq bigint generated always as identity
);
create index on payments (invoice);
