-- PIN-117: a search vector for every Library recipe and Hub card (ADR 051, ADR 052). Nothing shows it yet: search by
-- meaning, similar recipes and the rest of AI phase 2 build on it.
--
--   * recipe_embeddings and recipe_card_embeddings hold the vectors. `model` is part of the key and the column has no
--     fixed length, so another model's vectors can be added next to these and the old ones dropped later.
--   * A trigger on recipes and recipe_cards puts a row in embedding_queue when it is saved, or when its title,
--     ingredient names, steps or tags change, whoever saved it: a phone, the web app or a function. It never fails
--     a save.
--   * A recipe waits until nobody has changed it for two minutes, so ten edits in a row make one vector, not ten.
--   * The embed-recipes function empties the queue; a job calls it every minute while something is due.
--   * Recipes from before this migration are NOT queued. The admin-only backfill-embeddings function fills them.
--
-- Expand only.

create extension if not exists vector with schema extensions;

-- ── The vectors ────────────────────────────────────────────────────────────
create table if not exists public.recipe_embeddings (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  model text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  embedding extensions.vector not null,
  -- recipe_search_key of the recipe the vector was made from.
  text_key text not null,
  updated_at timestamptz not null default now(),
  primary key (recipe_id, model)
);

create table if not exists public.recipe_card_embeddings (
  card_id uuid not null references public.recipe_cards (id) on delete cascade,
  model text not null,
  embedding extensions.vector not null,
  text_key text not null,
  updated_at timestamptz not null default now(),
  primary key (card_id, model)
);

comment on table public.recipe_embeddings is
  'PIN-117: the search vector of a Library recipe. Written by embed-recipes and backfill-embeddings only.';
comment on table public.recipe_card_embeddings is
  'PIN-117: the search vector of a Hub card, hidden ones included. Server only.';

-- One cook's recipes are a few hundred rows, so their search reads them all, which is exact. An HNSW index over every
-- cook's recipes would find the nearest of everybody's first and then drop the ones that aren't theirs.
create index if not exists recipe_embeddings_user_idx on public.recipe_embeddings (user_id, model);

-- The Hub is searched as a whole. A query has to repeat the cast and the model for this index to be used.
create index if not exists recipe_card_embeddings_voyage_4_large_idx
  on public.recipe_card_embeddings
  using hnsw ((embedding::extensions.vector(1024)) extensions.vector_cosine_ops)
  where model = 'voyage-4-large:1024:v1';

alter table public.recipe_embeddings enable row level security;
alter table public.recipe_card_embeddings enable row level security;

revoke all on public.recipe_embeddings, public.recipe_card_embeddings from public, anon, authenticated;
grant select on public.recipe_embeddings to authenticated;
grant select, insert, update, delete on public.recipe_embeddings, public.recipe_card_embeddings to service_role;

drop policy if exists "Cooks read their own recipe embeddings" on public.recipe_embeddings;
create policy "Cooks read their own recipe embeddings"
  on public.recipe_embeddings for select to authenticated
  using ((select auth.uid()) = user_id);

-- ── What is waiting ────────────────────────────────────────────────────────
create table if not exists public.embedding_queue (
  source text not null check (source in ('recipes', 'recipe_cards')),
  row_id uuid not null,
  attempts integer not null default 0,
  -- Not before this time. Every change moves it, and a claimed row comes back by itself if the run dies.
  next_try_at timestamptz not null default now(),
  primary key (source, row_id)
);
create index if not exists embedding_queue_next_idx on public.embedding_queue (next_try_at);

comment on table public.embedding_queue is
  'PIN-117: recipes and Hub cards whose search vector is missing or out of date. Emptied by embed-recipes.';

alter table public.embedding_queue enable row level security;
revoke all on public.embedding_queue from public, anon, authenticated;
grant select, insert, update, delete on public.embedding_queue to service_role;

-- Says whether what the search reads has changed: the title, ingredient names, steps and tags, not the amounts.
create or replace function public.recipe_search_key(p_title text, p_ingredients jsonb, p_instructions jsonb, p_tags text[])
returns text
language sql
stable
set search_path = ''
as $$
  select md5(jsonb_build_array(
    coalesce(p_title, ''),
    jsonb_path_query_array(coalesce(p_ingredients, '[]'), '$[*].name'),
    jsonb_path_query_array(coalesce(p_instructions, '[]'), '$[*].text'),
    to_jsonb(coalesce(p_tags, '{}'))
  )::text);
