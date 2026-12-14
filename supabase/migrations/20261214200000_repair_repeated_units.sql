-- Repairs ingredients whose unit only repeats the name: "2 eggs eggs", "1 large large onion", "4 cloves garlic cloves".
-- The public page writes amount, unit, name, so the word showed twice. The rule is the one new imports and
-- translations follow (withoutRepeatedUnit in supabase/functions/_shared/recipes/repeatedUnit.ts):
--   * a counted thing has no unit: 2 + "eggs";
--   * a real unit leaves the name: 4 cloves + "garlic, minced";
--   * the juice or zest of a fruit still says so: 1 + "lemon, juice".
-- Recipes typed in by hand are left alone.
--
-- Covers saved recipes (and the original kept beside an adapted one), Hub cards, and their translations. No row is
-- added or removed. Triggers clear a recipe's diets and courses when a name changes, and a card's translations when
-- an ingredient does; both are put back, since the ingredient is the same.
-- The helpers have names of their own: a replay runs every migration in one session, where temporary functions stay.

create function pg_temp.repeat_words(p_text text) returns text[] language sql immutable as $$
  select coalesce(array_agg(w order by o), '{}')
  from regexp_split_to_table(lower(p_text), '[]\s,;:.()[/|&+!?%*"''’‘“”„״׳…–—-]+') with ordinality as t(w, o) where w <> '';
$$;

-- "eggs" and "egg", "tomatoes" and "tomato", "berries" and "berry" are the same word.
create function pg_temp.repeat_stem(p_word text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(p_word,
    '([a-z]{2})ies$', '\1y'), '(o|ch|sh|x)es$', '\1'), '([a-z]{2}[^s])s$', '\1');
$$;

-- Every word of the unit is in the name, in the same order.
create function pg_temp.repeat_in_name(p_unit text, p_name text) returns boolean language plpgsql immutable as $$
declare
  unit_words text[] := pg_temp.repeat_words(p_unit);
  word text;
  matched int := 0;
begin
  if cardinality(unit_words) = 0 then
    return false;
  end if;
  foreach word in array pg_temp.repeat_words(
    case when p_unit like '%(%' then p_name else regexp_replace(p_name, '\([^)]*\)?', ' ', 'g') end) loop
    if matched < cardinality(unit_words) and pg_temp.repeat_stem(word) = pg_temp.repeat_stem(unit_words[matched + 1]) then
      matched := matched + 1;
    end if;
  end loop;
  return matched = cardinality(unit_words);
end;
$$;

