-- PIN-204 follow-up: a remix's answer, kept for a day under the request id the app sent with it.
--
-- On iOS the app sometimes never receives transform-recipe's answer although the server sent it (4 Dec 2026: the
-- server answered in 52 s, the phone kept spinning while its JavaScript stayed responsive). The app now asks for the
-- kept answer with a short, separate request when the answer is late, and a resent request with the same id gets the
-- kept answer instead of a second remix.
--
-- Expand only: a new table. Old builds send no request id and never read it.

create table if not exists public.remix_results (
  request_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  response jsonb not null,
  created_at timestamptz not null default now()
);

comment on table public.remix_results is
  'PIN-204: transform-recipe''s answer by the request id the app sent, so a lost answer can be fetched again. Written by the function (service role); read by its owner. Kept about a day.';

create index if not exists remix_results_created_at_idx on public.remix_results (created_at);

alter table public.remix_results enable row level security;
revoke all on public.remix_results from anon, authenticated;
grant select on public.remix_results to authenticated;

drop policy if exists "Owners read their remix results" on public.remix_results;
create policy "Owners read their remix results"
  on public.remix_results for select
  to authenticated
  using (user_id = (select auth.uid()));
