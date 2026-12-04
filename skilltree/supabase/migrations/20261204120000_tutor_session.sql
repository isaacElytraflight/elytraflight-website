-- SG-126 tutor mailbox, plus the question-flag update and undo the tutor panel needs.
-- Paste this whole script into the Supabase SQL editor. Isaac applies it himself.
-- Do not run it from the app or from CI. It does not edit question banks, explainers, or answer keys.
-- The mailbox is a short queue. Delivered rows are deleted. It is not a chat transcript.

create extension if not exists pgcrypto;

create table if not exists public.tutor_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,
  student_id text not null,
  install_id uuid not null,
  owner_id uuid,
  expires_at timestamptz not null,
  report_count integer not null default 0,
  agent_seen_at timestamptz,
  last_context jsonb,
  reports jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint tutor_sessions_student check (
    char_length(student_id) between 1 and 80
    and student_id ~ '^[A-Za-z0-9_.:/-]+$'
  ),
  constraint tutor_sessions_reports check (jsonb_typeof(reports) = 'object'),
  constraint tutor_sessions_report_count check (report_count >= 0 and report_count <= 1000)
);

create index if not exists tutor_sessions_student_idx
  on public.tutor_sessions (student_id, created_at desc);
create index if not exists tutor_sessions_expires_idx
  on public.tutor_sessions (expires_at);

create table if not exists public.tutor_mailbox (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.tutor_sessions (id) on delete cascade,
  kind text not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  constraint tutor_mailbox_kind check (kind in ('student', 'reply', 'report', 'undo'))
);

create index if not exists tutor_mailbox_session_idx
  on public.tutor_mailbox (session_id, id);

alter table public.tutor_sessions enable row level security;
alter table public.tutor_mailbox enable row level security;
revoke all on table public.tutor_sessions from anon, authenticated;
revoke all on table public.tutor_mailbox from anon, authenticated;

alter table public.analytics_flags
  add column if not exists question_version integer;

alter table public.analytics_flags
  add column if not exists tutor_session_id uuid;

alter table public.analytics_flags
  drop constraint if exists analytics_flags_version;
alter table public.analytics_flags
  add constraint analytics_flags_version check (
    question_version is null or (question_version between 1 and 100000)
  );

-- A direct insert cannot claim a tutor session. Only tutor_flag_revise sets the stamp.
create or replace function public.analytics_flags_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $flags$
declare
  recent_install int;
  recent_all int;
  stamp text;
begin
  new.created_at := now();
  new.tutor_session_id := null;
  if auth.uid() is null then
    new.user_id := null;
  else
    new.user_id := auth.uid();
  end if;
  stamp := nullif(current_setting('skillgrove.tutor_session', true), '');
  if stamp ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    new.tutor_session_id := stamp::uuid;
  end if;
  if new.comment is not null then
    new.comment := btrim(new.comment);
    if new.comment = '' then
      new.comment := null;
    elsif char_length(new.comment) > 500 then
      new.comment := left(new.comment, 500);
    end if;
  end if;
  if auth.uid() is not null and exists (
    select 1 from public.trusted_testers t where t.user_id = auth.uid()
  ) then
    return new;
  end if;
  select count(*) into recent_install
  from public.analytics_flags
  where install_id = new.install_id
    and created_at > now() - interval '1 hour';
  if recent_install >= 12 then
    raise exception 'rate limit' using errcode = '54000';
  end if;
  select count(*) into recent_all
  from public.analytics_flags
  where created_at > now() - interval '1 hour';
  if recent_all >= 120 then
    raise exception 'rate limit' using errcode = '54000';
  end if;
  return new;
end;
$flags$;

-- Flags stay insert-only at the table. A caller-supplied install id is not accepted.
revoke update, delete on table public.analytics_flags from anon, authenticated;
drop policy if exists analytics_flags_update on public.analytics_flags;
drop policy if exists analytics_flags_delete on public.analytics_flags;
drop function if exists public.analytics_flag_revise(text, uuid, text, text, text, integer);
drop function if exists public.tutor_flag_revise(text, uuid, text, text, text, text, integer);