-- 'measure' (a weight, a volume, "to taste"), 'container' (a clove, a slice, a can), or null for any other word.
-- The words of UNIT_MAP and ALIASES in supabase/functions/_shared/recipes/culinaryUnits.ts.
create function pg_temp.repeat_unit_kind(p_unit text) returns text language sql immutable as $$
  select case
    when u in (
      'a gusto', 'al gusto', 'au goût', 'c', 'c à c', 'c à café', 'c à s', 'c à soupe', 'cac', 'cas', 'cda',
      'cdas', 'cdta', 'cdtas', 'cucharada', 'cucharadas', 'cucharadita', 'cucharaditas', 'cuillère à café',
      'cuillère à soupe', 'cuillères à café', 'cuillères à soupe', 'cup', 'cups', 'càc', 'càs', 'el',
      'esslöffel', 'fl oz', 'for deep frying', 'for deep-frying', 'for frying', 'for garnish', 'for serving',
      'g', 'gr', 'gram', 'grams', 'handful', 'handfuls', 'handvoll', 'kg', 'kilogram', 'kilograms', 'l',
      'lb', 'lbs', 'liter', 'liters', 'litre', 'litres', 'milliliter', 'milliliters', 'millilitre',
      'millilitres', 'ml', 'nach geschmack', 'ounce', 'ounces', 'oz', 'para freír', 'para servir', 'pinch',
      'pinches', 'pincée', 'pincées', 'pizca', 'pizcas', 'poignée', 'poignées', 'pound', 'pounds',
      'pour la friture', 'pour servir', 'prise', 'prisen', 'puñado', 'puñados', 'selon le goût',
      'su bardağı', 't', 'tablespoon', 'tablespoons', 'tasse', 'tassen', 'tasses', 'tatlı kaşığı', 'taza',
      'tazas', 'tbsp', 'tbsps', 'teaspoon', 'teaspoons', 'teelöffel', 'tl', 'to serve', 'to taste', 'tsp',
      'tsps', 'tutam', 'yemek kaşığı', 'zum braten', 'zum servieren', 'à discrétion', 'çay kaşığı', 'çimdik',
      'г', 'горстей', 'горсти', 'горсть', 'для жарки', 'для подачи', 'кг', 'л', 'мл', 'по вкусу', 'ст л',
      'стакан', 'стакана', 'стаканов', 'столовая ложка', 'столовой ложки', 'столовые ложки',
      'столовых ложек', 'унции', 'унций', 'унция', 'фунт', 'фунта', 'фунтов', 'ч л', 'чайная ложка',
      'чайной ложки', 'чайные ложки', 'чайных ложек', 'щепотка', 'щепотки', 'щепоток', 'אונקיה', 'אונקיות',
      'גרם', 'חופן', 'חופנים', 'כוס', 'כוסות', 'כף', 'כפות', 'כפיות', 'כפית', 'להגשה', 'לטיגון', 'ליברה',
      'ליברות', 'ליטר', 'לפי הטעם', 'לפי טעם', 'מ״ל', 'קורט', 'קמצוץ', 'קמצוצים', 'ק״ג', 'أرطال', 'أكواب',
      'أونصات', 'أونصة', 'حسب الذوق', 'حسب الرغبة', 'حفنات', 'حفنة', 'رشات', 'رشة', 'رطل', 'غ', 'كغ', 'كوب',
      'لتر', 'للتقديم', 'للقلي', 'مل', 'ملاعق صغيرة', 'ملاعق كبيرة', 'ملعقة صغيرة', 'ملعقة كبيرة'
    ) then 'measure'
    when u in (
      'barra', 'barras', 'botte', 'bottes', 'boîte', 'boîtes', 'bunch', 'bunches', 'bund', 'can', 'cans',
      'clove', 'cloves', 'diente', 'dientes', 'diş', 'dose', 'dosen', 'envelope', 'gousse', 'gousses',
      'lata', 'latas', 'manojo', 'manojos', 'pack', 'package', 'packages', 'packet', 'packets', 'packs',
      'packung', 'packungen', 'paket', 'paquet', 'paquete', 'paquetes', 'paquets', 'pkt', 'plaquette',
      'plaquettes', 'päckchen', 'rebanada', 'rebanadas', 'sachet', 'sachets', 'scheibe', 'scheiben', 'slice',
      'slices', 'sobre', 'sobres', 'stange', 'stangen', 'stick', 'sticks', 'tranche', 'tranches', 'zehe',
      'zehen', 'банка', 'банки', 'банок', 'зубчик', 'зубчика', 'зубчиков', 'ломтик', 'ломтика', 'ломтиков',
      'пакетик', 'пакетика', 'пакетиков', 'палочек', 'палочка', 'палочки', 'пачек', 'пачка', 'пачки',
      'пучка', 'пучков', 'пучок', 'упаковка', 'упаковки', 'упаковок', 'אריזה', 'אריזות', 'מקל', 'מקלות',
      'פרוסה', 'פרוסות', 'צרור', 'צרורות', 'קופסאות', 'קופסה', 'שיני', 'שיניים', 'שן', 'שקיות', 'שקית',
      'أكياس', 'حزم', 'حزمة', 'شرائح', 'شريحة', 'عبوات', 'عبوة', 'عصا', 'عصي', 'علب', 'علبة', 'فص', 'فصوص',
      'كيس'
    ) then 'container'
  end
  from (select regexp_replace(replace(lower(btrim(p_unit)), '.', ''), '\s+', ' ', 'g') as u) t;
