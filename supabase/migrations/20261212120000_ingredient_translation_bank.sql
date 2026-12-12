-- PIN-205: a bank of ingredient translations, learned from the Hub's translated recipes.
--
-- About half the ingredient lines on the Hub use a name other recipes use too, and the model words some of them
-- differently each time. The bank holds how a name is usually translated, and the translator gets the matches for a
-- recipe as hints ("usual" names in translateRecipe.ts). It never replaces the model's answer.
--
-- * Keyed by the source name, its language, the target language and the amount's form, because the words change with
--   the amount: "2 зубчика чеснока", "3 яйца" and "5 яиц", "שן שום כתושה" and "2 שיני שום כתושות".
-- * An entry is used once three Hub recipes have the same translation and at least half of those with that name agree,
--   or once an admin has approved it. An admin can also reject one. Reviewed rows are never changed by the refresh.
-- * Rebuilt every night from recipe_card_translations. Hub recipes are public; no cook's own recipe is read.
--
-- Expand only: a new table and functions. The translator works without them.

create table if not exists public.ingredient_translation_bank (
  source_language text not null,
  source_name text not null,
  amount_form text not null,
  language_code text not null check (language_code in ('en', 'he', 'ar', 'ru', 'es')),
  target_name text not null check (char_length(btrim(target_name)) > 0),
  times integer not null default 0 check (times >= 0),
  seen integer not null default 0 check (seen >= times),
  review text check (review in ('approved', 'rejected')),
  updated_at timestamptz not null default now(),
  primary key (source_language, source_name, amount_form, language_code)
);

comment on table public.ingredient_translation_bank is
  'PIN-205: how an ingredient name is usually translated, from Hub recipes. Hints for the translator, never shown as is.';
comment on column public.ingredient_translation_bank.amount_form is
  'What the name follows (ingredient_amount_form): "measured", a count ("3-4"), a count and unit ("2 cloves"), or "0 …" for no amount.';
comment on column public.ingredient_translation_bank.times is 'Hub recipes with this translation.';
comment on column public.ingredient_translation_bank.seen is 'Hub recipes with this name and form, however translated.';
comment on column public.ingredient_translation_bank.review is
  'Set by an admin: approved is always used, rejected never. Null: used once repeated enough. Reviewed rows are kept as they are.';

alter table public.ingredient_translation_bank enable row level security;
-- No policies: only the functions below (service role) and the dashboard touch it.
revoke all on public.ingredient_translation_bank from anon, authenticated;

-- ── The key ─────────────────────────────────────────────────────────────────
-- Both the refresh and the lookup go through these two, so they can't disagree.

