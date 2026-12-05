/* Built-in tutor proxy. The OpenRouter key stays in the function secret OPENROUTER_API_KEY.
   Daily cap: TUTOR_DAILY_CAP_USD (default 0.10). Model: TUTOR_MODEL (default openrouter/auto).
   Supabase injects SUPABASE_URL and SUPABASE_ANON_KEY. This file does not contain a key. */

export const DEFAULT_DAILY_CAP_USD = 0.1;
export const DEFAULT_CALL_HOLD_USD = 0.02;
export const DEFAULT_MODEL = 'openrouter/auto';
export const HISTORY_LIMIT = 8;
export const MESSAGE_LIMIT = 2000;
export const NOTE_LIMIT = 2000;
export const HISTORY_TEXT_LIMIT = 4000;

export const SYSTEM_INSTRUCTION = [
  "You are the tutor inside Elytraflight's Skill Tree.",
  'Skill Tree is a visual map of skills. Each skill node has practice questions. Prerequisites unlock later skills.',
  'On a scored mastery question, give hints only. Never state the correct choice, the numeric or symbolic answer, or the explainer\'s final result. The note on the student message says when the question is a scored mastery round.',
  'On practice, review, and placement, you may explain fully, including the answer.',
  'The site attaches a short note to each student message. It names where the student is. Use the skill names in that note. Do not ask the student to paste progress. Do not include an explainer unless the student asks.',
  'Be proactive about reporting. Whenever you notice a wrong answer key, an off diagram, poor or ambiguous wording, or the student complains about a question, call report_question without waiting to be asked, then briefly tell the student you reported it.',
  'A report is the question id, its version, a category (answer, diagram, wording, ambiguity, or other), and a short reason in English. When the note has id and version lines, those are the question id and version: use them exactly. Send no transcript and no personal information. Nothing you do edits the question.',
  'There are no tutor personalization settings. Match the student\'s wording yourself. Keep the reply short enough to read beside the question, then stop.'
].join('\n\n');

export const REPORT_TOOL = {
  type: 'function',
  function: {
    name: 'report_question',
    description: 'File a question report for human review. Call it without waiting when a wrong answer key, an off diagram, poor or ambiguous wording, or a student complaint shows up.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        question_id: { type: 'string' },
        version: { type: 'integer' },
        category: { type: 'string', enum: ['answer', 'diagram', 'wording', 'ambiguity', 'other'] },
        reason: { type: 'string' }
      },
      required: ['question_id', 'category', 'reason']
    }
  }
};

const CATEGORY_TO_REASON = {
  answer: 'wrong',
  diagram: 'figure',
  wording: 'unclear',
  ambiguity: 'unclear',
  other: 'other'
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, accept',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

export function dailyCapUsd(raw) {
  if (raw == null || String(raw).trim() === '') return DEFAULT_DAILY_CAP_USD;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_DAILY_CAP_USD;
  return Math.round(n * 1e6) / 1e6;
}

export function callHoldUsd(raw, cap) {
  const limit = Number.isFinite(cap) && cap > 0 ? cap : DEFAULT_DAILY_CAP_USD;
  let n = raw == null || String(raw).trim() === '' ? DEFAULT_CALL_HOLD_USD : Number(raw);
  if (!Number.isFinite(n) || n <= 0) n = DEFAULT_CALL_HOLD_USD;
  n = Math.round(n * 1e6) / 1e6;
  if (n > 5) n = 5;
  return Math.min(n, limit);
}

export function modelName(raw) {
  const name = raw == null ? '' : String(raw).trim();
  if (!name || name.length > 120 || !/^[A-Za-z0-9_.:/@+-]+$/.test(name)) return DEFAULT_MODEL;
  return name;
}

function clip(text, max) {
  const s = text == null ? '' : String(text);
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
}

function money(n) {
  const value = Number(n);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 1e6) / 1e6;
}

export function utcDay(now) {
  const date = now instanceof Date ? now : new Date(now);
  return date.toISOString().slice(0, 10);
}

export function bearerToken(header) {
  const value = header == null ? '' : String(header);
  const match = value.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : '';
}

