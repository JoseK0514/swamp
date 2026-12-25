-- Finished papers keep their own copy, the customer opens them with a link, a deposit is subtracted, and a visit has a length.
-- Only adds. The version before this file keeps reading and saving while the new one starts.
set local lock_timeout = '10s';
lock table settings, places, orders, visits, estimates, invoices in access exclusive mode;

alter table settings add column phone text not null default '', add column legal text not null default '', add column how_to_pay text not null default '';
alter table places add column email text, add column lang text not null default 'en' check (lang in ('en', 'es'));
-- "coming": the photos of the report that its phone has not sent yet.
alter table visits add column minutes int check (minutes between 1 and 1440), add column coming text[] not null default '{}';

-- "until" is null in the papers from before: they never expire. "replaces": the approved estimates whose place it takes, null until the owner says.
-- "link_at": the moment of an answer that came by link. "unseen": no owner has opened it yet.
alter table estimates
  add column until date, add column deposit numeric(12, 2) check (deposit > 0), add column replaces text[],
  add column said text not null default '', add column link_at timestamptz, add column unseen boolean not null default false, add column paper jsonb;
alter table estimates drop constraint estimates_answer_check, add constraint estimates_answer_check check (answer in ('approved', 'changes', 'declined', 'withdrawn'));
alter table invoices add column kind text not null default 'work' check (kind in ('work', 'deposit')), add column paper jsonb,
  add check (kind = 'work' or coalesce(tax_rate, 0) = 0);

-- The paper as the version before this file prints it: today's names, and the tax with its own arithmetic, so the total is the one that the customer has.
create function paper_before(of_company text, of_job text, what text, amount numeric, rate numeric) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'lang', p.lang, 'company', coalesce(s.name, ''), 'contact', coalesce(s.contact, ''), 'phone', coalesce(s.phone, ''), 'legal', coalesce(s.legal, ''), 'howToPay', coalesce(s.how_to_pay, ''),
    'customer', p.name,
    'address', concat_ws(E'\n', nullif(p.address, ''), nullif(concat_ws(', ', nullif(p.town, ''), nullif(concat_ws(' ', nullif(p.state, ''), nullif(p.zip, '')), '')), '')),
    'job', jsonb_build_object('number', o.number, 'title', o.title),
    'lines', jsonb_build_array(jsonb_build_object('what', $3, 'qty', 1, 'unit', '', 'price', $4, 'taxed', coalesce($5, 0) > 0, 'amount', $4)),
    'subtotal', $4, 'tax', case when $5 > 0 then jsonb_build_object('name', coalesce(s.tax_name, 'Sales tax'), 'rate', $5, 'amount', t.tax) end, 'total', $4 + t.tax,
    'before', null, 'credits', '[]'::jsonb)
  from orders o join places p on p.company = o.company and p.id = o.place left join settings s on s.company = o.company,
    lateral (select ($4 * 100)::float8 * coalesce($5, 0)::float8 / 100 as x) as raw,
    lateral (select ((floor(x) + case when x - floor(x) >= 0.5 then 1 else 0 end)::numeric / 100)::numeric(12, 2) as tax) as t
  where o.company = $1 and o.id = $2
$$;
update estimates set paper = paper_before(company, job, what, amount, tax_rate), replaces = '{}' where sent is not null;
update invoices set paper = paper_before(company, job, what, amount, tax_rate) where sent is not null;
alter table estimates add check ((sent is null) = (paper is null));
alter table invoices add check ((sent is null) = (paper is null));

-- For the version before this file, which finishes and undoes without the new columns. The new one always brings its paper.
create function papers_before() returns trigger language plpgsql as $$
begin
  if new.sent is not null and new.paper is null then new.paper := paper_before(new.company, new.job, new.what, new.amount, new.tax_rate); end if;
  if tg_table_name = 'estimates' then
    if new.answer is null then new.said := ''; new.link_at := null; new.unseen := false; end if;
    if new.sent is not null and new.replaces is null then new.replaces := '{}'; end if;
  end if;
  return new;
end $$;
create trigger papers_before before insert or update on estimates for each row execute function papers_before();
create trigger papers_before before insert or update on invoices for each row execute function papers_before();

-- A finished paper never changes. The columns in the argument are the only ones that may.
create function papers_stay() returns trigger language plpgsql as $$
declare
  free text[] := tg_argv[0]::text[];
  was jsonb := to_jsonb(old);
  now jsonb;
begin
  if tg_op = 'DELETE' then
    if old.sent is not null then raise exception 'a finished paper stays'; end if;
    return old;
  end if;
  now := to_jsonb(new);
  if old.sent is null then return new; end if;
  if (now - free) is distinct from (was - free) then raise exception 'a finished paper does not change'; end if;
  if was ->> 'void' = 'true' and now ->> 'void' = 'false' then raise exception 'a voided invoice stays voided'; end if;
  if was ->> 'answer' <> now ->> 'answer' then raise exception 'an answer is taken back before another one'; end if;
  return new;
end $$;
create trigger papers_stay before update or delete on estimates for each row execute function papers_stay('{answer,answered,who,said,link_at,unseen}');
create trigger papers_stay before update or delete on invoices for each row execute function papers_stay('{void}');

-- The customer's link. "key" is what comes after # in the address. A stopped one stays, so it never works again.
create table links (
  id text not null,
  company text not null references companies,
  key text not null unique check (key ~ '^[0-9a-f]{32}$'),
  estimate text,
  invoice text,
  shared timestamptz,
  opened timestamptz,
  off boolean not null default false,
  seq bigint generated always as identity,
  primary key (company, id),
  foreign key (company, estimate) references estimates,
  foreign key (company, invoice) references invoices,
  check (num_nonnulls(estimate, invoice) = 1)
);
create unique index on links (company, estimate) where not off;
create unique index on links (company, invoice) where not off;

-- Counts the visits to the customer's page by a mark of the visitor, never the address itself. Shared by all companies.
create table tries (bucket text primary key, count int not null, until timestamptz not null);
