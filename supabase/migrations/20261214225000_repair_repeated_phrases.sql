-- Repairs the ingredients 20261214200000 left: a longer unit that says the name again, like "1 medium onion onion,
-- chopped", "2 chicken breasts (140g each) chicken breasts" or "1 juice of 1 lime lime juice". New imports follow
-- withoutRepeatedUnit (supabase/functions/_shared/recipes/repeatedUnit.ts). Saved ones are repaired from a list of
-- the lines found on 14 December 2026, each with its new unit and name, read one by one.
-- Recipes typed in by hand are left alone.
--
-- It also fixes translations that kept an English word in a converted amount ("2 eggs" beside "ביצים"): where the
-- recipe's own amount has no unit, its translation has none either.
--
-- Triggers clear a recipe's diets and courses when a name changes, and a card's translations when an ingredient does;
-- both are put back, since the ingredient is the same.

-- quantity (null: any), unit, name, metric unit, spoons unit, then the new unit, name, metric unit and spoons unit.
create temp table phrase_list on commit drop as
select (r ->> 0)::numeric as quantity, r ->> 1 as unit, r ->> 2 as name, r ->> 3 as metric, r ->> 4 as spoons,
       r ->> 5 as new_unit, r ->> 6 as new_name, r ->> 7 as new_metric, r ->> 8 as new_spoons
