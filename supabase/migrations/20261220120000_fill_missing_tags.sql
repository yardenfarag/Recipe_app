-- Tags for recipes the extraction model returned none for (Dec 2026).
--
-- 26 of 1,107 public recipe pages had no tags: Search Console reported "Missing field keywords", and the recipes
-- were missing from the tag-based lists on pinch-app.io/recipes. fill-recipe-estimates now fills tags too. Rows it
-- already tried for another gap are tried again, and its job also runs while such rows are left.
-- Tags the cook removed by hand stay removed (locked_fields).

update public.recipes set estimates_tried_at = null
where extraction_status = 'full' and estimates_tried_at is not null and tags = '{}' and not ('tags' = any(locked_fields));
update public.recipe_cards set estimates_tried_at = null
where extraction_status = 'full' and estimates_tried_at is not null and tags = '{}';

comment on column public.recipes.estimates_tried_at is
  'When fill-recipe-estimates last asked for this row''s missing calories, time, cost, effort, servings or tags. Null: not yet.';
comment on column public.recipe_cards.estimates_tried_at is
  'When fill-recipe-estimates last asked for this card''s missing calories, time, cost, effort, servings or tags. Null: not yet.';

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-fill-recipe-estimates') then
    perform cron.unschedule('pinch-fill-recipe-estimates');
  end if;
  perform cron.schedule(
    'pinch-fill-recipe-estimates',
    '*/10 * * * *',
    $job$
      select public.call_edge_function('fill-recipe-estimates', 'x-email-cron-secret', 'email_cron_secret')
      where exists (
        select 1 from public.recipe_cards
        where extraction_status = 'full' and estimates_tried_at is null
          and (calories is null or calories < 20 or estimated_time_minutes is null
            or cost_estimate is null or effort_level is null or tags = '{}'
            or (servings <= 1 and calories >= 1500))
      ) or exists (
        select 1 from public.recipes
        where extraction_status = 'full' and estimates_tried_at is null and recalc_pending = '{}'
          and (calories is null or calories < 20 or estimated_time_minutes is null
            or cost_estimate is null or effort_level is null or tags = '{}'
            or (servings <= 1 and calories >= 1500))
      );
    $job$
  );
end;
$schedule$;
