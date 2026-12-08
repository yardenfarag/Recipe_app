-- Under 20 kcal for a whole recipe means "no estimate" (Dec 2026).
--
-- The extraction model writes calories 0 (and 0/0/0 macros) when it can't work the total out, for example
-- "the amounts for the can and bag are unspecified". 151 Library recipes and 175 Hub cards showed "0 kcal";
-- told not to write 0, it writes 1. fill-recipe-estimates now treats a total under 20 kcal as missing, so its job
-- also runs while such rows are left, and rows it already tried for another gap are tried again for their calories.

update public.recipes set estimates_tried_at = null
where calories < 20 and estimates_tried_at is not null and not ('calories' = any(locked_fields));
update public.recipe_cards set estimates_tried_at = null
where calories < 20 and estimates_tried_at is not null;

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
            or cost_estimate is null or effort_level is null)
      ) or exists (
        select 1 from public.recipes
        where extraction_status = 'full' and estimates_tried_at is null and recalc_pending = '{}'
          and (calories is null or calories < 20 or estimated_time_minutes is null
            or cost_estimate is null or effort_level is null)
      );
    $job$
  );
end;
$schedule$;