from jsonb_array_elements($list$[
  [null, "Zitronen", "Abrieb von Bio-Zitronen", "", "", "", "Bio-Zitronen, Abrieb", "", ""],
  [null, "large Carrot", "Carrot, peeled and thinly sliced", "", "", "", "large Carrot, peeled and thinly sliced", "", ""],
  [null, "fillets (300g)", "Chicken Breast Fillets", "fillets", "fillets", "", "Chicken Breast Fillets (300g)", "", ""],
  [null, "juice of lemon", "Lemon juice", "", "", "", "lemon, juice", "", ""],
  [null, "lemon, juiced", "Lemon juice (for chicken)", "", "", "", "lemon, juiced (for chicken)", "", ""],
  [null, "lemon, juiced", "Lemon juice (for green beans)", "", "", "", "lemon, juiced (for green beans)", "", ""],
  [null, "medium", "Onion (medium)", "", "", "", "Onion (medium)", "", ""],
  [null, "320g sheet", "Puff pastry sheet (optional)", "g", "package", "", "Puff pastry sheet (320g) (optional)", "g", "package"],
  [null, "Zitrone", "Saft von Zitrone", "", "", "", "Zitrone, Saft", "", ""],
  [null, "320g sheets", "Shortcrust pastry sheets", "g", "package", "", "Shortcrust pastry sheets (320g)", "g", "package"],
  [null, "bananas (100g total)", "bananas", "", "", "", "bananas (100g total)", "", ""],
  [null, "big bananas", "bananas", "big bananas", "big bananas", "", "big bananas", "", ""],
  [null, "leaves, torn", "bay leaves", "", "", "", "bay leaves, torn", "", ""],
  [null, "black olives (8–10)", "black olives, pitted and halved", "black olives", "black olives", "", "black olives (8–10), pitted and halved", "", ""],
  [null, "boneless chuck roast, 2 to 3 lb", "boneless chuck roast", "lb", "boneless chuck roast", "", "boneless chuck roast, 2 to 3 lb", "lb", ""],
  [null, "breasts (6 oz each)", "boneless skinless chicken breasts", "breasts", "breasts", "", "boneless skinless chicken breasts (6 oz each)", "", ""],
  [null, "breasts (about 1 lb total)", "boneless, skinless chicken breasts", "g", "breasts", "", "boneless, skinless chicken breasts (about 1 lb total)", "g", ""],
  [null, "bunch of broccoli or 1 small head of cauliflower (about 1 pound)", "broccoli or cauliflower", "g", "bunch", "bunch", "broccoli or 1 small head of cauliflower (about 1 pound)", "g", "bunch"],
  [null, "fillets (3 oz. each)", "center-cut salmon fillets", "fillet", "fillet", "", "center-cut salmon fillets (3 oz. each)", "", ""],
  [null, "chalotas o media cebolla", "chalotas o cebolla", "", "", "", "chalotas o media cebolla", "", ""],
  [null, "chicken breasts (140g each)", "chicken breasts", "piece", "piece", "", "chicken breasts (140g each)", "piece", "piece"],
  [null, "chicken breasts (about 2 ½ pounds)", "chicken breasts, boneless, skinless", "g", "chicken breasts", "", "chicken breasts (about 2 ½ pounds), boneless, skinless", "g", ""],
  [null, "chicken stock cube per serving", "chicken stock cube", "package", "package", "", "chicken stock cube per serving", "package", "package"],
  [null, "chicken tenderloins or 2 chicken breasts", "chicken tenderloins or chicken breasts", "chicken tenderloins or 2 chicken breasts", "chicken tenderloins or 2 chicken breasts", "", "chicken tenderloins or 2 chicken breasts", "", ""],
  [null, "teaspoon or stick", "cinnamon or cinnamon stick", "g", "tsp", "teaspoon", "cinnamon, or 1 cinnamon stick", "g", "tsp"],
  [null, "crackers (any amount to cover a medium pan)", "club crackers or graham crackers", "cracker", "cracker", "", "club crackers or graham crackers (any amount to cover a medium pan)", "", ""],
  [null, "eggs (4–5)", "eggs", "", "", "", "eggs (4–5)", "", ""],
  [null, "eschalot or 1/4 small onion", "eschalot or small onion, halved lengthways and sliced", "", "", "", "eschalot or 1/4 small onion, halved lengthways and sliced", "", ""],
  [null, "lemons", "finely grated lemon zest", "lemons", "lemons", "", "lemons, finely grated zest", "", ""],
  [null, "lime", "finely grated zest and juice of lime", "lime", "lime", "", "lime, finely grated zest and juice", "", ""],
  [1, "orange and 1 lemon", "finely grated zest of 1 orange and 1 lemon (or 2 lemons or 2 oranges) (optional)", "orange and 1 lemon", "orange and 1 lemon", "", "orange and 1 lemon, finely grated zest (or 2 lemons or 2 oranges) (optional)", "", ""],
  [null, "large lemon", "finely grated zest of large lemon", "large lemon", "large lemon", "", "large lemon, finely grated zest", "", ""],
  [null, "large lemons", "finely grated zest of large lemons", "large lemons", "large lemons", "", "large lemons, finely grated zest", "", ""],
  [null, "tortillas (7-inch diameter)", "flour tortillas", "", "", "", "flour tortillas (7-inch diameter)", "", ""],
  [null, "pieces focaccia bread (or 4 slices sourdough)", "focaccia bread (or sourdough)", "pieces", "pieces", "pieces", "focaccia bread (or 4 slices sourdough)", "pieces", "pieces"],
  [null, "fresh garlic clove or 1/2 teaspoon dried garlic powder", "fresh garlic clove or dried garlic powder", "clove", "clove", "", "fresh garlic clove or 1/2 teaspoon dried garlic powder", "", ""],
  [null, "tablespoon fresh herbs or 1 teaspoon dried herbs", "fresh herbs or dried herbs", "tbsp", "tbsp", "tablespoon", "fresh herbs or 1 teaspoon dried herbs", "tbsp", "tbsp"],
  [null, "teaspoons fresh or 1/2 teaspoon dried", "fresh sage, finely chopped or dried sage", "g", "tsp", "teaspoons", "fresh sage, finely chopped, or 1/2 teaspoon dried sage", "g", "tsp"],
  [null, "small garlic clove", "garlic clove", "clove", "clove", "", "small garlic clove", "", ""],
  [null, "minced garlic cloves", "garlic cloves", "clove", "clove", "", "minced garlic cloves", "", ""],
  [null, "cloves", "garlic cloves minced", "clove", "clove", "", "garlic cloves minced", "", ""],
  [null, "cloves (minimum; source says 3-4)", "garlic cloves, minced", "clove", "clove", "cloves (minimum; source says 3-4)", "garlic, minced", "clove", "clove"],
  [null, "minced garlic cloves", "garlic cloves, minced", "clove", "clove", "", "garlic cloves, minced", "", ""],
  [null, "teaspoon (or 2 teaspoons ground coriander)", "ground cumin (or ground coriander)", "g", "tsp", "teaspoon", "ground cumin (or 2 teaspoons ground coriander)", "g", "tsp"],
  [null, "large jalapeño", "jalapeño, chopped", "", "", "", "large jalapeño, chopped", "", ""],
  [null, "limón", "jugo de limón", "", "", "", "limón, jugo", "", ""],
  [1, "small orange and 1 lemon", "juice of 1 small orange and 1 lemon (or 2 lemons or 2 small oranges)", "small orange and 1 lemon", "small orange and 1 lemon", "", "small orange and 1 lemon, juice (or 2 lemons or 2 small oranges)", "", ""],
  [0.5, "lemon", "juice of ½ lemon", "", "", "", "lemon, juice", "", ""],
  [null, "citron vert", "jus de citron vert", "", "", "", "citron vert, jus", "", ""],
  [null, "olives (recipe says 8-10)", "kalamata olives, roughly chopped and pitted, for garnish", "", "", "", "kalamata olives (recipe says 8-10), roughly chopped and pitted, for garnish", "", ""],
  [null, "cloves", "large cloves of garlic, minced", "clove", "clove", "", "large cloves of garlic, minced", "", ""],
  [null, "large pickles, halved", "large pickles", "", "", "", "large pickles, halved", "", ""],
  [null, "large (1 cup)", "large red bell pepper, finely diced", "g", "cup", "", "large red bell pepper (1 cup), finely diced", "g", "cup"],
  [null, "leek (or 4 green onions)", "leek, white and light green parts only, cleaned, sliced in half and then chopped (or green onions)", "", "", "", "leek (or 4 green onions), white and light green parts only, cleaned, sliced in half and then chopped", "", ""],
  [null, "medium leeks", "leeks, light green and white parts only, washed and sliced", "clove", "medium leeks", "", "medium leeks, light green and white parts only, washed and sliced", "clove", ""],
  [null, "lemon (about ¼ cup lemon juice)", "lemon juice", "ml", "cup", "lemon (about ¼ cup)", "lemon juice", "ml", "cup"],
  [null, "lemon, juiced", "lemon juice", "lemon", "lemon", "", "lemon, juiced", "", ""],
  [null, "lemons", "lemon juice", "", "", "", "lemons, juice", "", ""],
  [null, "whole lemon’s worth of", "lemon juice", null, null, "", "whole lemon, juice", null, null],
  [null, "lemon (or 3 tablespoons red wine vinegar)", "lemon juice (or red wine vinegar)", "lemon", "lemon", "", "lemon, juice (or 3 tablespoons red wine vinegar)", "", ""],
  [null, "medium lemon (or 1 tsp amchur)", "lemon, to serve (or amchur)", "", "", "", "medium lemon (or 1 tsp amchur), to serve", "", ""],
  [1, "ralladura de una lima", "lima", "", "", "", "lima, ralladura", "", ""],
  [null, "whole lime", "lime", "", "", "", "whole lime", "", ""],
  [1, "juice of 1 lime", "lime juice", "", "", "", "lime, juice", "", ""],
  [null, "tbsp (juice of 1/2 lime)", "lime juice", "ml", "tbsp", "tbsp", "lime juice (from 1/2 lime)", "ml", "tbsp"],
  [1, "zest of one lime", "lime zest", "", "", "", "lime, zest", "", ""],
  [null, "medium firm tofu (13.5 oz)", "medium firm tofu", "package", "package", "", "medium firm tofu (13.5 oz)", "package", "package"],
  [null, "tablespoon olive oil or 1/4 cup water/broth", "olive oil or water/broth", "ml", "tbsp", "tablespoon", "olive oil or 1/4 cup water/broth", "ml", "tbsp"],
  [null, "onion, chopped", "onion", "", "", "", "onion, chopped", "", ""],
  [null, "small onion", "onion", "", "", "", "small onion", "", ""],
  [null, "medium onion", "onion, chopped", "", "", "", "medium onion, chopped", "", ""],
  [null, "medium onion", "onion, medium, finely chopped", "medium onion", "medium onion", "", "onion, medium, finely chopped", "", ""],
  [null, "whole olives", "pitted Kalamata olives", "whole", "whole", "", "whole pitted Kalamata olives", "", ""],
  [null, "limón", "ralladura de limón", "slice", "slice", "", "limón, ralladura", "slice", "slice"],
  [null, "limón", "ralladura de limón", "lemon", "lemon", "", "limón, ralladura", "lemon", "lemon"],
  [null, "limón", "ralladura y zumo de limón", "", "", "", "limón, ralladura y zumo", "", ""],
  [null, "cutlets (1.5 lbs)", "raw chicken cutlets", "cutlets", "cutlets", "", "raw chicken cutlets (1.5 lbs)", "", ""],
  [null, "whole rotisserie-baked chicken", "rotisserie-baked chicken, meat removed, no skin", "package", "package", "", "whole rotisserie-baked chicken, meat removed, no skin", "package", "package"],
  [null, "galletas (las necesarias para cubrir un molde mediano)", "saladas tipo Club o galletas Graham", "cracker", "cracker", "", "saladas tipo Club o galletas Graham (las necesarias para cubrir un molde mediano)", "cracker", "cracker"],
  [null, "5-oz portions", "salmon portions", "5-oz portions", "5-oz portions", "", "salmon portions (5-oz)", "", ""],
  [null, "saltine crackers (1 package)", "saltine crackers", "", "", "", "saltine crackers (1 package)", "", ""],
  [null, "steaks (about 6 oz each)", "sirloin steaks", "steaks", "steaks", "", "sirloin steaks (about 6 oz each)", "", ""],
  [null, "bunch", "small bunch Chinese broccoli (gai lan), cut into 5 cm / 2\" lengths, leaves separated from stem (Note", "bunch", "bunch", "", "small bunch Chinese broccoli (gai lan), cut into 5 cm / 2\" lengths, leaves separated from stem (Note", "", ""],
  [null, "small red onion or 2 shallots", "small red onion or shallots, finely chopped", "", "", "", "small red onion or 2 shallots, finely chopped", "", ""],
  [null, "a sweet potato", "sweet potato", "", "", "", "sweet potato", "", ""],
  [null, "small sweet potato", "sweet potato", "", "", "", "small sweet potato", "", ""],
  [null, "sweet potato (about 3 cups)", "sweet potato, cubed", "cup", "cup", "", "sweet potato (about 3 cups), cubed", "cup", "cup"],
  [null, "slices", "thick slices day-old Italian or French bread", "slice", "slice", "", "thick slices day-old Italian or French bread", "", ""],
  [null, "medium tomato", "tomato, medium, finely chopped", "medium tomato", "medium tomato", "", "tomato, medium, finely chopped", "", ""],
  [null, "cups / 300 grams or 4 to 5 medium-sized tomatoes", "tomatoes, diced", "g", "cup", "cups", "tomatoes, diced (300 grams, or 4 to 5 medium-sized tomatoes)", "g", "cup"],
  [null, "medium tomatoes", "tomatoes, diced", "", "", "", "medium tomatoes, diced", "", ""],
  [null, "tomatoes (minimum; 3–5)", "tomatoes, peeled and blended", "", "", "", "tomatoes (minimum; 3–5), peeled and blended", "", ""],
  [null, "small turnip", "turnip", "", "", "", "small turnip", "", ""],
  [null, "6-8 oz fillets", "white fish fillets, 6–8 oz each", "package", "package", "", "white fish fillets, 6–8 oz each", "package", "package"],
  [null, "white diced onion", "white onion, diced", "g", "cup", "", "white onion, diced", "g", "cup"],
  [null, "whole branzino (about 1 to 1 ½ pounds each) (cleaned and scaled)", "whole branzino, cleaned and scaled", "", "", "", "whole branzino (about 1 to 1 ½ pounds each) (cleaned and scaled)", "", ""],
  [null, "lima", "zumo de lima", "lime", "lime", "", "lima, zumo", "lime", "lime"],
  [null, "limón", "zumo de limón", "lemon", "lemon", "", "limón, zumo", "lemon", "lemon"],
  [null, "limón", "zumo de limón", "", "", "", "limón, zumo", "", ""],
  [1, "limón", "zumo de limón, o 3 cucharadas de vinagre de vino tinto", "lemon", "lemon", "", "limón, zumo, o 3 cucharadas de vinagre de vino tinto", "lemon", "lemon"],
  [null, "лимон", "лимонного сока", "lemon", "lemon", "", "лимон, сок", "", ""],
  [null, "лимон", "лимонного сока", "", "", "", "лимон, сок", "", ""],
  [null, "лимон, выжатый", "лимонного сока", "lemon", "lemon", "", "лимон, выжатый", "", ""],
  [null, "лимона", "лимонного сока", "lemon", "lemon", "", "лимона, сок", "", ""],
  [null, "лимона", "лимонного сока", "", "", "", "лимона, сок", "", ""],
  [null, "лимона", "лимонной цедры", "lemon", "lemon", "", "лимона, цедра", "", ""],
  [null, "לימון", "גרידת לימון", "", "", "", "לימון, גרידה", "", ""],
  [null, "לימון", "גרידת לימון", "lemon", "lemon", "", "לימון, גרידה", "lemon", "lemon"],
  [null, "לימון", "גרידת לימון", "slice", "slice", "", "לימון, גרידה", "slice", "slice"],
  [null, "קליפה מגוררת של ליים אחד", "ליים", "", "", "", "קליפה מגוררת של ליים אחד", "", ""],
  [null, "קערת מים", "מים, לציפוי", "ml", "cup", "קערה", "מים, לציפוי", "ml", "cup"],
  [null, "לימון", "מיץ לימון", "", "", "", "לימון, מיץ", "", ""],
  [null, "לימון", "מיץ לימון", "lemon", "lemon", "", "לימון, מיץ", "lemon", "lemon"],
  [null, "לימון שלם", "מיץ לימון", "", "", "", "לימון שלם, מיץ", "", ""],
  [null, "לימון שלם", "מיץ לימון", null, null, "", "לימון שלם, מיץ", null, null],
  [null, "לימון (או 3 כפות חומץ יין אדום)", "מיץ לימון (או חומץ יין אדום)", "lemon", "lemon", "", "לימון, מיץ (או 3 כפות חומץ יין אדום)", "lemon", "lemon"],
  [null, "לימון", "מיץ מחצי לימון", "", "", "", "לימון, מיץ", "", ""],
  [null, "כפית גדושה", "פפריקה מתוקה גדושה למרינדה", "g", "tsp", "כפית גדושה", "פפריקה מתוקה למרינדה", "g", "tsp"],
  [null, "שיני שום", "שום כתוש לקציצות", "clove", "clove", "שיני", "שום כתוש לקציצות", "clove", "clove"],
  [null, "שן שום", "שום כתוש לרוטב", "clove", "clove", "שן", "שום כתוש לרוטב", "clove", "clove"],
  [null, "תפוחי אדמה (מינימום; 3–4)", "תפוחי אדמה", "", "", "", "תפוחי אדמה (מינימום; 3–4)", "", ""],
  [null, "ليمونة", "برش الليمون", "", "", "", "ليمونة، برش", "", ""],
  [null, "ليمونة", "برش الليمون", "lemon", "lemon", "", "ليمونة، برش", "", ""],
  [null, "ليمونة", "بشر الليمون", "", "", "", "ليمونة، بشر", "", ""],
  [null, "ليمونة", "بشر الليمون", "lemon", "lemon", "", "ليمونة، بشر", "", ""],
  [null, "ليمونة", "بشر الليمون", "slice", "slice", "", "ليمونة، بشر", "slice", "slice"],
  [null, "ليمونة", "بشر ليمون", "", "", "", "ليمونة، بشر", "", ""],
  [null, "ليمونة", "عصير الليمون", "lemon", "lemon", "", "ليمونة، عصير", "", ""],
  [null, "ليمونة", "عصير الليمون", "", "", "", "ليمونة، عصير", "", ""],
  [null, "ليمونة كبيرة", "عصير الليمون", "", "", "", "ليمونة كبيرة، عصير", "", ""],
  [null, "ليمونة صغيرة", "عصير ليمونة صغيرة", "", "", "", "ليمونة صغيرة, عصير", "", ""],
  [null, "ليمونة", "عصير ليمونة للدجاج", "", "", "", "ليمونة، عصير للدجاج", "", ""]
]$list$::jsonb) as r;

