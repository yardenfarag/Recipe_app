-- Servings for recipes whose source didn't say how many they feed (Dec 2026).
--
-- The extraction model wrote 1 serving when the post didn't say, so "per serving" showed the whole pot: 8,500 kcal
-- for a roast turkey. 97 Library recipes and 94 Hub cards had 1 serving and over 2,000 kcal. fill-recipe-estimates
-- now estimates servings for a recipe with 1 serving and 1,500 kcal or more (SINGLE_PORTION_MAX_CALORIES), or with
-- no calories. Rows it already tried are tried again, and its job also runs while such rows are left.
-- Calories the cook set by hand are left with the servings they kept.

update public.recipes set estimates_tried_at = null
where extraction_status = 'full' and estimates_tried_at is not null and servings <= 1
  and (calories is null or calories >= 1500) and not ('calories' = any(locked_fields));
update public.recipe_cards set estimates_tried_at = null
where extraction_status = 'full' and estimates_tried_at is not null and servings <= 1
  and (calories is null or calories >= 1500);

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
            or cost_estimate is null or effort_level is null or (servings <= 1 and calories >= 1500))
      ) or exists (
        select 1 from public.recipes
        where extraction_status = 'full' and estimates_tried_at is null and recalc_pending = '{}'
          and (calories is null or calories < 20 or estimated_time_minutes is null
            or cost_estimate is null or effort_level is null or (servings <= 1 and calories >= 1500))
      );
    $job$
  );
end;
$schedule$;
