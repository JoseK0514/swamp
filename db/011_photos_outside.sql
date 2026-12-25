-- New photos of visits go to the private storage of the files. The ones from before stay here and open from here.
-- Only adds. The version before this file keeps reading and saving photos in "data" while the new one starts.
set local lock_timeout = '10s';

-- "key": where the picture is in the storage. "stored": when it went there. A photo from before has only "data" until the daily copy gives it a second place too.
alter table photos alter column data drop not null, add column key text, add column stored timestamptz, add check ((key is null) = (stored is null));

-- Pictures in the storage without a photo: one that is on its way, or whose photo was deleted. server/photos.ts removes them after a day.
create table strays (
  company text not null references companies,
  key text not null,
  at timestamptz not null default now(),
  primary key (company, key)
);
create index on strays (at);

-- Whoever deletes a photo, also with its visit or its job, leaves its picture written down here.
create function photos_leave() returns trigger language plpgsql as $$
begin
  insert into strays (company, key) values (old.company, old.key) on conflict do nothing;
  return null;
end $$;
create trigger photos_leave after delete on photos for each row when (old.key is not null) execute function photos_leave();