create function pg_temp.phrase_row(p_row jsonb) returns jsonb language plpgsql stable as $$
declare
  found_row record;
  result jsonb := p_row;
begin
  if jsonb_typeof(p_row) <> 'object' or jsonb_typeof(p_row -> 'quantity') is distinct from 'number'
     or (p_row ->> 'quantity')::numeric <= 0 then
    return p_row;
  end if;
  select * into found_row from phrase_list l
  where l.unit = p_row ->> 'unit' and l.name = p_row ->> 'name'
    and l.metric is not distinct from p_row #>> '{metric,unit}' and l.spoons is not distinct from p_row #>> '{spoons,unit}'
    and (l.quantity is null or l.quantity = (p_row ->> 'quantity')::numeric);
  if not found then
    return p_row;
  end if;
  result := result || jsonb_build_object('unit', found_row.new_unit, 'name', found_row.new_name);
  if found_row.metric is distinct from found_row.new_metric then
    result := jsonb_set(result, '{metric,unit}', to_jsonb(found_row.new_metric));
  end if;
  if found_row.spoons is distinct from found_row.new_spoons then
    result := jsonb_set(result, '{spoons,unit}', to_jsonb(found_row.new_spoons));
  end if;
  return result;
end;
$$;

create function pg_temp.phrase_rows(p_ingredients jsonb) returns jsonb language sql stable as $$
  select case when jsonb_typeof(p_ingredients) = 'array' then
    (select coalesce(jsonb_agg(pg_temp.phrase_row(i) order by o), '[]'::jsonb)
     from jsonb_array_elements(p_ingredients) with ordinality as t(i, o))
  else p_ingredients end;