-- Insert, update, or undo one flag. The session token is required. The install
-- id is the one stored on that session at create. The question on an insert is
-- the question the report names; last_context is not read and is not replaced.
-- Update and delete require that this session already reported that question,
-- and they touch a row only when tutor_session_id is already this session.
-- An unstamped flag-button row is left unchanged and is not stamped.
create or replace function public.tutor_flag_revise(
  token text,
  session_id uuid,
  op text,
  question text,
  reason text default null,
  flag_comment text default null,
  question_version integer default null,
  skill text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $revise$
declare
  sess public.tutor_sessions%rowtype;
  touched int;
  owned uuid;
begin
  if token is null or session_id is null or char_length(token) < 32 then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select * into sess
  from public.tutor_sessions
  where id = session_id
    and token_hash = encode(digest(token, 'sha256'), 'hex')
    and expires_at > now();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if question is null
    or question !~ '^[A-Za-z0-9_.:/-]+$'
    or char_length(question) > 120 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if op = 'delete' then
    if not (sess.reports ? question) then
      return jsonb_build_object('ok', false, 'error', 'question');
    end if;
    delete from public.analytics_flags
    where install_id = sess.install_id
      and question_id = question
      and tutor_session_id = sess.id;
    get diagnostics touched = row_count;
    return jsonb_build_object('ok', touched = 1, 'deleted', touched);
  end if;
  if op <> 'update' and op <> 'insert' then
    return jsonb_build_object('ok', false, 'error', 'op');
  end if;
  if reason is null or reason not in ('wrong', 'unclear', 'typo', 'figure', 'other') then
    return jsonb_build_object('ok', false, 'error', 'reason');
  end if;
  if question_version is not null and (question_version < 1 or question_version > 100000) then
    return jsonb_build_object('ok', false, 'error', 'version');
  end if;
  if op = 'update' and not (sess.reports ? question) then
    return jsonb_build_object('ok', false, 'error', 'question');
  end if;
  if op = 'insert' then
    if skill is null or skill !~ '^[A-Za-z0-9_.:/-]+$' or char_length(skill) > 80 then
      return jsonb_build_object('ok', false, 'error', 'skill');
    end if;
    perform set_config('skillgrove.tutor_session', sess.id::text, true);
    begin
      insert into public.analytics_flags (
        install_id, skill_id, question_id, reason, comment, question_version
      )
      values (
        sess.install_id,
        skill,
        question,
        tutor_flag_revise.reason,
        nullif(btrim(coalesce(flag_comment, '')), ''),
        tutor_flag_revise.question_version
      );
    exception
      when unique_violation then
        select tutor_session_id into owned
        from public.analytics_flags
        where install_id = sess.install_id
          and question_id = question;
        if owned is distinct from sess.id then
          return jsonb_build_object('ok', false, 'error', 'forbidden');
        end if;
    end;
    update public.tutor_sessions
    set reports = reports || jsonb_build_object(question, true)
    where id = sess.id;
  end if;
  update public.analytics_flags
  set reason = tutor_flag_revise.reason,
      comment = nullif(btrim(coalesce(flag_comment, '')), ''),
      question_version = coalesce(tutor_flag_revise.question_version, analytics_flags.question_version)
  where install_id = sess.install_id
    and question_id = question
    and tutor_session_id = sess.id;
  get diagnostics touched = row_count;
  return jsonb_build_object('ok', touched = 1);
end;
$revise$;

revoke all on function public.tutor_flag_revise(text, uuid, text, text, text, text, integer, text) from public;
grant execute on function public.tutor_flag_revise(text, uuid, text, text, text, text, integer, text) to anon, authenticated;

create or replace function public.tutor_agent_call(
  op text,
  token text default null,
  session_id uuid default null,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $tutor$
declare
  sess public.tutor_sessions%rowtype;
  student text;
  raw_token text;
  sid uuid;
  cursor_n bigint;
  events jsonb;
  reason text;
  category text;
  qid text;
  version_n integer;
  flag_reason text;
  existing jsonb;
  fresh integer;
  connected boolean;
  install uuid;
begin
  delete from public.tutor_sessions where expires_at <= now();

  if op = 'create' then
    student := coalesce(payload->>'student_id', '');
    if student !~ '^[A-Za-z0-9_.:/-]+$' or char_length(student) < 1 or char_length(student) > 80 then
      return jsonb_build_object('ok', false, 'error', 'student');
    end if;
    if coalesce(payload->>'install_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'error', 'install');
    end if;
    install := (payload->>'install_id')::uuid;
    select count(*)::int into fresh
    from public.tutor_sessions
    where created_at > now() - interval '1 hour'
      and (
        install_id = install
        or (auth.uid() is not null and owner_id = auth.uid())
      );
    if fresh >= 20 then
      return jsonb_build_object('ok', false, 'error', 'rate');
    end if;
    raw_token := encode(gen_random_bytes(32), 'hex');
    sid := gen_random_uuid();
    insert into public.tutor_sessions (id, token_hash, student_id, install_id, owner_id, expires_at)
    values (
      sid,
      encode(digest(raw_token, 'sha256'), 'hex'),
      student,
      install,
      auth.uid(),
      now() + interval '24 hours'
    );
    return jsonb_build_object(
      'ok', true,
      'id', sid,
      'token', raw_token,
      'expires_at', (select expires_at from public.tutor_sessions where id = sid)
    );
  end if;

  if token is null or session_id is null or char_length(token) < 32 then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select * into sess
  from public.tutor_sessions
  where id = session_id
    and token_hash = encode(digest(token, 'sha256'), 'hex')
    and expires_at > now();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if op = 'status' then
    connected := sess.agent_seen_at is not null and sess.agent_seen_at > now() - interval '45 seconds';
    return jsonb_build_object(
      'ok', true,
      'connected', connected,
      'expires_at', sess.expires_at,
      'student_id', sess.student_id
    );
  end if;

  if op = 'post' then
    if payload->'context' is null or jsonb_typeof(payload->'context') <> 'object' then
      return jsonb_build_object('ok', false, 'error', 'context');
    end if;
    if payload ? 'transcript' or payload ? 'messages' or payload ? 'email'
      or (payload->'context') ? 'user_id' or (payload->'context') ? 'install_id'
      or (payload->'context') ? 'email' or (payload->'context') ? 'transcript' then
      return jsonb_build_object('ok', false, 'error', 'personal');
    end if;
    if octet_length(payload::text) > 12000 then
      return jsonb_build_object('ok', false, 'error', 'too_large');
    end if;
    update public.tutor_sessions
    set last_context = case
      when octet_length(coalesce(payload->'deepContext', payload->'context')::text) > 16000 then payload->'context'
      else coalesce(payload->'deepContext', payload->'context')
    end
    where id = sess.id;
    insert into public.tutor_mailbox (session_id, kind, body)
    values (
      sess.id,
      'student',
      jsonb_build_object(
        'studentText', left(coalesce(payload->>'studentText', ''), 2000),
        'context', payload->'context'
      )
    );
    return jsonb_build_object('ok', true);
  end if;

  if op = 'bind' then
    if payload->'context' is null or jsonb_typeof(payload->'context') <> 'object' then
      return jsonb_build_object('ok', false, 'error', 'context');
    end if;
    if (payload->'context') ? 'user_id' or (payload->'context') ? 'install_id'
      or (payload->'context') ? 'email' or (payload->'context') ? 'transcript' then
      return jsonb_build_object('ok', false, 'error', 'personal');
    end if;
    if coalesce(payload->'context' #>> '{question,id}', '') !~ '^[A-Za-z0-9_.:/-]+$' then
      return jsonb_build_object('ok', false, 'error', 'question');
    end if;
    update public.tutor_sessions
    set last_context = payload->'context'
    where id = sess.id;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'poll' then
    update public.tutor_sessions set agent_seen_at = now() where id = sess.id;
    cursor_n := coalesce((payload->>'cursor')::bigint, 0);
    with picked as (
      select id, body
      from public.tutor_mailbox
      where session_id = sess.id and kind = 'student' and id > cursor_n
      order by id
      limit 20
    ),
    removed as (
      delete from public.tutor_mailbox m
      where m.id in (select picked.id from picked)
      returning m.id, m.body
    )
    select coalesce(jsonb_agg(jsonb_build_object('n', removed.id, 'body', removed.body) order by removed.id), '[]'::jsonb)
    into events
    from removed;
    return jsonb_build_object(
      'ok', true,
      'messages', events,
      'cursor', coalesce((select max((item->>'n')::bigint) from jsonb_array_elements(events) item), cursor_n)
    );
  end if;

  if op = 'reply' then
    update public.tutor_sessions set agent_seen_at = now() where id = sess.id;
    reason := btrim(coalesce(payload->>'text', ''));
    if char_length(reason) < 1 then
      return jsonb_build_object('ok', false, 'error', 'text');
    end if;
    insert into public.tutor_mailbox (session_id, kind, body)
    values (sess.id, 'reply', jsonb_build_object('text', left(reason, 4000)));
    return jsonb_build_object('ok', true);
  end if;

  if op = 'report' then
    update public.tutor_sessions set agent_seen_at = now() where id = sess.id;
    select * into sess from public.tutor_sessions where id = sess.id;
    if sess.last_context is null then
      return jsonb_build_object('ok', false, 'error', 'context');
    end if;
    if payload ? 'transcript' or payload ? 'messages' or payload ? 'chat' or payload ? 'email' or payload ? 'user_id' then
      return jsonb_build_object('ok', false, 'error', 'personal');
    end if;
    qid := coalesce(payload->>'question_id', payload->>'questionId', '');
    if qid !~ '^[A-Za-z0-9_.:/-]+$' or char_length(qid) > 120 then
      return jsonb_build_object('ok', false, 'error', 'question');
    end if;
    if sess.last_context #>> '{question,id}' is distinct from qid then
      return jsonb_build_object('ok', false, 'error', 'question');
    end if;
    category := coalesce(payload->>'category', '');
    if category not in ('answer', 'diagram', 'wording', 'ambiguity', 'other') then
      return jsonb_build_object('ok', false, 'error', 'category');
    end if;
    reason := btrim(regexp_replace(coalesce(payload->>'reason', ''), '[[:space:]]+', ' ', 'g'));
    if char_length(reason) < 1 or char_length(reason) > 280 then
      return jsonb_build_object('ok', false, 'error', 'reason');
    end if;
    if reason ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' then
      return jsonb_build_object('ok', false, 'error', 'personal');
    end if;
    if sess.report_count >= 12 then
      return jsonb_build_object('ok', false, 'error', 'rate');
    end if;
    version_n := null;
    if coalesce(payload->>'version', '') ~ '^[0-9]+$' then
      version_n := (payload->>'version')::integer;
      if version_n < 1 or version_n > 100000 then
        return jsonb_build_object('ok', false, 'error', 'version');
      end if;
    end if;
    flag_reason := case category
      when 'answer' then 'wrong'
      when 'diagram' then 'figure'
      when 'wording' then 'unclear'
      when 'ambiguity' then 'unclear'
      else 'other'
    end;
    existing := sess.reports -> qid;
    update public.tutor_sessions
    set report_count = report_count + 1,
        reports = jsonb_set(
          reports,
          array[qid],
          jsonb_build_object(
            'questionId', qid,
            'version', version_n,
            'category', category,
            'reason', reason,
            'flagReason', flag_reason
          ),
          true
        )
    where id = sess.id;
    insert into public.tutor_mailbox (session_id, kind, body)
    values (
      sess.id,
      'report',
      jsonb_build_object(
        'report', jsonb_build_object(
          'questionId', qid,
          'version', version_n,
          'category', category,
          'reason', reason,
          'flagReason', flag_reason
        ),
        'updated', existing is not null,
        'skillId', sess.last_context #>> '{skill,id}'
      )
    );
    return jsonb_build_object('ok', true, 'updated', existing is not null);
  end if;

  if op = 'undo' then
    qid := coalesce(payload->>'question_id', payload->>'questionId', '');
    if sess.reports ? qid then
      delete from public.analytics_flags
      where install_id = sess.install_id
        and question_id = qid
        and tutor_session_id = sess.id;
      update public.tutor_sessions
      set reports = reports - qid
      where id = sess.id;
      insert into public.tutor_mailbox (session_id, kind, body)
      values (sess.id, 'undo', jsonb_build_object('questionId', qid));
      return jsonb_build_object('ok', true);
    end if;
    return jsonb_build_object('ok', false, 'error', 'missing');
  end if;

  if op = 'context' then
    update public.tutor_sessions set agent_seen_at = now() where id = sess.id;
    if sess.last_context is null then
      return jsonb_build_object('ok', false, 'error', 'context');
    end if;
    return jsonb_build_object('ok', true, 'context', sess.last_context);
  end if;

  if op = 'poll_client' then
    cursor_n := coalesce((payload->>'cursor')::bigint, 0);
    with picked as (
      select id, kind, body
      from public.tutor_mailbox
      where session_id = sess.id
        and kind in ('reply', 'report', 'undo')
        and id > cursor_n
      order by id
      limit 20
    ),
    removed as (
      delete from public.tutor_mailbox m
      where m.id in (select picked.id from picked)
      returning m.id, m.kind, m.body
    )
    select coalesce(jsonb_agg(jsonb_build_object('n', removed.id, 'type', removed.kind, 'body', removed.body) order by removed.id), '[]'::jsonb)
    into events
    from removed;
    select agent_seen_at is not null and agent_seen_at > now() - interval '45 seconds'
    into connected
    from public.tutor_sessions
    where id = sess.id;
    return jsonb_build_object(
      'ok', true,
      'events', events,
      'cursor', coalesce((select max((item->>'n')::bigint) from jsonb_array_elements(events) item), cursor_n),
      'connected', coalesce(connected, false),
      'expires_at', sess.expires_at
    );
  end if;

  return jsonb_build_object('ok', false, 'error', 'op');
end;
$tutor$;

revoke all on function public.tutor_agent_call(text, text, uuid, jsonb) from public;
grant execute on function public.tutor_agent_call(text, text, uuid, jsonb) to anon, authenticated;
