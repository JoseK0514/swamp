-- An invoice that got part of its money can close, and money given back has its own row.
-- Only adds. The version before this file keeps reading and saving: it sees a closed invoice as a voided one, so it asks for nothing more.
set local lock_timeout = '10s';
lock table invoices in access exclusive mode;

-- The day an owner stopped asking for the rest and kept what was paid. A closed invoice is void too.
alter table invoices add column closed date, add check (closed is null or void);

drop trigger papers_stay on invoices;
create trigger papers_stay before update or delete on invoices for each row execute function papers_stay('{void,closed}');
create function closed_stays() returns trigger language plpgsql as $$
begin
  if old.void and new.closed is distinct from old.closed then raise exception 'a closed invoice stays as it is'; end if;
  return new;
end $$;
create trigger closed_stays before update on invoices for each row execute function closed_stays();

-- Money given back to a customer, of what an invoice received. The payment stays as it was.
create table refunds (
  id text not null,
  company text not null references companies,
  invoice text not null,
  day date not null,
  amount numeric(12, 2) not null check (amount > 0),
  how text not null default '',
  seq bigint generated always as identity,
  primary key (company, id),
  foreign key (company, invoice) references invoices
);
create index on refunds (company, invoice);
