-- PIN-258: small copies of recipe photos, so a card or a 30-pixel circle doesn't load the full one (ADR 058).
--
--   * The copies sit next to the photo in recipe-thumbnails: web/abc.jpg gets web/abc.jpg.card.jpg, .row.jpg and
--     .dot.jpg. No column says so: the apps work the address out, and show the full photo where there is no copy.
--   * A trigger on recipes and recipe_cards puts a new photo in cover_copy_queue. It never fails a save.
--   * The make-cover-copies function empties the queue; a job calls it every minute while something is due.
--   * Photos from before this migration are NOT queued. The admin-only backfill-cover-copies function does them.
--
-- Expand only. Apps from before this keep loading the full photo.

create table if not exists public.cover_copy_queue (
  -- The photo's path in the recipe-thumbnails bucket.
  path text primary key,
  attempts integer not null default 0,
  -- Not before this time. A claimed photo comes back by itself if the run dies.
  next_try_at timestamptz not null default now()
);
create index if not exists cover_copy_queue_next_idx on public.cover_copy_queue (next_try_at);

comment on table public.cover_copy_queue is
  'PIN-258: recipe photos that still need their small copies. Emptied by make-cover-copies.';

alter table public.cover_copy_queue enable row level security;
revoke all on public.cover_copy_queue from public, anon, authenticated;
grant select, insert, update, delete on public.cover_copy_queue to service_role;

-- The path of a photo we can make copies of: one of ours, a JPEG or PNG, and not itself a copy. The same rule as
-- coverCopy in shared/lib/coverSizes.ts.
create or replace function public.cover_copy_path(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select m[1]
  from regexp_match(p_url, '^https?://[^/?#]+/storage/v1/object/public/recipe-thumbnails/([A-Za-z0-9_./-]+\.(?:jpg|jpeg|png))$') m
  where m[1] !~ '\.(card|row|dot)\.jpg$';
$$;

-- Whether the photo is there and has no copies yet. The dot is stored last, so it stands for all three.
create or replace function public.cover_needs_copies(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from storage.objects o where o.bucket_id = 'recipe-thumbnails' and o.name = p_path)
    and not exists (select 1 from storage.objects o where o.bucket_id = 'recipe-thumbnails' and o.name = p_path || '.dot.jpg');
$$;

create or replace function public.queue_cover_copies()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cover_copy_queue (path)
  select distinct p.path
  from (values (to_jsonb(new) ->> 'image_url'), (to_jsonb(new) ->> 'cook_photo_url')) u(url)
  cross join lateral (select public.cover_copy_path(u.url) as path) p
  where p.path is not null and public.cover_needs_copies(p.path)
  on conflict (path) do nothing;
  return null;
exception when others then
  -- A small copy is never worth a lost recipe: the full photo still shows.
  raise warning 'queue_cover_copies: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists recipes_queue_cover_copies on public.recipes;
create trigger recipes_queue_cover_copies
  after insert or update of image_url, cook_photo_url on public.recipes
  for each row execute function public.queue_cover_copies();

drop trigger if exists recipe_cards_queue_cover_copies on public.recipe_cards;
create trigger recipe_cards_queue_cover_copies
  after insert or update of image_url on public.recipe_cards
  for each row execute function public.queue_cover_copies();

-- Takes one waiting photo and holds it for ten minutes, longer each time. After four tries it is left with the full
-- photo only: one that kills the run would otherwise come back for ever.
create or replace function public.claim_cover_copy()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  delete from public.cover_copy_queue q where q.attempts >= 4 and q.next_try_at <= now();
  update public.cover_copy_queue q
  set attempts = q.attempts + 1, next_try_at = now() + interval '10 minutes' * (q.attempts + 1)
  where q.path = (
    select w.path from public.cover_copy_queue w
    where w.next_try_at <= now()
    order by w.next_try_at
    limit 1
    for update skip locked
  )
  returning q.path into v_path;
  return v_path;
end;
$$;

-- Photos in use that have no copies, in path order. For the backfill.
create or replace function public.covers_without_copies(p_after text default null, p_limit integer default null)
returns table (path text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.path
  from (
    select public.cover_copy_path(r.image_url) as path from public.recipes r
    union
    select public.cover_copy_path(r.cook_photo_url) from public.recipes r
    union
    select public.cover_copy_path(c.image_url) from public.recipe_cards c
  ) s
  where s.path is not null and (p_after is null or s.path collate "C" > p_after collate "C") and public.cover_needs_copies(s.path)
  order by s.path collate "C"
  limit p_limit;
$$;

revoke all on function public.cover_copy_path(text) from public, anon, authenticated;
revoke all on function public.cover_needs_copies(text) from public, anon, authenticated;
revoke all on function public.queue_cover_copies() from public, anon, authenticated;
revoke all on function public.claim_cover_copy() from public, anon, authenticated;
revoke all on function public.covers_without_copies(text, integer) from public, anon, authenticated;
grant execute on function public.cover_copy_path(text) to service_role;
grant execute on function public.cover_needs_copies(text) to service_role;
grant execute on function public.claim_cover_copy() to service_role;
grant execute on function public.covers_without_copies(text, integer) to service_role;

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-make-cover-copies') then
    perform cron.unschedule('pinch-make-cover-copies');
  end if;
  perform cron.schedule(
    'pinch-make-cover-copies',
    '* * * * *',
    $job$
      select public.call_edge_function('make-cover-copies', 'x-email-cron-secret', 'email_cron_secret')
      where exists (select 1 from public.cover_copy_queue where next_try_at <= now());
    $job$
  );
end;
$schedule$;
