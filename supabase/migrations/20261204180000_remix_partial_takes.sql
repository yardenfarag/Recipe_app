-- PIN-206: a remix's takes as they are ready, so the app can show the first one while the others are being written.
--
-- transform-recipe writes `partial_takes` (the takes so far, in the order they were ready) each time a take passes
-- its checks, and `response` once the whole answer is ready. Until then the row has no `response`.
--
-- Expand only. Apps from before PIN-206 read only `response`; a null one reads as "no answer yet" there, and they keep
-- waiting as before. The function's kept-answer check skips a row without `response`.

alter table public.remix_results
  add column if not exists partial_takes jsonb;

alter table public.remix_results
  alter column response drop not null;

comment on column public.remix_results.partial_takes is
  'PIN-206: the takes ready so far, in order, while the remix runs. Null for a remix that was not streamed.';
comment on column public.remix_results.response is
  'transform-recipe''s whole answer. Null while a streamed remix is still running (PIN-206).';
