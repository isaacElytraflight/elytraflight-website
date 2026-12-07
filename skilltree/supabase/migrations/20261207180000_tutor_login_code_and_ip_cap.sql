-- Outside-agent login codes, and a per-IP tutor spend cap.
-- Paste this whole script into the Supabase SQL editor. Isaac applies it himself.
-- Do not run it from the app, from CI, or against production until that review.
-- It does not edit question banks, explainers, or answer keys.
-- It does not drop tutor_agent_consent. The harness stops reading that table.
-- Creating a login code is the consent to share progress and learning goals.
-- Revoking the code stops that sharing. The table stores only a sha256 hash.
--
-- tutor_agent_code is one row per code. Students select, insert, and revoke only
-- their own rows. They cannot read code_hash back, and they cannot delete a row.
-- A new code revokes that student's older active code. A revoked code stays revoked.
-- tutor_agent_code_progress hashes the presented code and, when the hash matches
-- an active row, returns that student's progress. The raw code is not written down.
--
-- tutor_ip_usage_daily and tutor_ip_usage_hold mirror the per-account usage tables.
-- The key is a salted hash of the client IP. This script has no column for a raw IP.
-- tutor_usage_claim_pair reserves one worst-case hold against the account cap and
-- the IP cap in the same transaction, or reserves neither.
-- tutor_usage_settle_pair replaces both open holds with the real cost.
-- Both functions are for the tutor-proxy Edge Function, which checks the student's
-- sign-in token and then calls them with the service role. Students cannot call them.
-- The account cap and the IP cap are arguments. The proxy supplies them from
-- TUTOR_DAILY_CAP_USD and TUTOR_IP_DAILY_CAP_USD. The IP hash is made with
-- TUTOR_IP_HASH_SALT, which stays in the function secret and is not stored here.
-- An open hold older than five minutes is kept as a charge and marked settled.

create table if not exists public.tutor_agent_code (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint tutor_agent_code_hash check (code_hash ~ '^[0-9a-f]{64}$')
);

create unique index if not exists tutor_agent_code_hash_key
  on public.tutor_agent_code (code_hash);

create unique index if not exists tutor_agent_code_one_active
  on public.tutor_agent_code (user_id)
  where revoked_at is null;

alter table public.tutor_agent_code enable row level security;

revoke all on table public.tutor_agent_code from public, anon, authenticated;
grant select (id, user_id, created_at, revoked_at) on table public.tutor_agent_code to authenticated;
grant insert (user_id, code_hash) on table public.tutor_agent_code to authenticated;
grant update (revoked_at) on table public.tutor_agent_code to authenticated;

drop policy if exists tutor_agent_code_select_own on public.tutor_agent_code;
create policy tutor_agent_code_select_own
  on public.tutor_agent_code
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists tutor_agent_code_insert_own on public.tutor_agent_code;
create policy tutor_agent_code_insert_own
  on public.tutor_agent_code
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and revoked_at is null
    and code_hash ~ '^[0-9a-f]{64}$'
  );

drop policy if exists tutor_agent_code_update_own on public.tutor_agent_code;
create policy tutor_agent_code_update_own
  on public.tutor_agent_code
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.tutor_agent_code_supersede()
returns trigger
language plpgsql
security definer
set search_path = public
as $supersede$
begin
  update public.tutor_agent_code
  set revoked_at = now()
  where user_id = new.user_id
    and revoked_at is null;
  return new;
end;
$supersede$;

drop trigger if exists tutor_agent_code_supersede on public.tutor_agent_code;
create trigger tutor_agent_code_supersede
  before insert on public.tutor_agent_code
  for each row
  execute function public.tutor_agent_code_supersede();

create or replace function public.tutor_agent_code_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $guard$
begin
  if new.user_id is distinct from old.user_id
    or new.code_hash is distinct from old.code_hash
    or new.id is distinct from old.id
    or new.created_at is distinct from old.created_at then
    raise exception 'tutor agent code identity is fixed';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'revoked login code stays revoked';
  end if;
  return new;
end;
$guard$;

drop trigger if exists tutor_agent_code_guard on public.tutor_agent_code;
create trigger tutor_agent_code_guard
  before update on public.tutor_agent_code
  for each row
  execute function public.tutor_agent_code_guard();

