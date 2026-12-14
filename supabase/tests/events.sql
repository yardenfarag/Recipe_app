begin;

create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email, email_confirmed_at)
values
  ('44000000-0000-4000-8000-0000000000a1', 'events-host@example.com', now()),
  ('44000000-0000-4000-8000-0000000000a2', 'events-other@example.com', now());

insert into public.recipe_cards (
  id, canonical_key, canonical_url, original_url, platform, title,
  ingredients, instructions, servings, extraction_status, extraction_source, tags, contains
)
values
  ('44000000-0000-4000-8000-000000000001', 'web:https://example.com/e-1', 'https://example.com/e-1', 'https://example.com/e-1',
   'web', 'Event Pesto', '[{"name": "basil"}, {"name": "pine nuts"}]', '[{"step": 1, "text": "Mix."}]', 2, 'full', 'web', '{}', array['tree_nuts']),
  ('44000000-0000-4000-8000-000000000002', 'web:https://example.com/e-2', 'https://example.com/e-2', 'https://example.com/e-2',
   'web', 'Event Stew', '[{"name": "beans"}]', '[{"step": 1, "text": "Cook."}]', 2, 'full', 'web', '{}', '{}');

insert into public.recipes (id, user_id, original_url, platform, title, ingredients, instructions, servings, extraction_source)
values
  -- The same as its card, a changed copy, one with no card, and someone else's.
  ('44000000-0000-4000-8000-0000000000b1', '44000000-0000-4000-8000-0000000000a1', 'https://example.com/e-1', 'web', 'My pesto',
   '[{"name": "Basil", "quantity": 1, "unit": ""}, {"name": "pine nuts", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Mix."}]', 2, 'web'),
  ('44000000-0000-4000-8000-0000000000b2', '44000000-0000-4000-8000-0000000000a1', 'https://example.com/e-2', 'web', 'My stew with cashews',
   '[{"name": "beans", "quantity": 1, "unit": ""}, {"name": "cashews", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Cook."}]', 2, 'web'),
  ('44000000-0000-4000-8000-0000000000b3', '44000000-0000-4000-8000-0000000000a1', null, null, 'Grandma''s soup',
   '[{"name": "carrots", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Cook."}]', 2, 'manual'),
  ('44000000-0000-4000-8000-0000000000b4', '44000000-0000-4000-8000-0000000000a2', 'https://example.com/e-1', 'web', 'Their pesto',
   '[{"name": "basil", "quantity": 1, "unit": ""}, {"name": "pine nuts", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Mix."}]', 2, 'web');

-- ── The host ───────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "44000000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);

select lives_ok(
  $$insert into public.events (id, name, event_date, people, needs, courses, missing_appliances)
    values ('44000000-0000-4000-8000-0000000000e1', 'Friday dinner', '2026-12-18', 12,
      '[{"kind": "allergy", "key": "tree_nuts", "guests": null}]', '{"main": 2}', array['oven'])$$,
  'the host makes an event');
select throws_ok(
  $$insert into public.events (name, event_date, people) values ('Wedding', '2026-12-18', 49)$$,
  '23514', null, 'up to 48 people');
select throws_ok(
  $$insert into public.events (name, event_date, people) values ('  ', '2026-12-18', 4)$$,
  '23514', null, 'an event has a name');
select throws_ok(
  $$insert into public.events (user_id, name, event_date, people) values ('44000000-0000-4000-8000-0000000000a2', 'Theirs', '2026-12-18', 4)$$,
  '42501', null, 'not in someone else''s name');

select lives_ok(
  $$insert into public.event_dishes (id, event_id, course, title, recipe_id) values
    ('44000000-0000-4000-8000-0000000000d1', '44000000-0000-4000-8000-0000000000e1', 'main', 'My pesto', '44000000-0000-4000-8000-0000000000b1')$$,
  'a dish from the host''s Library');
select lives_ok(
  $$insert into public.event_dishes (event_id, course, title, card_id) values
    ('44000000-0000-4000-8000-0000000000e1', 'starter', 'Event Stew', '44000000-0000-4000-8000-000000000002')$$,
  'a dish from the Hub');