$$;

-- A translated row whose converted amount has a unit where the recipe's own has none.
create function pg_temp.phrase_side(p_row jsonb, p_source jsonb, p_key text) returns jsonb language sql immutable as $$
  select case when p_source #>> array[p_key, 'unit'] = '' and p_row #>> array[p_key, 'unit'] <> ''
                and p_row #> array[p_key, 'quantity'] = p_source #> array[p_key, 'quantity']
              then jsonb_set(p_row, array[p_key, 'unit'], '""') else p_row end;
$$;

-- The translation's rows repaired. Compared with the recipe's only when both lists have the same rows.
create function pg_temp.phrase_translation(p_ingredients jsonb, p_source jsonb) returns jsonb language sql stable as $$
  select case
    when jsonb_typeof(p_ingredients) = 'array' and jsonb_typeof(p_source) = 'array'
         and jsonb_array_length(p_ingredients) = jsonb_array_length(p_source) then
      (select coalesce(jsonb_agg(
          case when i -> 'quantity' = p_source -> (o::int - 1) -> 'quantity' then
            pg_temp.phrase_side(pg_temp.phrase_side(i, p_source -> (o::int - 1), 'metric'), p_source -> (o::int - 1), 'spoons')
          else i end order by o), '[]'::jsonb)
       from jsonb_array_elements(pg_temp.phrase_rows(p_ingredients)) with ordinality as t(i, o))
    else pg_temp.phrase_rows(p_ingredients)
  end;
