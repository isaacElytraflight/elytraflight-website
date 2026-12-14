-- Professor Ginkgo usage for the admin page.
-- Paste this whole script into the Supabase SQL editor. Isaac applies it himself.
-- Do not run it from the app, from CI, or against production until that review.
--
-- public.tutor_usage_daily stays as it is. This script does not add a column
-- and does not change row level security.
-- Students still read only their own rows. The admin page reads aggregates
-- through this function, which raises unless public.is_skillgrove_admin() is true.
-- The result is totals, one row per day, and the costly accounts' ids and emails.
-- It never returns chat text.

create or replace function public.admin_tutor_usage(range_days int default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $usage$
declare
  window_days int;
  today date := (timezone('utc', now()))::date;
  month_start date := (date_trunc('month', timezone('utc', now())))::date;
  start_day date;
begin
  if auth.uid() is null or not public.is_skillgrove_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  -- null and anything below 1 mean all time. A longer request snaps to 3660
  -- days so the window cannot walk off the date type. range_days is an int
  -- argument, not a string, and it is never interpolated into SQL.
  if range_days is null or range_days < 1 then
    window_days := null;
  else
    window_days := least(range_days, 3660);
  end if;

  if window_days is null then
    start_day := null;
  else
    start_day := today - (window_days - 1);
  end if;

  return jsonb_build_object(
    'ok', true,
    'range_days', window_days,
    'start_day', start_day,
    'end_day', today,
    'totals', (
      select jsonb_build_object(
        'cost_usd', coalesce(sum(cost_usd), 0),
        'month_cost_usd', coalesce(sum(cost_usd) filter (where usage_day >= month_start), 0),
        'input_tokens', coalesce(sum(input_tokens), 0),
        'output_tokens', coalesce(sum(output_tokens), 0),
        'users', coalesce(count(distinct user_id), 0)
      )
      from public.tutor_usage_daily
    ),
    'days', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'usage_day', usage_day,
          'cost_usd', cost_usd,
          'input_tokens', input_tokens,
          'output_tokens', output_tokens,
          'users', users
        ) order by usage_day
      ), '[]'::jsonb)
      from (
        select usage_day,
          sum(cost_usd) as cost_usd,
          sum(input_tokens) as input_tokens,
          sum(output_tokens) as output_tokens,
          count(distinct user_id)::int as users
        from public.tutor_usage_daily
        where start_day is null or usage_day >= start_day
        group by usage_day
      ) daily
    ),
    'top_users', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'user_id', user_id,
          'email', email
        ) order by cost_usd desc, user_id
      ), '[]'::jsonb)
      from (
        select t.user_id,
          au.email::text as email,
          sum(t.cost_usd) as cost_usd
        from public.tutor_usage_daily t
        left join auth.users au on au.id = t.user_id
        where start_day is null or t.usage_day >= start_day
        group by t.user_id, au.email
        order by sum(t.cost_usd) desc, t.user_id
        limit 20
      ) ranked
    )
  );
end;
$usage$;

revoke all on function public.admin_tutor_usage(int) from public, anon, authenticated;
grant execute on function public.admin_tutor_usage(int) to authenticated;

comment on function public.admin_tutor_usage(int) is
  'Admin-only Professor Ginkgo totals, daily aggregates, and top users by cost. Raises unless is_skillgrove_admin(). Does not widen tutor_usage_daily row level security.';