select throws_ok(
  $$insert into public.event_dishes (event_id, course, title, recipe_id) values
    ('44000000-0000-4000-8000-0000000000e1', 'main', 'Their pesto', '44000000-0000-4000-8000-0000000000b4')$$,
  '42501', null, 'never someone else''s recipe');
select throws_ok(
  $$insert into public.event_dishes (event_id, course, title, recipe_id, card_id) values
    ('44000000-0000-4000-8000-0000000000e1', 'main', 'Both', '44000000-0000-4000-8000-0000000000b1', '44000000-0000-4000-8000-000000000001')$$,
  '23514', null, 'a dish comes from one place');

select results_eq(
  $$select recipe_id, contains from public.event_recipe_allergens()$$,
  $$values ('44000000-0000-4000-8000-0000000000b1'::uuid, array['tree_nuts'])$$,
  'only the host''s recipe that is still the same as its card has known allergens');

select lives_ok(
  $$insert into public.event_shares (event_id) values ('44000000-0000-4000-8000-0000000000e1')$$,
  'the host turns the link on');
select ok(
  (select token ~ '^[A-Za-z0-9_-]{24}$' and not include_recipes from public.event_shares where event_id = '44000000-0000-4000-8000-0000000000e1'),
  'the database picks the token, and recipes stay out unless asked for');
select lives_ok(
  $$insert into public.event_shares (event_id, include_recipes) values ('44000000-0000-4000-8000-0000000000e1', true)
    on conflict (event_id) do update set event_id = excluded.event_id, include_recipes = excluded.include_recipes$$,
  'the host changes what the link shows');
select throws_ok(
  $$update public.event_shares set token = 'guess-me-guess-me-guess-me'$$,
  '42501', null, 'the host can''t choose the token');

-- Another menu goes in before the old one goes out: 24 dishes twice, next to the ones above.
select lives_ok(
  $$insert into public.event_dishes (event_id, course, title) select '44000000-0000-4000-8000-0000000000e1', 'side', 'Dish ' || n from generate_series(1, 48) n$$,
  'a full menu can be replaced by another');

-- ── Someone else ───────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "44000000-0000-4000-8000-0000000000a2", "role": "authenticated"}', true);
select is(
  (select count(*)::int from public.events) + (select count(*)::int from public.event_dishes) + (select count(*)::int from public.event_shares),
  0, 'another person sees no event, dish or link');
select throws_ok(
  $$insert into public.event_dishes (event_id, course, title) values ('44000000-0000-4000-8000-0000000000e1', 'main', 'Sneaky')$$,
  '42501', null, 'another person can''t add a dish');
select throws_ok(
  $$insert into public.event_shares (event_id) values ('44000000-0000-4000-8000-0000000000e1')$$,
  '42501', null, 'another person can''t share the menu');

-- ── Guests ─────────────────────────────────────────────────────────────────
set local role anon;
select throws_ok('select * from public.events', '42501', null, 'guests can''t read events');
select ok(
  not has_table_privilege('anon', 'public.event_dishes', 'select')
    and not has_table_privilege('anon', 'public.event_shares', 'select')
    and not has_function_privilege('anon', 'public.event_recipe_allergens()', 'execute'),
  'nor dishes, links or allergens');
reset role;

-- ── Things go away ─────────────────────────────────────────────────────────
delete from public.recipes where id = '44000000-0000-4000-8000-0000000000b1';
select is(
  (select title from public.event_dishes where id = '44000000-0000-4000-8000-0000000000d1' and recipe_id is null),
  'My pesto', 'a dish keeps its name when its recipe is deleted');
delete from public.events where id = '44000000-0000-4000-8000-0000000000e1';
select is(
  (select count(*)::int from public.event_dishes where event_id = '44000000-0000-4000-8000-0000000000e1')
    + (select count(*)::int from public.event_shares where event_id = '44000000-0000-4000-8000-0000000000e1'),
  0, 'deleting the event takes its menu and turns the link off');

select * from finish();
rollback;
