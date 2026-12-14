-- PIN-231: two recipes were saved from the Hub before 20261215090000_restore_lost_hub_steps.sql gave their cards back the
-- steps an import had lost: the pot pie soup and the egg sandwich. These copies get their card's steps too.
--
-- Only a copy that still has, word for word, what the import saved (the md5 is of those words) and isn't marked as the
-- cook's own version. A copy changed in the meantime is left as it is.

do $$
declare
  v_ids uuid[];
begin
  with restored as (
    update public.recipes r
    set instructions = c.instructions,
        appliances = c.appliances
    from public.recipe_cards c
    where c.canonical_key = public.recipe_card_canonical_key(r.platform, r.original_url)
      and (c.public_slug, md5(public.recipe_words(r.ingredients, r.instructions)::text)) in (
        ('creamy-vegan-pot-pie-soup-0153d7e9c379', '43bbc649288d018df7675cb2a94b4509'),
        ('japanese-egg-sandwich-tamago-sando-1ae0ec612c87', '1e3a675c1b8ddabc8383ace9dd10233c')
      )
      and public.recipe_words(c.ingredients, '[]') = public.recipe_words(r.ingredients, '[]')
      and not r.own_version
    returning r.id
  )
  select array_agg(id) into v_ids from restored;

  if v_ids is null then
    return;
  end if;

  -- The cook changed nothing, so this isn't "your version": recipes_mark_own_version can't tell.
  update public.recipes set own_version = false where id = any(v_ids);

  -- Their translations are of the old steps. The card has new ones.
  delete from public.recipe_translations where recipe_id = any(v_ids);
  perform public.copy_card_translations_to_recipes(v_ids);
end;
$$;