function uuidOk(id) {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function sanitizeHistory(history) {
  const list = Array.isArray(history) ? history : [];
  const kept = [];
  list.forEach(item => {
    if (!item || (item.role !== 'user' && item.role !== 'assistant')) return;
    const content = clip(item.content, HISTORY_TEXT_LIMIT).trim();
    if (!content) return;
    kept.push({ role: item.role, content: content });
  });
  if (kept.length > HISTORY_LIMIT) return kept.slice(kept.length - HISTORY_LIMIT);
  return kept;
}

export function buildMessages({ message, history, note, hintOnly }) {
  const prior = sanitizeHistory(history);
  const text = clip(message, MESSAGE_LIMIT).trim();
  let context = clip(note, NOTE_LIMIT).trim();
  if (hintOnly && !/hints only/i.test(context)) {
    context = context ? context + '\nmode: mastery, hints only' : 'mode: mastery, hints only';
  }
  const content = context ? text + '\n\n' + context : text;
  return [{ role: 'system', content: SYSTEM_INSTRUCTION }].concat(prior, [{ role: 'user', content: content }]);
}

export function usageFromOpenRouter(usage) {
  const src = usage && typeof usage === 'object' ? usage : {};
  const input = Math.max(0, Math.round(Number(src.prompt_tokens ?? src.input_tokens ?? 0) || 0));
  const output = Math.max(0, Math.round(Number(src.completion_tokens ?? src.output_tokens ?? 0) || 0));
  const stated = src.cost != null ? Number(src.cost) : (src.total_cost != null ? Number(src.total_cost) : NaN);
  if (Number.isFinite(stated) && stated >= 0) return { input, output, cost: money(stated) };
  const estimate = input * 0.000002 + output * 0.000008;
  return { input, output, cost: money(estimate > 0 ? estimate : 0.001) };
}

export function validateReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const id = input.question_id != null ? String(input.question_id) : (input.questionId != null ? String(input.questionId) : '');
  if (!id || id.length > 120 || !/^[A-Za-z0-9_.:/-]+$/.test(id)) return null;
  const category = String(input.category || '');
  if (!CATEGORY_TO_REASON[category]) return null;
  const reason = String(input.reason || '').replace(/\s+/g, ' ').trim();
  if (!reason || reason.length > 280) return null;
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(reason)) return null;
  let version = input.version == null || input.version === '' ? null : Number(input.version);
  if (version != null && (!Number.isInteger(version) || version < 1 || version > 100000)) return null;
  return {
    question_id: id,
    questionId: id,
    version: version,
    category: category,
    reason: reason,
    flagReason: CATEGORY_TO_REASON[category]
  };
}

export function questionFallback(body) {
  if (!body || typeof body !== 'object') return null;
  const id = body.questionId != null ? String(body.questionId) : (body.question_id != null ? String(body.question_id) : '');
  if (!id || id.length > 120 || !/^[A-Za-z0-9_.:/-]+$/.test(id)) return null;
  let version = body.version == null || body.version === '' ? null : Number(body.version);
  if (version != null && (!Number.isInteger(version) || version < 1 || version > 100000)) version = null;
  return { questionId: id, version: version };
}

function reportFromMessage(message, fallback) {
  const calls = message && Array.isArray(message.tool_calls) ? message.tool_calls : [];
  for (let i = 0; i < calls.length; i++) {
    const call = calls[i];
    const name = call && call.function && call.function.name;
    if (name !== 'report_question') continue;
    let args = null;
    try { args = JSON.parse(call.function.arguments || '{}'); } catch (e) { args = null; }
    if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
    if (fallback && fallback.questionId) {
      args.question_id = fallback.questionId;
      if (fallback.version != null) args.version = fallback.version;
    }
    return validateReport(args);
  }
  return null;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: Object.assign({ 'Content-Type': 'application/json' }, CORS)
  });
}

async function readUser(env, token, fetchImpl) {
  const url = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const anon = env.SUPABASE_ANON_KEY || '';
  if (!url || !anon || !token) return null;
  let res;
  try {
    res = await fetchImpl(url + '/auth/v1/user', {
      headers: { apikey: anon, Authorization: 'Bearer ' + token }
    });
  } catch (e) { return null; }
  if (!res || !res.ok) return null;
  let user = null;
  try { user = await res.json(); } catch (e) { return null; }
  if (!user || !uuidOk(user.id)) return null;
  return user;
}

async function callRpc(env, token, name, args, fetchImpl) {
  const url = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const anon = env.SUPABASE_ANON_KEY || '';
  if (!url || !anon) return { ok: false };
  let res;
  try {
    res = await fetchImpl(url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: {
        apikey: anon,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(args)
    });
  } catch (e) { return { ok: false }; }
  if (!res || !res.ok) return { ok: false };
  let body = null;
  try { body = await res.json(); } catch (e) { return { ok: false }; }
  if (!body || body.ok !== true) return { ok: false, error: body && body.error, body: body };
  return { ok: true, body: body };
}