$$;

-- ── Saved recipes ──────────────────────────────────────────────────────────
create temp table phrase_recipes on commit drop as
select id, diets, courses, ingredients, original
from (
  select r.id, r.diets, r.courses, pg_temp.phrase_rows(r.ingredients) as ingredients, r.ingredients as before,
         pg_temp.phrase_rows(r.kitchen_original -> 'ingredients') as original,
         r.kitchen_original -> 'ingredients' as original_before
  from public.recipes r
  where r.extraction_source is distinct from 'manual'
) all_rows
where ingredients is distinct from before or original is distinct from original_before;

update public.recipes r
set ingredients = f.ingredients,
    kitchen_original = case when f.original is null then r.kitchen_original
                            else jsonb_set(r.kitchen_original, '{ingredients}', f.original) end
from phrase_recipes f where f.id = r.id;

update public.recipes r set diets = f.diets, courses = f.courses
from phrase_recipes f
where f.id = r.id and (r.diets is distinct from f.diets or r.courses is distinct from f.courses);

update public.recipe_translations t set ingredients = f.ingredients
from (select x.recipe_id, x.language_code, pg_temp.phrase_translation(x.ingredients, r.ingredients) as ingredients
      from public.recipe_translations x join public.recipes r on r.id = x.recipe_id
      where r.extraction_source is distinct from 'manual') f
