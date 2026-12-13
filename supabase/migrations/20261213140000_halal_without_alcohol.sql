-- Takes the halal label off recipes with wine, beer or another drink with alcohol in them. The diets check let one
-- through (white wine in a chicken scampi, December 2026); recipeDiets.ts now looks at the ingredient names itself.
--
-- The label is only taken away, never added, so running this again changes nothing. updated_at stays: the recipes
-- didn't change. The words match ALCOHOL and NOT_ALCOHOL in recipeDiets.ts.

create function pg_temp.has_alcohol(p_ingredients jsonb)
returns boolean
language sql
immutable
as $$
  select exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end) as item
    where item ->> 'name' ~* '\m(wine|beer|lager|stout|rum|vodka|whisk(e?y|ies)|bourbon|brandy|cognac|sherry|marsala|prosecco|champagne|liqueur|mirin|sake|tequila|vino|cerveza|ron|יין|בירה|וודקה|רום|ברנדי|ליקר|вин[оа]|пив[оа]|водк[аи]|коньяка?|ром|نبيذ|بيرة)\M'
      and item ->> 'name' !~* '(vinegar|vinagre|non[- ]?alcoholic|alcohol[- ]free|sin alcohol|(ginger|root) beer|extract|flavou?r|essence|yeast|levadura|חומץ|ללא אלכוהול|תמצית|שמרי|уксус|безалкогол|экстракт|дрожж|خل|بدون كحول|خميرة)'
  );
$$;

update public.recipe_cards
set diets = array_remove(diets, 'halal')
where 'halal' = any (diets) and pg_temp.has_alcohol(ingredients);

update public.recipes
set diets = array_remove(diets, 'halal')
where 'halal' = any (diets) and pg_temp.has_alcohol(ingredients);

drop function pg_temp.has_alcohol(jsonb);