async function claimAllowance(env, token, cap, hold, fetchImpl) {
  return callRpc(env, token, 'tutor_usage_claim', { p_cap_usd: cap, p_hold_usd: hold }, fetchImpl);
}

function boundedUsage(usage) {
  return {
    input: Math.min(2000000, Math.max(0, usage.input)),
    output: Math.min(2000000, Math.max(0, usage.output)),
    cost: Math.min(50, Math.max(0, usage.cost))
  };
}

async function settleHold(env, token, holdId, usage, fetchImpl) {
  const spent = boundedUsage(usage);
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    last = await callRpc(env, token, 'tutor_usage_settle', {
      p_hold_id: holdId,
      p_input_tokens: spent.input,
      p_output_tokens: spent.output,
      p_actual_usd: spent.cost
    }, fetchImpl);
    if (last.ok) return last;
  }
  return last || { ok: false };
}

export async function handleTutorProxy(req, deps) {
  const env = (deps && deps.env) || {};
  const fetchImpl = deps && deps.fetch;
  if (!fetchImpl) return json(500, { ok: false, error: 'config' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method' });

  const token = bearerToken(req.headers.get('Authorization') || req.headers.get('authorization'));
  if (!token) return json(401, { ok: false, error: 'unauthorized' });
  const user = await readUser(env, token, fetchImpl);
  if (!user) return json(401, { ok: false, error: 'unauthorized' });

  let body = null;
  try { body = await req.json(); } catch (e) { body = null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { ok: false, error: 'invalid' });
  const message = body.message == null ? '' : String(body.message).trim();
  if (!message || message.length > MESSAGE_LIMIT) return json(400, { ok: false, error: 'message' });

  const cap = dailyCapUsd(env.TUTOR_DAILY_CAP_USD);
  const hold = callHoldUsd(env.TUTOR_CALL_HOLD_USD, cap);
  const key = env.OPENROUTER_API_KEY || '';
  if (!key) return json(500, { ok: false, error: 'config' });

  const claim = await claimAllowance(env, token, cap, hold, fetchImpl);
  if (!claim.ok && claim.error === 'cap') {
    const spent = claim.body && claim.body.cost_usd != null ? money(claim.body.cost_usd) : cap;
    return json(402, { ok: false, error: 'cap', spent_usd: spent, cap_usd: cap });
  }
  if (!claim.ok && claim.error === 'busy') return json(429, { ok: false, error: 'busy' });
  if (!claim.ok || !claim.body || !claim.body.hold_id) return json(503, { ok: false, error: 'usage' });
  const holdId = claim.body.hold_id;

  const messages = buildMessages({
    message: message,
    history: body.history,
    note: body.note,
    hintOnly: body.hintOnly === true
  });
  const fallback = questionFallback(body);
  let upstream;
  try {
    upstream = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        model: modelName(env.TUTOR_MODEL),
        messages: messages,
        tools: [REPORT_TOOL],
        stream: false
      })
    });
  } catch (e) {
    await settleHold(env, token, holdId, { input: 0, output: 0, cost: 0 }, fetchImpl);
    return json(502, { ok: false, error: 'upstream' });
  }
  if (!upstream || !upstream.ok) {
    await settleHold(env, token, holdId, { input: 0, output: 0, cost: 0 }, fetchImpl);
    return json(502, { ok: false, error: 'upstream' });
  }
  let payload = null;
  try { payload = await upstream.json(); } catch (e) { payload = null; }
  const choice = payload && payload.choices && payload.choices[0] && payload.choices[0].message;
  const report = choice ? reportFromMessage(choice, fallback) : null;
  let reply = choice && choice.content != null ? String(choice.content).trim() : '';
  if (!reply && report) reply = 'I reported it: ' + report.reason;
  if (!reply) {
    await settleHold(env, token, holdId, { input: 0, output: 0, cost: 0 }, fetchImpl);
    return json(502, { ok: false, error: 'upstream' });
  }
  const usage = usageFromOpenRouter(payload && payload.usage);

  const settled = await settleHold(env, token, holdId, usage, fetchImpl);
  if (!settled.ok) return json(503, { ok: false, error: 'usage' });
  const spent = settled.body && settled.body.cost_usd != null ? money(settled.body.cost_usd) : money(usage.cost);
  return json(200, {
    ok: true,
    reply: reply,
    report: report,
    usage: {
      input_tokens: usage.input,
      output_tokens: usage.output,
      cost_usd: usage.cost,
      spent_usd: spent,
      cap_usd: cap
    }
  });
}
