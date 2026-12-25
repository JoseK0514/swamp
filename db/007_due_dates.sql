-- A job has the day it is due in place of a number of days. A hold has a reason and a day to look again.
-- A task may belong to no job, and a manager runs the work without seeing money.

-- "due": the day the customer expects it. "first": the first day that was promised, which stays when "due" moves.
alter table orders add column due date, add column first date;
-- The same day that each job showed until now. A job that waits for its approval had no day yet, and it is chosen then.
update orders set due = coalesce(started, issued) + days, first = coalesce(started, issued) + days
  where days is not null and (not quote or started is not null);
alter table orders drop column days;

-- "hold" was the only thing that stopped a job. Now "hold_why" does, and "hold" is its note. Holds from before have no "hold_check", so they show at once.
alter table orders
  add column hold_why text check (hold_why in ('material', 'customer', 'permit', 'weather', 'people', 'other')),
  add column hold_check date;
update orders set hold_why = 'other' where hold <> '';
alter table orders add check (hold_why is not null or (hold = '' and hold_check is null));

-- The number of a job is optional, and only one customer cannot have it twice.
drop index orders_company_lower_idx;
create unique index on orders (company, place, lower(trim(number))) where trim(number) <> '';

-- Without "job" it is a to-do, and "by" made it.
alter table tasks alter column job drop not null, add column by text, add foreign key (company, by) references people,
  add check (job is not null or (by is not null and who is not null));

-- "was": for each person who has not opened a visit since it changed, the day, hour and place that they know.
alter table visits add column was jsonb not null default '{}';

alter table people drop constraint people_role_check, add constraint people_role_check check (role in ('owner', 'manager', 'crew'));
