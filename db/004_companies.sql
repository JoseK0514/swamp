-- Several companies in one database. Every row says whose it is, and every reference includes the company,
-- so one company can never point at the row of another, even with the same id.
-- The sign-in tables have no company: one email signs in once and may work in several.

create table companies (
  id text primary key,
  name text not null,
  created timestamptz not null default now()
);
-- Rows from before belong to one company called 'main'.
insert into companies (id, name)
  select 'main', coalesce((select company from settings), 'Main')
  where exists (select from settings) or exists (select from people) or exists (select from places);

-- "company" now says whose row it is.
alter table settings rename column company to name;
-- "zone": the company's day begins and ends there. src/domain/types.ts has the list.
alter table settings
  add column zone text not null default 'America/New_York', add column state text not null default '',
  add column tax_name text not null default 'Sales tax';
alter table places add column state text not null default '', add column zip text not null default '';

alter table orders drop constraint orders_place_fkey;
alter table tasks drop constraint tasks_job_fkey, drop constraint tasks_done_by_fkey;
alter table visits drop constraint visits_job_fkey, drop constraint visits_by_fkey;
alter table photos drop constraint photos_visit_fkey;
alter table estimates drop constraint estimates_job_fkey, drop constraint estimates_number_key;
alter table invoices drop constraint invoices_job_fkey, drop constraint invoices_number_key;
alter table payments drop constraint payments_invoice_fkey;
alter table people drop constraint people_email_key;
drop index orders_lower_idx, tasks_job_idx, visits_job_idx, photos_visit_idx, estimates_job_idx, estimates_job_idx1, invoices_job_idx, payments_invoice_idx;

do $$
declare t text;
begin
  foreach t in array array['settings', 'people', 'places', 'orders', 'tasks', 'visits', 'photos', 'estimates', 'invoices', 'payments'] loop
    execute format('alter table %I add column company text not null default ''main'' references companies', t);
    execute format('alter table %I alter column company drop default, drop constraint %I, add primary key (company, id)', t, t || '_pkey');
  end loop;
end $$;

alter table people add unique (company, email);
alter table orders add foreign key (company, place) references places;
alter table tasks add foreign key (company, job) references orders on delete cascade, add foreign key (company, done_by) references people;
alter table visits add foreign key (company, job) references orders on delete cascade, add foreign key (company, by) references people;
alter table photos add foreign key (company, visit) references visits on delete cascade;
alter table estimates add foreign key (company, job) references orders, add unique (company, number);
alter table invoices add foreign key (company, job) references orders, add unique (company, number);
alter table payments add foreign key (company, invoice) references invoices;

create index on people (email);
create unique index on orders (company, lower(trim(number)));
create index on tasks (company, job);
create index on visits (company, job);
create index on photos (company, visit);
create index on estimates (company, job);
create index on invoices (company, job);
create index on payments (company, invoice);
-- One question at a time: a job never has two estimates waiting for an answer.
create unique index on estimates (company, job) where sent is not null and answer is null;

-- A tax rate can have three decimals, such as 8.875.
alter table settings alter column tax_rate type numeric(6, 3);
alter table estimates alter column tax_rate type numeric(6, 3);
alter table invoices alter column tax_rate type numeric(6, 3);