revoke all on function public.tutor_agent_code_supersede() from public, anon, authenticated;
revoke all on function public.tutor_agent_code_guard() from public, anon, authenticated;

create or replace function public.tutor_agent_code_progress(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $progress$
declare
  uid uuid;
  prog jsonb;
begin
  if p_code is null
    or char_length(p_code) <> 50
    or p_code !~ '^ginkgo_[A-Za-z0-9_-]{43}$' then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select user_id into uid
  from public.tutor_agent_code
  where code_hash = encode(digest(p_code, 'sha256'), 'hex')
    and revoked_at is null;
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select data::jsonb into prog
  from public.progress
  where user_id = uid;
  return jsonb_build_object(
    'ok', true,
    'progress', coalesce(prog, '{"version":1,"skills":{}}'::jsonb)
  );
end;
$progress$;

revoke all on function public.tutor_agent_code_progress(text) from public;
grant execute on function public.tutor_agent_code_progress(text) to anon, authenticated;

create table if not exists public.tutor_ip_usage_daily (
  ip_hash text not null,
  usage_day date not null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(14, 6) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (ip_hash, usage_day),
  constraint tutor_ip_usage_daily_hash check (ip_hash ~ '^[0-9a-f]{64}$'),
  constraint tutor_ip_usage_daily_nonnegative check (
    input_tokens >= 0
    and output_tokens >= 0
    and cost_usd >= 0
  )
);

alter table public.tutor_ip_usage_daily enable row level security;

revoke all on table public.tutor_ip_usage_daily from public, anon, authenticated;

create table if not exists public.tutor_ip_usage_hold (
  id uuid primary key default extensions.gen_random_uuid(),
  ip_hash text not null,
  usage_day date not null,
  amount numeric(14, 6) not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  constraint tutor_ip_usage_hold_hash check (ip_hash ~ '^[0-9a-f]{64}$'),
  constraint tutor_ip_usage_hold_amount check (amount > 0),
  constraint tutor_ip_usage_hold_status check (status in ('open', 'settled', 'expired'))
);

alter table public.tutor_ip_usage_hold enable row level security;

revoke all on table public.tutor_ip_usage_hold from public, anon, authenticated;

create or replace function public.tutor_usage_claim_pair(
  p_user_id uuid,
  p_cap_usd numeric,
  p_hold_usd numeric,
  p_ip_hash text,
  p_ip_cap_usd numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $claim$
declare
  day date := (timezone('utc', now()))::date;
  current numeric(14, 6);
  ip_current numeric(14, 6);
  hold numeric(14, 6);
  hid uuid;
  iphid uuid;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if p_cap_usd is null or p_hold_usd is null or p_ip_cap_usd is null
    or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$'
    or p_cap_usd <= 0 or p_cap_usd > 100
    or p_ip_cap_usd <= 0 or p_ip_cap_usd > 100
    or p_hold_usd <= 0 or p_hold_usd > 100 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  insert into public.tutor_usage_daily (user_id, usage_day)
  values (p_user_id, day)
  on conflict (user_id, usage_day) do nothing;
  insert into public.tutor_ip_usage_daily (ip_hash, usage_day)
  values (p_ip_hash, day)
  on conflict (ip_hash, usage_day) do nothing;
  select cost_usd into current
  from public.tutor_usage_daily
  where user_id = p_user_id and usage_day = day
  for update;
  select cost_usd into ip_current
  from public.tutor_ip_usage_daily
  where ip_hash = p_ip_hash and usage_day = day
  for update;
  update public.tutor_usage_hold
  set status = 'settled'
  where user_id = p_user_id
    and status = 'open'
    and created_at < now() - interval '5 minutes';
  update public.tutor_ip_usage_hold
  set status = 'settled'
  where ip_hash = p_ip_hash
    and status = 'open'
    and created_at < now() - interval '5 minutes';
  select cost_usd into current
  from public.tutor_usage_daily
  where user_id = p_user_id and usage_day = day;
  select cost_usd into ip_current
  from public.tutor_ip_usage_daily
  where ip_hash = p_ip_hash and usage_day = day;
  hold := round(p_hold_usd, 6);
  if current + hold > p_cap_usd then
    return jsonb_build_object('ok', false, 'error', 'cap', 'cost_usd', current, 'hold_usd', hold);
  end if;
  if ip_current + hold > p_ip_cap_usd then
    return jsonb_build_object('ok', false, 'error', 'ip_cap', 'cost_usd', ip_current, 'hold_usd', hold);
  end if;
  insert into public.tutor_usage_hold (user_id, usage_day, amount)
  values (p_user_id, day, hold)
  returning id into hid;
  insert into public.tutor_ip_usage_hold (ip_hash, usage_day, amount)
  values (p_ip_hash, day, hold)
  returning id into iphid;
  update public.tutor_usage_daily
  set cost_usd = cost_usd + hold,
      updated_at = now()
  where user_id = p_user_id and usage_day = day
  returning cost_usd into current;
  update public.tutor_ip_usage_daily
  set cost_usd = cost_usd + hold,
      updated_at = now()
  where ip_hash = p_ip_hash and usage_day = day
  returning cost_usd into ip_current;
  return jsonb_build_object(
    'ok', true,
    'hold_id', hid,
    'ip_hold_id', iphid,
    'hold_usd', hold,
    'cost_usd', current,
    'ip_cost_usd', ip_current
  );
end;
$claim$;

revoke all on function public.tutor_usage_claim_pair(uuid, numeric, numeric, text, numeric) from public, anon, authenticated;
grant execute on function public.tutor_usage_claim_pair(uuid, numeric, numeric, text, numeric) to service_role;

create or replace function public.tutor_usage_settle_pair(
  p_user_id uuid,
  p_hold_id uuid,
  p_ip_hold_id uuid,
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
  hold public.tutor_usage_hold%rowtype;
  iphold public.tutor_ip_usage_hold%rowtype;
  current numeric(14, 6);
  applied numeric(14, 6);
  ip_applied numeric(14, 6);
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if p_hold_id is null or p_ip_hold_id is null
    or p_input_tokens is null or p_output_tokens is null or p_actual_usd is null
    or p_input_tokens < 0 or p_output_tokens < 0 or p_actual_usd < 0
    or p_input_tokens > 2000000 or p_output_tokens > 2000000 or p_actual_usd > 50 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  select * into hold
  from public.tutor_usage_hold
  where id = p_hold_id and user_id = p_user_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'hold');
  end if;
  select * into iphold
  from public.tutor_ip_usage_hold
  where id = p_ip_hold_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'hold');
  end if;
  perform 1
  from public.tutor_usage_daily
  where user_id = p_user_id and usage_day = hold.usage_day
  for update;
  perform 1
  from public.tutor_ip_usage_daily
  where ip_hash = iphold.ip_hash and usage_day = iphold.usage_day
  for update;
  select * into hold
  from public.tutor_usage_hold
  where id = p_hold_id and user_id = p_user_id
  for update;
  select * into iphold
  from public.tutor_ip_usage_hold
  where id = p_ip_hold_id
  for update;
  if hold.status = 'open' then
    applied := least(round(p_actual_usd, 6), hold.amount);
    update public.tutor_usage_daily
    set input_tokens = input_tokens + p_input_tokens,
        output_tokens = output_tokens + p_output_tokens,
        cost_usd = greatest(0, round(cost_usd + (applied - hold.amount), 6)),
        updated_at = now()
    where user_id = p_user_id and usage_day = hold.usage_day;
    update public.tutor_usage_hold
    set status = 'settled'
    where id = hold.id;
  end if;
  if iphold.status = 'open' then
    ip_applied := least(round(p_actual_usd, 6), iphold.amount);
    update public.tutor_ip_usage_daily
    set input_tokens = input_tokens + p_input_tokens,
        output_tokens = output_tokens + p_output_tokens,
        cost_usd = greatest(0, round(cost_usd + (ip_applied - iphold.amount), 6)),
        updated_at = now()
    where ip_hash = iphold.ip_hash and usage_day = iphold.usage_day;
    update public.tutor_ip_usage_hold
    set status = 'settled'
    where id = iphold.id;
  end if;
  select cost_usd into current
  from public.tutor_usage_daily
  where user_id = p_user_id and usage_day = hold.usage_day;
  return jsonb_build_object('ok', true, 'cost_usd', current);
end;
$settle$;

revoke all on function public.tutor_usage_settle_pair(uuid, uuid, uuid, bigint, bigint, numeric) from public, anon, authenticated;
grant execute on function public.tutor_usage_settle_pair(uuid, uuid, uuid, bigint, bigint, numeric) to service_role;
