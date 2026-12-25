-- "unseen": a comment of the crew that no owner or manager has read yet. Today shows it to them until then.
-- The version before this file never names it, so what it writes is not announced, as before.

-- One short wait. A request that is stuck stops this file, not the site.
set local lock_timeout = '10s';
alter table notes add column unseen boolean not null default false;