create or replace function public.ingredient_bank_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(lower(translate(coalesce(p_name, ''), '׳`´’‘״“”', '''''''''''"""')), '\s+', ' ', 'g'));
$$;

-- After a weight, a cup or a spoon the name is the same whatever the number. After a count, or a unit that is itself
-- a word of the dish ("cloves", "large"), it depends on both.
create or replace function public.ingredient_amount_form(p_quantity numeric, p_unit text)
returns text
language sql
immutable
set search_path = ''
as $$
  with cleaned as (
    select coalesce(p_quantity, 0) as quantity, public.ingredient_bank_name(p_unit) as unit
  ),
  read as (
    select quantity,
      case when unit in ('unit', 'units', 'pc', 'pcs', 'piece', 'pieces', 'each', 'whole', 'item', 'items', 'count',
                         'יחידה', 'יחידות', 'adet', 'шт', 'шт.', 'unidad', 'unidades', 'حبة', 'حبات')
        then '' else unit end as unit
    from cleaned
  )
  select case
    when quantity <= 0 then btrim('0 ' || unit)
    when unit in (
      'tsp', 'tsp.', 'tsps', 'teaspoon', 'teaspoons', 'tbsp', 'tbsp.', 'tbsps', 'tbs', 'tbls', 'tablespoon', 'tablespoons',
      'cup', 'cups', 'c', 'c.', 'g', 'gr', 'gram', 'grams', 'kg', 'ml', 'l', 'liter', 'liters', 'litre', 'litres',
      'oz', 'oz.', 'ounce', 'ounces', 'lb', 'lbs', 'pound', 'pounds',
      'גרם', 'ק"ג', 'מ"ל', 'ליטר', 'כפית', 'כפיות', 'כף', 'כפות', 'כוס', 'כוסות',
      'г', 'кг', 'мл', 'л', 'стакан', 'стакана', 'стаканов', 'ст. л.', 'ч. л.',
      'غ', 'كغ', 'مل', 'كوب', 'أكواب', 'ملعقة كبيرة', 'ملاعق كبيرة', 'ملعقة صغيرة', 'ملاعق صغيرة',
      'cucharada', 'cucharadas', 'cucharadita', 'cucharaditas', 'cda', 'cdas', 'cdta', 'cdtas', 'taza', 'tazas'
    ) then 'measured'
    else btrim(
      case
        when quantity <> trunc(quantity) then 'part'
        when quantity = 1 then '1'
        when quantity = 2 then '2'
        when quantity <= 4 then '3-4'
        when quantity <= 10 then '5-10'
        else '11+'
      end || ' ' || unit)
  end
  from read;
$$;

revoke all on function public.ingredient_bank_name(text) from public, anon, authenticated;
revoke all on function public.ingredient_amount_form(numeric, text) from public, anon, authenticated;
grant execute on function public.ingredient_bank_name(text) to service_role;
grant execute on function public.ingredient_amount_form(numeric, text) to service_role;

-- ── The refresh ─────────────────────────────────────────────────────────────
-- Counts Hub recipes, not lines. A translation keeps its card's ingredients in order, so line n is line n; one of
-- another length or with another amount on a line is left out. Keeps names seen translated the same way twice, so
-- an admin can approve one early. Returns the rows in the bank.
--
-- Russian names with no amount are left out: translations made before PIN-205 put them in the case that follows an
-- amount ("соли" for "соль"), and there are enough of those to outvote the right ones for good.
create or replace function public.refresh_ingredient_translation_bank()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  -- One refresh at a time.
  perform pg_advisory_xact_lock(hashtext('refresh_ingredient_translation_bank'));

  create temp table if not exists ingredient_bank_next on commit drop as
    select source_language, source_name, amount_form, language_code, target_name, times, seen
    from public.ingredient_translation_bank with no data;
  truncate ingredient_bank_next;

  insert into ingredient_bank_next
  with pairs as (
    select c.id as card_id, c.source_language, t.language_code,
      public.ingredient_bank_name(s.value ->> 'name') as source_name,
      public.ingredient_amount_form((s.value ->> 'quantity')::numeric, s.value ->> 'unit') as amount_form,
      btrim(o.value ->> 'name') as target_name
    from public.recipe_card_translations t
    join public.recipe_cards c on c.id = t.card_id
    cross join lateral jsonb_array_elements(c.ingredients) with ordinality as s(value, position)
    join lateral jsonb_array_elements(t.ingredients) with ordinality as o(value, position) on o.position = s.position
    where c.hidden_at is null
      and c.source_language is not null
      and c.source_language <> t.language_code
      and jsonb_typeof(c.ingredients) = 'array'
      and jsonb_typeof(t.ingredients) = 'array'
      and jsonb_array_length(c.ingredients) = jsonb_array_length(t.ingredients)
      and jsonb_typeof(s.value -> 'quantity') = 'number'
      and s.value -> 'quantity' = o.value -> 'quantity'
  ),
  counted as (
    select source_language, source_name, amount_form, language_code, target_name,
      count(distinct card_id)::integer as times
    from pairs
    where source_name <> '' and target_name <> ''
      and not (language_code = 'ru' and amount_form like '0%')
    group by 1, 2, 3, 4, 5
  ),
  ranked as (
    select *,
      sum(times) over name_form as seen,
      row_number() over (partition by source_language, source_name, amount_form, language_code
                         order by times desc, target_name) as place
    from counted
    window name_form as (partition by source_language, source_name, amount_form, language_code)
  )
  select source_language, source_name, amount_form, language_code, target_name, times, seen
  from ranked
  where place = 1 and times >= 2;

  delete from public.ingredient_translation_bank where review is null;
  insert into public.ingredient_translation_bank
    (source_language, source_name, amount_form, language_code, target_name, times, seen)
  select source_language, source_name, amount_form, language_code, target_name, times, seen
  from ingredient_bank_next
  on conflict (source_language, source_name, amount_form, language_code) do nothing;

  select count(*) into v_rows from public.ingredient_translation_bank;
  return v_rows;
end;
$$;

revoke all on function public.refresh_ingredient_translation_bank() from public, anon, authenticated;
grant execute on function public.refresh_ingredient_translation_bank() to service_role;

-- ── The lookup ──────────────────────────────────────────────────────────────
-- The usual names for one recipe's ingredients ([{ name, quantity, unit }]): the line's place, from 0, and the name.
create or replace function public.usual_ingredient_names(p_source_language text, p_language text, p_ingredients jsonb)
returns table (line integer, usual_name text)
language sql
stable
security definer
set search_path = public
as $$
  select (s.position - 1)::integer, b.target_name
  from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end)
    with ordinality as s(value, position)
  join public.ingredient_translation_bank b
    on b.source_language = p_source_language
    and b.language_code = p_language
    and b.source_name = public.ingredient_bank_name(s.value ->> 'name')
    and b.amount_form = public.ingredient_amount_form((s.value ->> 'quantity')::numeric, s.value ->> 'unit')
  where b.review = 'approved'
    or (b.review is null and b.times >= 3 and b.times * 2 >= b.seen)
  order by s.position;
$$;

revoke all on function public.usual_ingredient_names(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.usual_ingredient_names(text, text, jsonb) to service_role;

-- ── First fill ──────────────────────────────────────────────────────────────
-- Entries that repeat but are wrong, found when the bank was checked before it shipped (12 Dec 2026): another
-- ingredient (brewer's yeast for nutritional yeast, tomato paste for puree), or a size the unit already says.
insert into public.ingredient_translation_bank
  (source_language, source_name, amount_form, language_code, target_name, review)
values
  ('en', 'nutritional yeast', 'measured', 'he', 'שמרי בירה', 'rejected'),
  ('en', 'tomato puree', 'measured', 'ar', 'معجون طماطم', 'rejected'),
  ('en', 'eggs', '2 large', 'he', 'ביצים גדולות', 'rejected'),
  ('en', 'large eggs', '2 large', 'he', 'ביצים גדולות', 'rejected'),
  ('en', 'eggs', '2 large', 'es', 'huevos grandes', 'rejected'),
  ('en', 'large eggs', '2 large', 'es', 'huevos grandes', 'rejected'),
  ('en', 'onion', '1 medium', 'he', 'בצל בינוני', 'rejected'),
  ('en', 'yellow onion, chopped', '1', 'ar', 'بصل مفروم', 'rejected'),
  ('en', 'yellow onion, chopped', '1', 'es', 'cebolla picada', 'rejected')
on conflict (source_language, source_name, amount_form, language_code) do nothing;

select public.refresh_ingredient_translation_bank();

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-refresh-ingredient-bank') then
    perform cron.unschedule('pinch-refresh-ingredient-bank');
  end if;
  perform cron.schedule(
    'pinch-refresh-ingredient-bank',
    '35 2 * * *',
    $job$ select public.refresh_ingredient_translation_bank(); $job$
  );
end;
$schedule$;
