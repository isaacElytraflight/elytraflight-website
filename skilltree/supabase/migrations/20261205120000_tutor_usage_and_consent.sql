-- Built-in tutor usage, and consent for an outside agent to read progress.
-- Paste this whole script into the Supabase SQL editor. Isaac applies it himself.
-- Do not run it from the app, from CI, or against production until that review.
-- It does not edit question banks, explainers, or answer keys.
--
-- tutor_usage_daily records input tokens, output tokens, and cost per user per UTC day
-- so the free allowance (about $0.10 a day, set outside the database) can be enforced.
-- Students may read only their own rows. They cannot insert, update, or delete.
-- The only write is tutor_usage_add, which adds to the signed-in user's current UTC day.
-- It cannot lower a total and it ignores any user id other than auth.uid().
--
-- tutor_agent_consent is the explicit allow step. Progress and learning goals stay
-- hidden from the harness until this student sets allowed = true on their own row.

create table if not exists public.tutor_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_day date not null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(14, 6) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_day),
  constraint tutor_usage_daily_nonnegative check (
    input_tokens >= 0
    and output_tokens >= 0
    and cost_usd >= 0
  )
);

alter table public.tutor_usage_daily enable row level security;

revoke all on table public.tutor_usage_daily from public, anon, authenticated;
grant select on table public.tutor_usage_daily to authenticated;

drop policy if exists tutor_usage_daily_select_own on public.tutor_usage_daily;
create policy tutor_usage_daily_select_own
  on public.tutor_usage_daily
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.tutor_usage_add(
  p_input_tokens bigint,
  p_output_tokens bigint,
  p_cost_usd numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $usage$
declare
  uid uuid := auth.uid();
  day date := (timezone('utc', now()))::date;
  row public.tutor_usage_daily%rowtype;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if p_input_tokens is null or p_output_tokens is null or p_cost_usd is null
    or p_input_tokens < 0 or p_output_tokens < 0 or p_cost_usd < 0
    or p_input_tokens > 2000000 or p_output_tokens > 2000000 or p_cost_usd > 5 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  insert into public.tutor_usage_daily as usage (
    user_id, usage_day, input_tokens, output_tokens, cost_usd
  )
  values (uid, day, p_input_tokens, p_output_tokens, p_cost_usd)
  on conflict (user_id, usage_day) do update
  set input_tokens = usage.input_tokens + excluded.input_tokens,
      output_tokens = usage.output_tokens + excluded.output_tokens,
      cost_usd = usage.cost_usd + excluded.cost_usd,
      updated_at = now()
  returning * into row;
  return jsonb_build_object(
    'ok', true,
    'usage_day', row.usage_day,
    'input_tokens', row.input_tokens,
    'output_tokens', row.output_tokens,
    'cost_usd', row.cost_usd
  );
end;
$usage$;

revoke all on function public.tutor_usage_add(bigint, bigint, numeric) from public;
grant execute on function public.tutor_usage_add(bigint, bigint, numeric) to authenticated;

create table if not exists public.tutor_agent_consent (
  user_id uuid primary key references auth.users (id) on delete cascade,
  allowed boolean not null default false,
  allowed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.tutor_agent_consent enable row level security;

revoke all on table public.tutor_agent_consent from public, anon, authenticated;
grant select, insert, update on table public.tutor_agent_consent to authenticated;

drop policy if exists tutor_agent_consent_select_own on public.tutor_agent_consent;
create policy tutor_agent_consent_select_own
  on public.tutor_agent_consent
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists tutor_agent_consent_insert_own on public.tutor_agent_consent;
create policy tutor_agent_consent_insert_own
  on public.tutor_agent_consent
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists tutor_agent_consent_update_own on public.tutor_agent_consent;
create policy tutor_agent_consent_update_own
  on public.tutor_agent_consent
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
