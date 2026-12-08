-- Calories, cooking time, cost and effort on every full recipe (Dec 2026).
--
-- The extraction model often leaves some of them out (about a third of video recipes had no calories or
-- time). extract-recipe now fills them before it answers; fill-recipe-estimates sweeps Hub cards and
-- Library recipes that still lack them, every 10 minutes, about 20 of each a run.
--
-- estimates_tried_at: when the sweep last asked the model for this row's missing estimates. Each row is tried
-- once, so a recipe the model can't estimate isn't sent again every run. Expand-only: nothing else reads it.

alter table public.recipes add column if not exists estimates_tried_at timestamptz;
alter table public.recipe_cards add column if not exists estimates_tried_at timestamptz;

comment on column public.recipes.estimates_tried_at is
  'When fill-recipe-estimates last asked for this row''s missing calories, time, cost or effort. Null: not yet.';
comment on column public.recipe_cards.estimates_tried_at is
  'When fill-recipe-estimates last asked for this card''s missing calories, time, cost or effort. Null: not yet.';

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
          and (calories is null or estimated_time_minutes is null or cost_estimate is null or effort_level is null)
      ) or exists (
        select 1 from public.recipes
        where extraction_status = 'full' and estimates_tried_at is null and recalc_pending = '{}'
          and (calories is null or estimated_time_minutes is null or cost_estimate is null or effort_level is null)
      );
    $job$
  );
end;
$schedule$;