$$;
revoke all on function public.recipe_search_key(text, jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.recipe_search_key(text, jsonb, jsonb, text[]) to service_role;

create or replace function public.queue_recipe_embedding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and public.recipe_search_key(new.title, new.ingredients, new.instructions, new.tags)
    = public.recipe_search_key(old.title, old.ingredients, old.instructions, old.tags) then
    return null;
  end if;
  -- The debounce: every change starts the two minutes again.
  insert into public.embedding_queue as waiting (source, row_id, next_try_at)
  values (tg_table_name, new.id, now() + interval '2 minutes')
  on conflict (source, row_id) do update set attempts = 0, next_try_at = excluded.next_try_at;
  return null;
exception when others then
  -- A search vector is never worth a lost recipe. The backfill finds what was missed.
  raise warning 'queue_recipe_embedding: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.queue_recipe_embedding() from public, anon, authenticated;

drop trigger if exists recipes_queue_embedding on public.recipes;
create trigger recipes_queue_embedding
  after insert or update of title, ingredients, instructions, tags on public.recipes
  for each row execute function public.queue_recipe_embedding();

drop trigger if exists recipe_cards_queue_embedding on public.recipe_cards;
create trigger recipe_cards_queue_embedding
  after insert or update of title, ingredients, instructions, tags on public.recipe_cards
  for each row execute function public.queue_recipe_embedding();

-- ── For the two functions ──────────────────────────────────────────────────
-- Takes up to p_limit waiting rows. Each is held for ten minutes, then longer after every failed try (two hours at
-- most), so one that always fails doesn't hold up the others.
create or replace function public.claim_embedding_queue(p_limit integer)
returns table (source text, id uuid, title text, ingredients jsonb, instructions jsonb, tags text[], text_key text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with picked as (
    select q.source, q.row_id
    from public.embedding_queue q
    where q.next_try_at <= now()
    order by q.next_try_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ),
  held as (
    update public.embedding_queue q
    set attempts = q.attempts + 1, next_try_at = now() + interval '10 minutes' * least(q.attempts + 1, 12)
    from picked p
    where q.source = p.source and q.row_id = p.row_id
    returning q.source, q.row_id
  )
  select h.source, h.row_id, r.title, r.ingredients, r.instructions, r.tags,
    public.recipe_search_key(r.title, r.ingredients, r.instructions, r.tags)
  from held h join public.recipes r on h.source = 'recipes' and r.id = h.row_id
  union all
  select h.source, h.row_id, c.title, c.ingredients, c.instructions, c.tags,
    public.recipe_search_key(c.title, c.ingredients, c.instructions, c.tags)
  from held h join public.recipe_cards c on h.source = 'recipe_cards' and c.id = h.row_id;

  -- Deleted while they waited.
  delete from public.embedding_queue q
  where q.attempts > 0
    and case q.source
      when 'recipes' then not exists (select 1 from public.recipes r where r.id = q.row_id)
      else not exists (select 1 from public.recipe_cards c where c.id = q.row_id)
    end;
end;
$$;

-- Rows with no vector of this model, or one made from an older text, in id order. For the backfill.
create or replace function public.recipes_without_embedding(
  p_source text, p_model text, p_after uuid default null, p_limit integer default null
)
returns table (source text, id uuid, title text, ingredients jsonb, instructions jsonb, tags text[], text_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select p_source, s.id, s.title, s.ingredients, s.instructions, s.tags, s.text_key
  from (
    select r.id, r.title, r.ingredients, r.instructions, r.tags,
      public.recipe_search_key(r.title, r.ingredients, r.instructions, r.tags) as text_key, e.text_key as made_from
    from public.recipes r
    left join public.recipe_embeddings e on e.recipe_id = r.id and e.model = p_model
    where p_source = 'recipes' and (p_after is null or r.id > p_after)
    union all
    select c.id, c.title, c.ingredients, c.instructions, c.tags,
      public.recipe_search_key(c.title, c.ingredients, c.instructions, c.tags), e.text_key
    from public.recipe_cards c
    left join public.recipe_card_embeddings e on e.card_id = c.id and e.model = p_model
    where p_source = 'recipe_cards' and (p_after is null or c.id > p_after)
  ) s
  where s.made_from is distinct from s.text_key
  order by s.id
  limit p_limit;
$$;

-- Stores vectors: [{"source", "id", "text_key", "embedding": [numbers]}]. A recipe that changed since it was read keeps
-- its place in the queue and gets no vector now. Returns how many were stored.
create or replace function public.save_recipe_embeddings(p_model text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored integer := 0;
  item record;
  v_owner uuid;
begin
  for item in
    select i.source, i.id, i.text_key, (i.embedding::text)::extensions.vector as embedding
    from jsonb_to_recordset(p_rows) as i(source text, id uuid, text_key text, embedding jsonb)
  loop
    if item.source = 'recipes' then
      select r.user_id into v_owner from public.recipes r
      where r.id = item.id and public.recipe_search_key(r.title, r.ingredients, r.instructions, r.tags) = item.text_key
      for share;
      continue when not found;
      insert into public.recipe_embeddings (recipe_id, model, user_id, embedding, text_key)
      values (item.id, p_model, v_owner, item.embedding, item.text_key)
      on conflict (recipe_id, model) do update
        set embedding = excluded.embedding, text_key = excluded.text_key, updated_at = now();
    else
      perform 1 from public.recipe_cards c
      where c.id = item.id and public.recipe_search_key(c.title, c.ingredients, c.instructions, c.tags) = item.text_key
      for share;
      continue when not found;
      insert into public.recipe_card_embeddings (card_id, model, embedding, text_key)
      values (item.id, p_model, item.embedding, item.text_key)
      on conflict (card_id, model) do update
        set embedding = excluded.embedding, text_key = excluded.text_key, updated_at = now();
    end if;
    delete from public.embedding_queue q where q.source = item.source and q.row_id = item.id;
    stored := stored + 1;
  end loop;
  return stored;
end;
$$;

revoke all on function public.claim_embedding_queue(integer) from public, anon, authenticated;
revoke all on function public.recipes_without_embedding(text, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.save_recipe_embeddings(text, jsonb) from public, anon, authenticated;
grant execute on function public.claim_embedding_queue(integer) to service_role;
grant execute on function public.recipes_without_embedding(text, text, uuid, integer) to service_role;
grant execute on function public.save_recipe_embeddings(text, jsonb) to service_role;

-- ── The job ────────────────────────────────────────────────────────────────
do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-embed-recipes') then
    perform cron.unschedule('pinch-embed-recipes');
  end if;
  perform cron.schedule(
    'pinch-embed-recipes',
    '* * * * *',
    $job$
      select public.call_edge_function('embed-recipes', 'x-email-cron-secret', 'email_cron_secret')
      where exists (select 1 from public.embedding_queue where next_try_at <= now());
    $job$
  );
end;
$schedule$;
