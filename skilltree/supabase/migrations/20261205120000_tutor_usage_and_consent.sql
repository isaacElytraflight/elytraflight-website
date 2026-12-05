-- Built-in tutor usage, and consent for an outside agent to read progress.
-- Paste this whole script into the Supabase SQL editor. Isaac applies it himself.
-- Do not run it from the app, from CI, or against production until that review.
-- It does not edit question banks, explainers, or answer keys.
--
-- tutor_usage_daily records input tokens, output tokens, and cost per user per UTC day
-- so the free allowance (about $0.10 a day, set outside the database) can be enforced.
-- Students may read only their own rows. They cannot insert, update, or delete the table.
-- tutor_usage_claim reserves one call's hold (not the whole allowance) before a tutor call.
-- An open hold older than five minutes is returned, so a crashed call does not block the rest of the day.
-- tutor_usage_settle then replaces that hold with the real token counts and cost.
-- A reply that never reaches the student settles at zero and returns the hold.
-- A hold id is generated in the database. Students cannot read the hold table.
-- Both functions ignore any user id other than auth.uid().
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

create table if not exists public.tutor_usage_hold (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_day date not null,
  amount numeric(14, 6) not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  constraint tutor_usage_hold_amount check (amount > 0),
  constraint tutor_usage_hold_status check (status in ('open', 'settled', 'expired'))
);

alter table public.tutor_usage_hold enable row level security;

revoke all on table public.tutor_usage_hold from public, anon, authenticated;

create or replace function public.tutor_usage_claim(p_cap_usd numeric, p_hold_usd numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $claim$
declare
  uid uuid := auth.uid();
  day date := (timezone('utc', now()))::date;
  current numeric(14, 6);
  hold numeric(14, 6);
  hid uuid;
  stale record;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if p_cap_usd is null or p_hold_usd is null
    or p_cap_usd <= 0 or p_cap_usd > 100
    or p_hold_usd <= 0 or p_hold_usd > 5 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  insert into public.tutor_usage_daily (user_id, usage_day)
  values (uid, day)
  on conflict (user_id, usage_day) do nothing;
  select cost_usd into current
  from public.tutor_usage_daily
  where user_id = uid and usage_day = day
  for update;
  for stale in
    select id, usage_day, amount
    from public.tutor_usage_hold
    where user_id = uid
      and status = 'open'
      and created_at < now() - interval '5 minutes'
    for update
  loop
    update public.tutor_usage_daily
    set cost_usd = greatest(0, round(cost_usd - stale.amount, 6)),
        updated_at = now()
    where user_id = uid and usage_day = stale.usage_day;
    update public.tutor_usage_hold
    set status = 'expired'
    where id = stale.id;
  end loop;
  select cost_usd into current
  from public.tutor_usage_daily
  where user_id = uid and usage_day = day;
  if current >= p_cap_usd then
    return jsonb_build_object('ok', false, 'error', 'cap', 'cost_usd', current);
  end if;
  hold := round(least(p_hold_usd, p_cap_usd - current), 6);
  if hold <= 0 then
    return jsonb_build_object('ok', false, 'error', 'cap', 'cost_usd', current);
  end if;
  insert into public.tutor_usage_hold (user_id, usage_day, amount)
  values (uid, day, hold)
  returning id into hid;
  update public.tutor_usage_daily
  set cost_usd = cost_usd + hold,
      updated_at = now()
  where user_id = uid and usage_day = day
  returning cost_usd into current;
  return jsonb_build_object('ok', true, 'hold_id', hid, 'hold_usd', hold, 'cost_usd', current);
end;
$claim$;

revoke all on function public.tutor_usage_claim(numeric, numeric) from public, anon;
grant execute on function public.tutor_usage_claim(numeric, numeric) to authenticated;

create or replace function public.tutor_usage_settle(
  p_hold_id uuid,
  p_input_tokens bigint,
  p_output_tokens bigint,
  p_actual_usd numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $settle$
declare
  uid uuid := auth.uid();
  hold public.tutor_usage_hold%rowtype;
  current numeric(14, 6);
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if p_hold_id is null
    or p_input_tokens is null or p_output_tokens is null or p_actual_usd is null
    or p_input_tokens < 0 or p_output_tokens < 0 or p_actual_usd < 0
    or p_input_tokens > 2000000 or p_output_tokens > 2000000 or p_actual_usd > 50 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  perform 1
  from public.tutor_usage_daily
  where user_id = uid
    and usage_day = (
      select usage_day from public.tutor_usage_hold
      where id = p_hold_id and user_id = uid
    )
  for update;
  select * into hold
  from public.tutor_usage_hold
  where id = p_hold_id and user_id = uid
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'hold');
  end if;
  if hold.status = 'settled' then
    select cost_usd into current
    from public.tutor_usage_daily
    where user_id = uid and usage_day = hold.usage_day;
    return jsonb_build_object('ok', true, 'cost_usd', current, 'already', true);
  end if;
  update public.tutor_usage_daily
  set input_tokens = input_tokens + p_input_tokens,
      output_tokens = output_tokens + p_output_tokens,
      cost_usd = greatest(0, round(
        cost_usd + case when hold.status = 'expired' then p_actual_usd else p_actual_usd - hold.amount end,
        6
      )),
      updated_at = now()
  where user_id = uid and usage_day = hold.usage_day
  returning cost_usd into current;
  update public.tutor_usage_hold
  set status = 'settled'
  where id = hold.id;
  return jsonb_build_object('ok', true, 'cost_usd', current);
end;
$settle$;

revoke all on function public.tutor_usage_settle(uuid, bigint, bigint, numeric) from public, anon;
grant execute on function public.tutor_usage_settle(uuid, bigint, bigint, numeric) to authenticated;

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