$$;

create function pg_temp.repeat_taken_from(p_words text[]) returns boolean language sql immutable as $$
  select coalesce(bool_or(w ~ ('^(juice|zest|peel|rind|slices?|wedges?|segments?|rings?|halves|strips?|jugo|zumo|ralladura|'
    || 'c[aá]scara|piel|rodajas?|jus|zestes?|écorce|saft|schale|abrieb|מיץ|גריד.*|קליפ.*|פרוס(ות|ת)|פלח(י|ים)?|'
    || 'сок.*|цедр.*|кожур.*|عصير|برش|بشر|قشر.*|شرائح)$')), false)
  from unnest(p_words) as w;
$$;

-- A converted amount without the repeated word. A measure (300 g) stays.
create function pg_temp.repeat_side(p_row jsonb, p_key text, p_name text) returns jsonb language sql immutable as $$
  select case when jsonb_typeof(p_row #> array[p_key, 'unit']) = 'string'
                and pg_temp.repeat_unit_kind(p_row #>> array[p_key, 'unit']) is distinct from 'measure'
                and pg_temp.repeat_in_name(p_row #>> array[p_key, 'unit'], p_name)
              then jsonb_set(p_row, array[p_key, 'unit'], '""') else p_row end;
$$;

create function pg_temp.repeat_row(p_row jsonb) returns jsonb language plpgsql immutable as $$
declare
  unit text := btrim(coalesce(p_row ->> 'unit', ''));
  name text := btrim(coalesce(p_row ->> 'name', ''));
  kind text;
  head text;
  notes text;
  words text[];
  kept text;
begin
  if jsonb_typeof(p_row) <> 'object' or jsonb_typeof(p_row -> 'quantity') is distinct from 'number'
     or jsonb_typeof(p_row -> 'unit') is distinct from 'string' or jsonb_typeof(p_row -> 'name') is distinct from 'string'
     or unit = '' or (p_row ->> 'quantity')::numeric <= 0 then
    return p_row;
  end if;
  kind := pg_temp.repeat_unit_kind(unit);
  if kind = 'measure' or not pg_temp.repeat_in_name(unit, name) then
    return p_row;
  end if;
  head := btrim(substring(name from '^[^,(]*'));
  notes := btrim(substr(name, char_length(head) + 1));

  -- "1 can" + "chickpeas, drained, 15-oz can": the can in the notes says which one.
  if kind = 'container' and not pg_temp.repeat_in_name(unit, head) then
    return p_row;
  end if;

  -- "garlic cloves, minced" counted in cloves is "garlic, minced"; "cans of coconut milk" is "coconut milk".
  if kind = 'container' and cardinality(pg_temp.repeat_words(head)) > 1 then
    words := regexp_split_to_array(head, '\s+');
    if pg_temp.repeat_stem(lower(words[cardinality(words)])) = pg_temp.repeat_stem(lower(unit)) then
      kept := array_to_string(words[1:cardinality(words) - 1], ' ');
      if kept ~ '(^|\s)\S{1,2}$' then
        return p_row;
      end if;
    elsif pg_temp.repeat_stem(lower(words[1])) = pg_temp.repeat_stem(lower(unit)) then
      kept := regexp_replace(array_to_string(words[2:], ' '), '^((of|de|del|di|du|des)\s+|d[''’])', '', 'i');
    else
      return p_row;
    end if;
    return p_row || jsonb_build_object('name', kept || case when notes like '(%' then ' ' else '' end || notes);
  end if;

  kept := name;
  if pg_temp.repeat_taken_from(pg_temp.repeat_words(head)) and not pg_temp.repeat_taken_from(pg_temp.repeat_words(unit)) then
    -- "1 lemon" + "lemon juice" becomes "1 lemon, juice". In another order ("jus de citron") it stays as written.
    if coalesce(pg_temp.repeat_unit_kind(p_row #>> '{metric,unit}') = 'measure', false)
       or coalesce(pg_temp.repeat_unit_kind(p_row #>> '{spoons,unit}') = 'measure', false)
       or not starts_with(lower(head), lower(unit) || ' ')
       or not pg_temp.repeat_taken_from((pg_temp.repeat_words(substr(head, char_length(unit) + 1)))[1:1]) then
      return p_row;
    end if;
    kept := left(head, char_length(unit)) || ', ' || btrim(substr(name, char_length(unit) + 1));
  end if;
  return pg_temp.repeat_side(pg_temp.repeat_side(p_row, 'metric', name), 'spoons', name)
    || jsonb_build_object('name', kept, 'unit', '');
end;
$$;

create function pg_temp.repeat_rows(p_ingredients jsonb) returns jsonb language sql immutable as $$
  select case when jsonb_typeof(p_ingredients) = 'array' then
    (select coalesce(jsonb_agg(pg_temp.repeat_row(i) order by o), '[]'::jsonb)
     from jsonb_array_elements(p_ingredients) with ordinality as t(i, o))
  else p_ingredients end;
$$;

-- ── Saved recipes ──────────────────────────────────────────────────────────
create temp table repeat_recipes on commit drop as
select id, diets, courses, ingredients, original
from (
  select r.id, r.diets, r.courses, pg_temp.repeat_rows(r.ingredients) as ingredients, r.ingredients as before,
         pg_temp.repeat_rows(r.kitchen_original -> 'ingredients') as original,
         r.kitchen_original -> 'ingredients' as original_before
  from public.recipes r
  where r.extraction_source is distinct from 'manual'
) all_rows
where ingredients is distinct from before or original is distinct from original_before;

update public.recipes r
set ingredients = f.ingredients,
    kitchen_original = case when f.original is null then r.kitchen_original
                            else jsonb_set(r.kitchen_original, '{ingredients}', f.original) end
from repeat_recipes f where f.id = r.id;

update public.recipes r set diets = f.diets, courses = f.courses
from repeat_recipes f
where f.id = r.id and (r.diets is distinct from f.diets or r.courses is distinct from f.courses);

-- A translation can repeat a word its recipe doesn't, so every one is checked.
update public.recipe_translations t set ingredients = f.ingredients
from (select x.recipe_id, x.language_code, pg_temp.repeat_rows(x.ingredients) as ingredients
      from public.recipe_translations x join public.recipes r on r.id = x.recipe_id
      where r.extraction_source is distinct from 'manual') f
where f.recipe_id = t.recipe_id and f.language_code = t.language_code and t.ingredients is distinct from f.ingredients;

-- ── Hub cards ──────────────────────────────────────────────────────────────
create temp table repeat_cards on commit drop as
select id, ingredients
from (select c.id, c.ingredients as before, pg_temp.repeat_rows(c.ingredients) as ingredients from public.recipe_cards c) all_rows
where ingredients is distinct from before;

-- Copied before the update, whose trigger deletes them.
create temp table repeat_card_translations on commit drop as
select t.* from public.recipe_card_translations t join repeat_cards f on f.id = t.card_id;

update public.recipe_cards c set ingredients = f.ingredients from repeat_cards f where f.id = c.id;

insert into public.recipe_card_translations
  (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
select card_id, language_code, title, ingredients, instructions, translation_version, created_at
from repeat_card_translations
on conflict (card_id, language_code) do update
  set title = excluded.title, ingredients = excluded.ingredients, instructions = excluded.instructions,
      translation_version = excluded.translation_version, created_at = excluded.created_at;

update public.recipe_card_translations t set ingredients = f.ingredients
from (select card_id, language_code, pg_temp.repeat_rows(ingredients) as ingredients
      from public.recipe_card_translations) f
where f.card_id = t.card_id and f.language_code = t.language_code and t.ingredients is distinct from f.ingredients;
