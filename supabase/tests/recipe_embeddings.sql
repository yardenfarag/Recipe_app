begin;

create extension if not exists pgtap with schema extensions;
select plan(27);

-- PIN-117: search vectors of recipes and Hub cards, and the queue that keeps them up to date.

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '', now(), '{}', '{}', now(), now()
from (values ('10000000-0000-4000-8000-000000001171'::uuid, 'embed-a@pinch.invalid'),
             ('10000000-0000-4000-8000-000000001172'::uuid, 'embed-b@pinch.invalid')) u(id, email);

delete from public.embedding_queue;

create function pg_temp.vec(p_first numeric) returns jsonb language sql as $$
  select jsonb_agg(case when i = 1 then p_first else 0.5 end order by i) from generate_series(1, 1024) i;
$$;
create function pg_temp.item(p_id uuid, p_first numeric default 1) returns jsonb language sql as $$
  select jsonb_build_object('source', 'recipes', 'id', r.id, 'embedding', pg_temp.vec(p_first),
    'text_key', public.recipe_search_key(r.title, r.ingredients, r.instructions, r.tags))
  from public.recipes r where r.id = p_id;
$$;
-- The two minutes without a change are over. (now() stands still inside a test.)
create function pg_temp.settle() returns void language sql as $$ update public.embedding_queue set next_try_at = now(); $$;

-- Saving a recipe, as the app does it.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000001171"}';
insert into public.recipes (id, user_id, title, ingredients, instructions, servings)
values ('20000000-0000-4000-8000-000000001171', '10000000-0000-4000-8000-000000001171', 'Lentil soup',
  '[{"name":"lentils","quantity":200,"unit":"g"}]', '[{"step":1,"text":"Simmer"}]', 4);
reset role;

select is((select count(*) from public.embedding_queue where row_id = '20000000-0000-4000-8000-000000001171'),
  1::bigint, 'a saved recipe is queued');

-- It waits until the recipe is left alone.
select is((select count(*) from public.claim_embedding_queue(20)), 0::bigint, 'but not handed out while it may still be changing');
update public.embedding_queue set next_try_at = now() + interval '5 seconds', attempts = 3;
update public.recipes set tags = '{dinner}' where id = '20000000-0000-4000-8000-000000001171';
select is((select count(*) from public.embedding_queue), 1::bigint, 'another change doesn''t queue it twice');
select ok((select next_try_at = now() + interval '2 minutes' and attempts = 0 from public.embedding_queue),
  'and starts the wait again');

-- The function takes it, and stores its vector.
select pg_temp.settle();
create temp table claimed as select * from public.claim_embedding_queue(20);
select is((select title from claimed), 'Lentil soup', 'the queue hands out the recipe');
select is((select count(*) from public.claim_embedding_queue(20)), 0::bigint, 'and holds it, so two runs don''t both do it');
select is(
  public.save_recipe_embeddings('voyage-4-large:1024:v1', jsonb_build_array(pg_temp.item('20000000-0000-4000-8000-000000001171'))),
  1, 'the vector is stored');
select is((select count(*) from public.embedding_queue), 0::bigint, 'and the recipe leaves the queue');
select is((select user_id from public.recipe_embeddings), '10000000-0000-4000-8000-000000001171'::uuid, 'it belongs to the recipe''s cook');

-- What queues it again.
update public.recipes set is_favorite = true, servings = 6 where id = '20000000-0000-4000-8000-000000001171';
update public.recipes set ingredients = '[{"name":"lentils","quantity":300,"unit":"g"}]' where id = '20000000-0000-4000-8000-000000001171';
select is((select count(*) from public.embedding_queue), 0::bigint, 'a heart, the servings and an amount don''t queue it');
update public.recipes set title = 'Red lentil soup' where id = '20000000-0000-4000-8000-000000001171';
select is((select count(*) from public.embedding_queue), 1::bigint, 'a new title does');
delete from public.embedding_queue;
update public.recipes set instructions = '[{"step":1,"text":"Simmer slowly"}]' where id = '20000000-0000-4000-8000-000000001171';
select is((select count(*) from public.embedding_queue), 1::bigint, 'so does a changed step');
select is((select count(*) from public.recipes_without_embedding('recipes', 'voyage-4-large:1024:v1')
    where id = '20000000-0000-4000-8000-000000001171'),
  1::bigint, 'the backfill sees that its vector is out of date');

-- Changed while the vector was being made.
create temp table read_before as select pg_temp.item('20000000-0000-4000-8000-000000001171', 9) as item;
update public.recipes set tags = '{soup}' where id = '20000000-0000-4000-8000-000000001171';
select is(public.save_recipe_embeddings('voyage-4-large:1024:v1', (select jsonb_build_array(item) from read_before)), 0,
  'a vector made from an older text is not stored');
