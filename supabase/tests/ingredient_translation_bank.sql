begin;

create extension if not exists pgtap with schema extensions;
select plan(16);

-- PIN-205 (migration 20261212120000_ingredient_translation_bank): the bank learns only translations that repeat,
-- keyed by the amount they follow, and an admin's review is final.

-- Only the server -----------------------------------------------------------------
select ok(
  not has_table_privilege('anon', 'public.ingredient_translation_bank', 'select')
  and not has_table_privilege('authenticated', 'public.ingredient_translation_bank', 'select'),
  'clients cannot read the bank'
);
select ok(
  not has_function_privilege('authenticated', 'public.usual_ingredient_names(text, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.refresh_ingredient_translation_bank()', 'execute')
  and not has_function_privilege('authenticated', 'public.refresh_ingredient_translation_bank()', 'execute')
  and has_function_privilege('service_role', 'public.usual_ingredient_names(text, text, jsonb)', 'execute'),
  'only the server looks names up or refreshes the bank'
);

-- The key ---------------------------------------------------------------------------
select is(public.ingredient_bank_name(E'  Za’atar  Mix\n'), 'za''atar mix', 'case, spaces and quotes don''t matter');
select is(public.ingredient_amount_form(2.5, 'Cups'), 'measured', 'after a cup the number doesn''t matter');
select is(public.ingredient_amount_form(250, 'גרם'), 'measured', 'nor after a weight in another language');
select is(
  array[public.ingredient_amount_form(1, ''), public.ingredient_amount_form(2, 'pieces'), public.ingredient_amount_form(4, null),
        public.ingredient_amount_form(5, 'unit'), public.ingredient_amount_form(0.5, ''), public.ingredient_amount_form(12, '')],
  array['1', '2', '3-4', '5-10', 'part', '11+'],
  'a count is kept by the forms languages use'
);
select is(public.ingredient_amount_form(2, 'cloves'), '2 cloves', 'another unit stays in the key');
select is(
  array[public.ingredient_amount_form(0, 'to taste'), public.ingredient_amount_form(0, ''), public.ingredient_amount_form(null, 'g')],
  array['0 to taste', '0', '0 g'],
  'no amount is a form of its own'
);

-- What it learns ----------------------------------------------------------------------
-- Four cards with the same ingredients. Sumac is translated the same way in three and another way in one; thyme two
-- ways, twice each; the salt has no amount; the last card's translation lost a line, so none of it counts.
insert into public.recipe_cards (id, canonical_key, canonical_url, original_url, platform, title, ingredients, instructions, source_language, public_slug)
select ('20000000-0000-4000-8000-0000000be00' || n)::uuid, 'pin205-' || n, 'https://pin205.test/' || n, 'https://pin205.test/' || n,
  'web', 'Pin205 salad ' || n,
  '[{"name":"Pin205 Sumac","quantity":1,"unit":"tsp"},{"name":"pin205 thyme","quantity":2,"unit":""},{"name":"pin205 salt","quantity":0,"unit":"to taste"}]',
  '[{"step":1,"text":"Mix."}]', 'en', 'pin205-salad-' || n
from generate_series(1, 5) n;

insert into public.recipe_card_translations (card_id, language_code, title, ingredients, instructions, translation_version)
select ('20000000-0000-4000-8000-0000000be00' || n)::uuid, language, 'סלט',
  jsonb_build_array(
    jsonb_build_object('name', case when n = 4 then 'אוג' else 'סומאק' end, 'quantity', 1, 'unit', 'כפית'),
    jsonb_build_object('name', case when n <= 2 then 'טימין' else 'קורנית' end, 'quantity', 2, 'unit', ''),
    jsonb_build_object('name', 'מלח', 'quantity', 0, 'unit', 'לפי הטעם')
  ),
  '[{"step":1,"text":"מערבבים."}]', 2
from generate_series(1, 4) n, unnest(array['he', 'ru']) language;
insert into public.recipe_card_translations (card_id, language_code, title, ingredients, instructions, translation_version)
values ('20000000-0000-4000-8000-0000000be005', 'he', 'סלט', '[{"name":"אוג","quantity":1,"unit":"כפית"}]', '[]', 2);

select public.refresh_ingredient_translation_bank();

create function pg_temp.usual(p_language text) returns text language sql as $$
  select string_agg(line || ':' || usual_name, ' ' order by line)
  from public.usual_ingredient_names('en', p_language,
    '[{"name":"pin205 sumac","quantity":3,"unit":"tbsp"},{"name":"Pin205 thyme","quantity":2,"unit":"pcs"},{"name":"pin205 salt","quantity":0,"unit":"to taste"},{"name":"pin205 sumac","quantity":0,"unit":""}]')
$$;

select results_eq(
  $$select target_name, times, seen from public.ingredient_translation_bank
    where source_name = 'pin205 sumac' and language_code = 'he'$$,
  $$values ('סומאק'::text, 3, 4)$$,
  'the most common translation, with how often; a translation with a missing line doesn''t count'
);
select is(pg_temp.usual('he'), '0:סומאק 2:מלח', 'used after three recipes agree: not thyme (two and two), not another form');
select is(
  (select count(*)::int from public.ingredient_translation_bank where source_name = 'pin205 salt' and language_code = 'ru'),
  0, 'Russian names with no amount are never learned'
);

-- An admin's review ---------------------------------------------------------------------
update public.ingredient_translation_bank set review = 'approved'
where source_name = 'pin205 thyme' and language_code = 'he';
update public.ingredient_translation_bank set review = 'rejected'
where source_name = 'pin205 salt' and language_code = 'he';
update public.ingredient_translation_bank set review = 'approved', target_name = 'סומאק טחון'
where source_name = 'pin205 sumac' and language_code = 'he';
select public.refresh_ingredient_translation_bank();
select alike(pg_temp.usual('he'), '0:סומאק טחון 1:%', 'approved is used though it repeats too little, corrected keeps the correction');
select unalike(pg_temp.usual('he'), '%מלח%', 'rejected is never used, even after a refresh');

-- A hidden card stops counting -------------------------------------------------------------
update public.recipe_cards set hidden_at = now() where canonical_key in ('pin205-1', 'pin205-2', 'pin205-3');
select public.refresh_ingredient_translation_bank();
select is(
  (select count(*)::int from public.ingredient_translation_bank
   where source_name like 'pin205%' and review is null),
  0, 'entries learned from hidden cards go'
);

select is(
  (select count(*)::int from public.usual_ingredient_names('en', 'he', 'null')), 0, 'no ingredients: no names, no error'
);
select ok(
  exists (select 1 from cron.job where jobname = 'pinch-refresh-ingredient-bank' and command like '%refresh_ingredient_translation_bank%'),
  'it refreshes every night'
);

select * from finish();
rollback;
