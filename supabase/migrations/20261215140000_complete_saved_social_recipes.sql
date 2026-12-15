-- PIN-231: seventeen saved copies of the recipes completed in 20261215130000_complete_social_hub_recipes.sql still stop
-- early. They get their Hub card's ingredients, steps and appliances too, and its cooking time where theirs is shorter
-- (it was estimated from the steps that were there).
--
-- Only a copy that still has, word for word, what the import saved (the md5 is of those words) and isn't marked as the
-- cook's own version. A copy changed in the meantime is left as it is, and so is the one saved cheesecake, whose text
-- was never the card's. Title, servings, calories, the cook's note and photo, and everything else stay.
--
-- First, the casserole's card: 20261215130000 had the cook taste the sauce with the half-cooked chicken in it. The
-- video salts the sauce before the chicken goes back, and so does the step now. backfill-checks and
-- backfill-translations fill that card again, and its one copy's translations.
--
-- The other copies take the cards' new translations, which are there already.

update public.recipe_cards
set instructions = jsonb_set(instructions, '{4,text}', to_jsonb($new$Stir in 1 1/3 cups chicken broth, 1 cup uncooked white rice, 1/2 cup sour cream, 1/4 cup heavy cream, 1 teaspoon Italian seasoning, 1 teaspoon poultry seasoning, and 1/2 teaspoon paprika. Taste and adjust the salt, then return the chicken to the pan.$new$::text)),
    updated_at = now()
where public_slug = 'creamy-chicken-and-rice-casserole-4a4d7338706e'
  and instructions -> 4 ->> 'text' = $old$Stir in 1 1/3 cups chicken broth, 1 cup uncooked white rice, 1/2 cup sour cream, 1/4 cup heavy cream, 1 teaspoon Italian seasoning, 1 teaspoon poultry seasoning, and 1/2 teaspoon paprika. Return the chicken to the pan, taste, and adjust the salt.$old$;

do $$
declare
  v_ids uuid[];
begin
  with completed as (
    update public.recipes r
    set ingredients = c.ingredients,
        instructions = c.instructions,
        appliances = c.appliances,
        estimated_time_minutes = greatest(r.estimated_time_minutes, c.estimated_time_minutes)
    from public.recipe_cards c
    where c.canonical_key = public.recipe_card_canonical_key(r.platform, r.original_url)
      and (c.public_slug, md5(public.recipe_words(r.ingredients, r.instructions)::text)) in (
        ('hungarian-goulash-00279df68698', 'a09bf91e1662fa1f494a45ffb67d406e'),
        ('00f22264184d', 'ce57f151c462026c9243f22dd4d74d5d'),
        ('same-day-focaccia-31837b3b9c55', '48135b730ba4b5e9b860ee37af26beff'),
        ('peach-iced-tea-31d9c237a500', '63407664d3b09e611185fa3cf7e6f84b'),
        ('creamy-chicken-and-rice-casserole-4a4d7338706e', '5f331562955610928cd036a58c3f64d1'),
        ('mini-scoopable-cookie-pie-50839d936543', 'c04e20b46a2b1cb92adc4f08e2813b89'),
        ('78de5d017f4c', '63215e876a1add2729d589d3a5ff98b1'),
        ('8fb5a016e572', '9efcb78d3070639781e39a4616b77c12'),
        ('aeeb58e0e532', 'a022f5b5990d2a32f3671789d925b11a'),
        ('classic-chocolate-chip-cookie-b997c944483c', '844f491ce67e859880362f42f0845b86'),
        ('pickle-tuna-mayo-onigiri-bcc980190855', '37ba65918f996f0eb7d63033e3109167'),
        ('labneh-casero-cea2871c2abf', '5d3244649cc9b3648d9e7c6d9adce6f3'),
        ('greek-avgolemono-soup-e0f15a08dc11', 'c1fae78c1f9afefbc65a5eba3ef65d6c')
      )
      and public.recipe_words(c.ingredients, c.instructions) <> public.recipe_words(r.ingredients, r.instructions)
      and not r.own_version
    returning r.id
  )
  select array_agg(id) into v_ids from completed;

  if v_ids is null then
    return;
  end if;

  -- The cook changed nothing, so this isn't "your version": recipes_mark_own_version can't tell. And two recipes list
  -- ingredients they lacked (recipes_clear_stale_diets clears the labels for that): the card's labels hold, as those
  -- are the meat and spices the steps already named.
  update public.recipes r
  set own_version = false,
      diets = coalesce(r.diets, c.diets)
  from public.recipe_cards c
  where r.id = any(v_ids)
    and c.canonical_key = public.recipe_card_canonical_key(r.platform, r.original_url);

  -- Their translations are of the old steps. The card has new ones.
  delete from public.recipe_translations where recipe_id = any(v_ids);
  perform public.copy_card_translations_to_recipes(v_ids);
end;
$$;