select is((select count(*) from public.embedding_queue), 1::bigint, 'and the recipe stays queued');

-- A failed try waits longer each time.
select pg_temp.settle();
update public.embedding_queue set attempts = 4;
select public.claim_embedding_queue(20);
select ok((select next_try_at > now() + interval '45 minutes' and attempts = 5 from public.embedding_queue),
  'a recipe that keeps failing is tried less often');

-- Another model lives next to this one.
select public.save_recipe_embeddings('voyage-4-large:1024:v1', jsonb_build_array(pg_temp.item('20000000-0000-4000-8000-000000001171')));
select public.save_recipe_embeddings('other:3:v1', jsonb_build_array(
  pg_temp.item('20000000-0000-4000-8000-000000001171') || '{"embedding":[1,2,3]}'));
select is((select count(*) from public.recipe_embeddings), 2::bigint, 'a second model''s vectors, of another length, fit beside the first');

-- Hub cards.
insert into public.recipe_cards (id, canonical_key, canonical_url, title, platform, original_url, ingredients, instructions)
values ('30000000-0000-4000-8000-000000001171', 'embed-test', 'https://example.com/embed-test', 'Hub soup', 'web', 'https://example.com/embed-test',
  '[{"name":"carrot","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]');
select pg_temp.settle();
select is((select source from public.claim_embedding_queue(20)), 'recipe_cards', 'a new Hub card is queued too');
select is(public.save_recipe_embeddings('voyage-4-large:1024:v1', (
    select jsonb_build_array(jsonb_build_object('source', 'recipe_cards', 'id', c.id, 'embedding', pg_temp.vec(1),
      'text_key', public.recipe_search_key(c.title, c.ingredients, c.instructions, c.tags)))
    from public.recipe_cards c where c.id = '30000000-0000-4000-8000-000000001171')),
  1, 'and its vector is stored');

-- Who can read what.
set local role authenticated;
select is((select count(*) from public.recipe_embeddings), 2::bigint, 'a cook reads their own vectors');
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000001172"}';
select is((select count(*) from public.recipe_embeddings), 0::bigint, 'and nobody else''s');
reset role;
select ok(
  not has_table_privilege('authenticated', 'public.recipe_embeddings', 'insert, update, delete')
  and not has_table_privilege('anon', 'public.recipe_embeddings', 'select, insert, update, delete')
  and not has_table_privilege('authenticated', 'public.recipe_card_embeddings', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.recipe_card_embeddings', 'select, insert, update, delete')
  and not has_table_privilege('authenticated', 'public.embedding_queue', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.embedding_queue', 'select, insert, update, delete'),
  'clients write none of the tables, and don''t see the Hub''s vectors or the queue');
select is((
    select count(*) from unnest(array['anon', 'authenticated']) client(role),
      unnest(array['public.claim_embedding_queue(integer)', 'public.save_recipe_embeddings(text, jsonb)',
        'public.recipes_without_embedding(text, text, uuid, integer)',
        'public.recipe_search_key(text, jsonb, jsonb, text[])']) fn(name)
    where has_function_privilege(client.role, fn.name, 'execute')),
  0::bigint, 'nor call the functions');

-- The Hub's index answers the query the search will make.
set local enable_seqscan = off;
create temp table plan_lines (line text);
do $$
declare l text;
begin
  for l in execute $q$ explain select card_id from public.recipe_card_embeddings where model = 'voyage-4-large:1024:v1'
    order by embedding::extensions.vector(1024) operator(extensions.<=>) (select pg_temp.vec(1)::text::extensions.vector(1024)) limit 10 $q$
  loop insert into plan_lines values (l); end loop;
end $$;
select ok(exists (select 1 from plan_lines where line like '%recipe_card_embeddings_voyage_4_large_idx%'), 'the Hub''s index is used');

-- A save never fails because of this.
alter table public.embedding_queue rename to embedding_queue_away;
select lives_ok($$ update public.recipes set title = 'Still saved' where id = '20000000-0000-4000-8000-000000001171' $$,
  'a recipe is saved even when it can''t be queued');
alter table public.embedding_queue_away rename to embedding_queue;

-- Deleting.
delete from public.recipes where id = '20000000-0000-4000-8000-000000001171';
select is((select count(*) from public.recipe_embeddings), 0::bigint, 'a deleted recipe takes its vectors with it');
select is((select count(*) from cron.job where jobname = 'pinch-embed-recipes' and command like '%call_edge_function%'), 1::bigint,
  'the job is scheduled');

select * from finish();
rollback;
