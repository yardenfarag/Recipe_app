begin;

create extension if not exists pgtap with schema extensions;
select plan(8);

-- Per serving: soup 10 g, chicken 29.5 g (shown as 30), steak 60 g, and a stew with no estimate.
insert into public.recipe_cards (
  id, canonical_key, canonical_url, original_url, platform, title,
  ingredients, instructions, servings, extraction_status, extraction_source, tags, save_count, calories, nutrition
)
select
  ('48000000-0000-4000-8000-00000000000' || v.n)::uuid, 'web:https://example.com/p-' || v.n, 'https://example.com/p-' || v.n,
  'https://example.com/p-' || v.n, 'web', v.title, '[{"name": "x"}]', '[{"step": 1, "text": "Cook."}]', v.servings, 'full', 'web', '{}',
  v.saves, v.calories, v.nutrition
from (values
  (1, 'Protein Soup', 10, 4, 1000, '{"protein_g": 100, "carbs_g": 1, "fat_g": 1}'::jsonb),
  (2, 'Protein Chicken', 2, 3, 1000, '{"protein_g": 59, "carbs_g": 1, "fat_g": 1}'::jsonb),
  (3, 'Protein Steak', 1, 2, 1000, '{"protein_g": 60, "carbs_g": 1, "fat_g": 1}'::jsonb),
  (4, 'Protein Stew', 2, 1, null, null)
) v(n, title, servings, saves, calories, nutrition);

select is(public.protein_per_serving(null, '{"protein_g": 60}', 1), null, 'no calories, no promise about protein');
select is(public.protein_per_serving(500, '{"protein_g": "abc"}', 1), null, 'a value that is not a number counts as none');

set local role anon;

select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Protein')),
  array['Protein Soup', 'Protein Chicken', 'Protein Steak', 'Protein Stew'],
  'without the new filter the list is as before'
);
select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Protein', p_min_protein => 30)),
  array['Protein Chicken', 'Protein Steak'],
  'the filter goes by one serving and leaves out a card with no estimate'
);
select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Protein', p_sort => 'protein')),
  array['Protein Steak', 'Protein Chicken', 'Protein Soup', 'Protein Stew'],
  'most protein first, no estimate last'
);
select is(public.hub_cards_count(p_search => 'Protein', p_min_protein => 30), 2, 'the count follows the filter');
select is(public.hub_cards_count(p_search => 'Protein'), 4, 'and is as before without it');

reset role;
set local role authenticated;
select is(
  (select count(*)::integer from public.hub_cards_for_cook(p_search => 'Protein', p_min_protein => 30)),
  2,
  'a signed-in cook can use it too'
);

select * from finish();
rollback;
