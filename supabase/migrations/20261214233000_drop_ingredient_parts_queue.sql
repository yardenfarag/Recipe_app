-- Every recipe and Hub card queued by 20261214220000_fill_ingredient_parts has been looked at, so the queue, its cron
-- job and its helpers go (PIN-232). Recipes keep the headings they got, and extract-recipe works out new ones.

do $$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-fill-ingredient-parts') then
    perform cron.unschedule('pinch-fill-ingredient-parts');
  end if;
end;
$$;

drop function if exists public.apply_ingredient_parts(text, uuid, jsonb, int[], text[], jsonb);
drop function if exists public.ingredient_parts_failed(text, uuid);
drop function if exists public.ingredient_parts_queue_rows(int);
drop function if exists public.ingredients_with_parts(jsonb, int[], text[]);
drop function if exists public.ingredients_need_parts(jsonb);
drop table if exists public.ingredient_parts_queue;
