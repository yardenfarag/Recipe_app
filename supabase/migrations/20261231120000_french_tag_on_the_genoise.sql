-- "français" becomes "french" on one French recipe and its Hub card (31 Dec 2026).
--
-- A recipe in a language the app isn't in has English tags (Yarden, 30 Dec 2026). "La génoise japonaise parfaite pour
-- toutes tes bûches" got its tags before the filler was told the language outright (tagLanguage in
-- missingEstimates.ts): dessert, génoise, bûche, baked, français. The dish names stay; the cuisine word is put right.
--
-- No other saved recipe has this tag. Left alone if the cook has set the tags by hand since (locked_fields).

do $$
declare
  v_cards integer;
  v_recipes integer;
begin
  update public.recipe_cards
  set tags = array_replace(tags, 'français', 'french')
  where id = '4983e522-35e5-4872-bfcc-868737b8d342'
    and 'français' = any (tags)
    and not ('french' = any (tags));
  get diagnostics v_cards = row_count;

  update public.recipes
  set tags = array_replace(tags, 'français', 'french')
  where id = '3d6c2a24-e51f-4fae-a3c1-092ea6b747f2'
    and 'français' = any (tags)
    and not ('french' = any (tags))
    and not ('tags' = any (coalesce(locked_fields, '{}')));
  get diagnostics v_recipes = row_count;

  raise notice '"français" changed to "french": % Hub cards, % Library recipes', v_cards, v_recipes;
end;
$$;