where f.recipe_id = t.recipe_id and f.language_code = t.language_code and t.ingredients is distinct from f.ingredients;

-- ── Hub cards ──────────────────────────────────────────────────────────────
create temp table phrase_cards on commit drop as
select id, ingredients
from (select c.id, c.ingredients as before, pg_temp.phrase_rows(c.ingredients) as ingredients from public.recipe_cards c) all_rows
where ingredients is distinct from before;

-- Copied before the update, whose trigger deletes them.
create temp table phrase_card_translations on commit drop as
select t.* from public.recipe_card_translations t join phrase_cards f on f.id = t.card_id;

update public.recipe_cards c set ingredients = f.ingredients from phrase_cards f where f.id = c.id;

insert into public.recipe_card_translations
  (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
select card_id, language_code, title, ingredients, instructions, translation_version, created_at
from phrase_card_translations
on conflict (card_id, language_code) do update
  set title = excluded.title, ingredients = excluded.ingredients, instructions = excluded.instructions,
      translation_version = excluded.translation_version, created_at = excluded.created_at;

update public.recipe_card_translations t set ingredients = f.ingredients
from (select x.card_id, x.language_code, pg_temp.phrase_translation(x.ingredients, c.ingredients) as ingredients
      from public.recipe_card_translations x join public.recipe_cards c on c.id = x.card_id) f
where f.card_id = t.card_id and f.language_code = t.language_code and t.ingredients is distinct from f.ingredients;
