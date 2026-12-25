-- A job has the day it is due in place of a number of days. A hold has a reason and a day to look again.
-- A task may belong to no job, and a manager runs the work without seeing money.
-- The version before this file keeps working on these tables while the new one starts.

-- One short wait for all of it, in the order in which the site reads them. A request that is stuck stops this file, not the site.
set local lock_timeout = '10s';
lock table people, orders, tasks, visits in access exclusive mode;

-- "due": the day the customer expects it. "first": the first day that was promised, which stays when "due" moves.
alter table orders add column due date, add column first date;
-- The same day that each job showed until now. A job that waits for its approval had no day yet, and it is chosen then.
update orders set due = coalesce(started, issued) + days, first = coalesce(started, issued) + days
  where days is not null and (not quote or started is not null);
-- What was agreed for a job that still waits goes to its note, which only the owners see, so nobody loses it.
update orders set note = concat_ws(E'\n', nullif(note, ''), 'Agreed: ' || days || case days when 1 then ' day' else ' days' end || ' after approval')
  where days is not null and quote and started is null;
comment on column orders.days is 'Not used since 008_due_dates.sql: "due" has the date. Only the version before it still reads and writes it. A later file may drop it, together with the function orders_before_due.';

-- "hold" was the only thing that stopped a job. Now "hold_why" does, and "hold" is its note. Holds from before have no "hold_check", so they show at once.
alter table orders
  add column hold_why text check (hold_why in ('material', 'customer', 'permit', 'weather', 'people', 'other')),
  add column hold_check date;
update orders set hold_why = 'other' where hold <> '';
alter table orders add check (hold_why is not null or (hold = '' and hold_check is null));

-- The version before this file writes "days", and a hold without its reason. This turns both into the new columns.
-- The new version never names "days", so none of its changes pass through here with something to turn.
create function orders_before_due() returns trigger language plpgsql as $$
declare
  was date;
  now_due date := case when new.quote and new.started is null then null else coalesce(new.started, new.issued) + new.days end;
begin
  if tg_op = 'INSERT' then
    -- Also the first half of every change that it saves, where the reason must be there before the row is found.
    if new.hold <> '' and new.hold_why is null then new.hold_why := 'other'; end if;
    if new.due is null and now_due is not null then new.due := now_due; new.first := now_due; end if;
    return new;
  end if;
  if new.hold is distinct from old.hold or (new.stage = 'done' and old.stage <> 'done') then
    if new.hold = '' then new.hold_why := null; new.hold_check := null; else new.hold_why := coalesce(old.hold_why, 'other'); end if;
  end if;
  -- A date that the new version already moved or chose stays.
  was := case when old.quote and old.started is null then null else coalesce(old.started, old.issued) + old.days end;
  if now_due is distinct from was and old.due is not distinct from was then
    new.due := now_due;
    if old.first is not distinct from was then new.first := now_due; end if;
  end if;
  return new;
end $$;
create trigger orders_before_due_insert before insert on orders for each row execute function orders_before_due();
create trigger orders_before_due_update before update of days on orders for each row execute function orders_before_due();

-- The number of a job is optional, and only one customer cannot have it twice.
drop index orders_company_lower_idx;
create unique index on orders (company, place, lower(trim(number))) where trim(number) <> '';

-- Without "job" it is a to-do, and "by" made it.
alter table tasks alter column job drop not null, add column by text, add foreign key (company, by) references people,
  add check (job is not null or (by is not null and who is not null));

-- "was": for each person who has not opened a visit since it changed, the day, hour and place that they know.
alter table visits add column was jsonb not null default '{}';

alter table people drop constraint people_role_check, add constraint people_role_check check (role in ('owner', 'manager', 'crew'));
