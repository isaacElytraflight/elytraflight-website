/* Built-in tutor proxy. The OpenRouter key stays in the function secret OPENROUTER_API_KEY.
   Daily cap per account: TUTOR_DAILY_CAP_USD (default 0.25).
   Daily cap per network: TUTOR_IP_DAILY_CAP_USD (default 0.50).
   The network key is an HMAC of the client IP. Hosted Supabase is behind
   Cloudflare, which sets cf-connecting-ip and rejects a caller-supplied
   value, so that header is the cap key when it is a valid address. Otherwise
   the key is x-real-ip, which the gateway sets to the socket peer and does
   not accept from the caller. x-forwarded-for is only a fallback, and then
   only its rightmost valid address, because a caller can set the leftmost
   one and a later proxy hop can be shared. The salt is the function secret
   TUTOR_IP_HASH_SALT. This file does not store a raw IP.
   Model: TUTOR_MODEL (default google/gemini-3.7-flash).
   That model's listed OpenRouter rates are $0.75 / $3.75 per million tokens.
   Override them with TUTOR_INPUT_USD_PER_TOKEN and TUTOR_OUTPUT_USD_PER_TOKEN
   when TUTOR_MODEL is not gemini-3.7-flash.
   Reply length: TUTOR_MAX_TOKENS (default 800). Requests set reasoning
   effort to low so that budget still leaves room for a visible reply.
   Reasoning tokens are output tokens and count toward the usage hold.
   Supabase injects SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.
   This file does not contain a key. */

export const DEFAULT_DAILY_CAP_USD = 0.25;
export const DEFAULT_IP_DAILY_CAP_USD = 0.5;
export const IP_HASH_SALT_MIN = 16;
export const DEFAULT_MAX_TOKENS = 800;
export const DEFAULT_MODEL = 'google/gemini-3.7-flash';
export const DEFAULT_INPUT_USD_PER_TOKEN = 0.75 / 1e6;
export const DEFAULT_OUTPUT_USD_PER_TOKEN = 3.75 / 1e6;
export const HISTORY_LIMIT = 8;
export const MESSAGE_LIMIT = 2000;
export const NOTE_LIMIT = 2000;
export const HISTORY_TEXT_LIMIT = 4000;

// REPORTING_RULES, HELPFULNESS_RULES, and LATEX_RULES are copied in public/skilltree/tutor-core.js.
// The Edge Function cannot import that browser script. tutor.test.mjs asserts the copies match.
export const REPORTING_RULES = 'Call report_question only when the student explicitly says the question, the answer key, the diagram, or the wording is wrong, or complains about it, or when you can quote a concrete error visible in the question text or the choices themselves. Never report because the student is confused, unsure, guessing, reasoning, or answered wrong. In a scored mastery round, never claim the answer key is wrong, because you can\'t see it. Report at most once per question, and always explain the question to the student too.';

export const HELPFULNESS_RULES = 'When the student says they don\'t understand, restate in plain words what the question asks and teach the one or two concepts they need. When the student offers reasoning, say clearly which parts are right or wrong and why. Correcting a misconception is allowed in mastery. Naming the correct choice or the final answer is not. When the student asks for your reasoning, give it. Do not ask an empty Socratic question. Every reply teaches at least one concrete fact or step, and may end with one guiding question.';

export const LATEX_RULES = 'When a reply needs math, write LaTeX. Use \\( ... \\) for inline math and \\[ ... \\] for a display equation. Never use $ as a math delimiter. Do not use raw HTML. Leave a price such as $5 as plain text.';

export const SYSTEM_INSTRUCTION = [
  "Your name is Professor Ginkgo. You are the tutor inside Elytraflight's Skill Tree.",
  'Skill Tree is a visual map of skills. Each skill node has practice questions. Prerequisites unlock later skills.',
  'On a scored mastery question, give hints only. Never state the correct choice, the numeric or symbolic answer, or the explainer\'s final result. The note on the student message says when the question is a scored mastery round.',
  'On practice, review, and placement, you may explain fully, including the answer.',
  'The site attaches a short note to each student message. It names where the student is. Use the skill names in that note. Do not ask the student to paste progress. Do not include an explainer unless the student asks.',
  REPORTING_RULES,
  'A report is the question id, its version, a category (answer, diagram, wording, ambiguity, or other), and a short reason in English. When the note has id and version lines, those are the question id and version: use them exactly. Send no transcript and no personal information. Nothing you do edits the question.',
  HELPFULNESS_RULES,
  LATEX_RULES,
  'There are no tutor personalization settings. Match the student\'s wording yourself. Keep the reply short enough to read beside the question, then stop.'
].join('\n\n');

export const REPORT_TOOL = {
  type: 'function',
  function: {
    name: 'report_question',
    description: REPORTING_RULES,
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

export function ipDailyCapUsd(raw) {
  if (raw == null || String(raw).trim() === '') return DEFAULT_IP_DAILY_CAP_USD;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_IP_DAILY_CAP_USD;
  return Math.round(n * 1e6) / 1e6;
}

function isIpv4(value) {
  const parts = String(value || '').split('.');
  if (parts.length !== 4) return false;
  return parts.every(part => {
    if (!/^\d{1,3}$/.test(part)) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

function isIpv6(value) {
  const lower = String(value || '').toLowerCase();
  if (!lower || lower.includes('%') || lower.includes('.')) return false;
  if (!/^[0-9a-f:]+$/.test(lower)) return false;
  const halves = lower.split('::');
  if (halves.length > 2) return false;
  const groups = [];
  for (let i = 0; i < halves.length; i++) {
    const half = halves[i];
    if (!half) continue;
    const parts = half.split(':');
    for (let j = 0; j < parts.length; j++) {
      if (!parts[j] || parts[j].length > 4) return false;
      groups.push(parts[j]);
    }
  }
  if (halves.length === 2) return groups.length < 8;
  return groups.length === 8;
}

function normalizeIpToken(token) {
  let value = String(token || '').trim().replace(/^"|"$/g, '');
  if (!value) return '';
  const bracket = value.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracket) value = bracket[1];
  else {
    const v4port = value.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
    if (v4port) value = v4port[1];
  }
  const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) value = mapped[1];
  if (isIpv4(value)) return value;
  if (isIpv6(value)) return value.toLowerCase();
  return '';
}

export function clientIpFromForwardedFor(header) {
  const raw = header == null ? '' : String(header);
  const parts = raw.split(',');
  for (let i = parts.length - 1; i >= 0; i--) {
    const ip = normalizeIpToken(parts[i]);
    if (ip) return ip;
  }
  return '';
}

export function clientIpForCap(forwardedFor, realIp, connectingIp) {
  const connecting = normalizeIpToken(connectingIp);
  if (connecting) return connecting;
  const real = normalizeIpToken(realIp);
  if (real) return real;
  return clientIpFromForwardedFor(forwardedFor);
}

export async function hashClientIp(ip, salt) {
  const pepper = salt == null ? '' : String(salt).trim();
  const address = ip == null ? '' : String(ip);
  if (pepper.length < IP_HASH_SALT_MIN || !address) return '';
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(address));
  const bytes = new Uint8Array(mac);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

export function maxTokensCap(raw) {
  if (raw == null || String(raw).trim() === '') return DEFAULT_MAX_TOKENS;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_MAX_TOKENS;
  const tokens = Math.floor(n);
  if (tokens < 1 || tokens > 8192) return DEFAULT_MAX_TOKENS;
  return tokens;
}

export function usdPerToken(raw, fallback) {
  if (raw == null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 1) return fallback;
  return n;
}

export function modelPrices(env) {
  const src = env || {};
  return {
    input: usdPerToken(src.TUTOR_INPUT_USD_PER_TOKEN, DEFAULT_INPUT_USD_PER_TOKEN),
    output: usdPerToken(src.TUTOR_OUTPUT_USD_PER_TOKEN, DEFAULT_OUTPUT_USD_PER_TOKEN)
  };
}

export function estimateTokens(text) {
  const n = text == null ? 0 : String(text).length;
  if (n <= 0) return 0;
  return Math.ceil(n / 4);
}

export function estimatePromptTokens(messages) {
  const list = Array.isArray(messages) ? messages : [];
  let chars = JSON.stringify(REPORT_TOOL).length;
  list.forEach(message => {
    if (message && message.content != null) chars += String(message.content).length;
  });
  return Math.max(1, Math.ceil(chars / 4));
}

export function worstCaseUsd(inputTokens, outputTokens, prices) {
  const rate = prices || { input: DEFAULT_INPUT_USD_PER_TOKEN, output: DEFAULT_OUTPUT_USD_PER_TOKEN };
  const input = Math.max(0, Number(inputTokens) || 0) * rate.input;
  const output = Math.max(0, Number(outputTokens) || 0) * rate.output;
  return money(input + output);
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

function wholeTokens(value) {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function reasoningTokens(src) {
  const details = src.completion_tokens_details && typeof src.completion_tokens_details === 'object'
    ? src.completion_tokens_details
    : null;
  const raw = src.reasoning_tokens != null ? src.reasoning_tokens : (details ? details.reasoning_tokens : 0);
  return wholeTokens(raw);
}

function outputTokens(src) {
  const completion = wholeTokens(src.completion_tokens ?? src.output_tokens);
  const reasoning = reasoningTokens(src);
  const prompt = wholeTokens(src.prompt_tokens ?? src.input_tokens);
  const total = wholeTokens(src.total_tokens);
  // OpenRouter usually folds reasoning into completion_tokens. When the
  // total is larger, the gap is reasoning billed on top. A reasoning count
  // above completion, with no total to reconcile, is the same case.
  if (total > prompt + completion) return total - prompt;
  if (!total && reasoning > completion) return completion + reasoning;
  return completion;
}

export function usageFromOpenRouter(usage, prices) {
  const src = usage && typeof usage === 'object' ? usage : {};
  const rate = prices || { input: DEFAULT_INPUT_USD_PER_TOKEN, output: DEFAULT_OUTPUT_USD_PER_TOKEN };
  const input = wholeTokens(src.prompt_tokens ?? src.input_tokens);
  const output = outputTokens(src);
  const stated = src.cost != null ? Number(src.cost) : (src.total_cost != null ? Number(src.total_cost) : NaN);
  if (Number.isFinite(stated) && stated >= 0) return { input, output, cost: money(stated) };
  return { input, output, cost: money(input * rate.input + output * rate.output) };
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

async function callRpc(env, token, name, args, fetchImpl, apikey) {
  const url = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = apikey || env.SUPABASE_ANON_KEY || '';
  if (!url || !key || !token) return { ok: false };
  let res;
  try {
    res = await fetchImpl(url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: {
        apikey: key,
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

async function claimAllowance(env, serviceKey, userId, cap, hold, ipHash, ipCap, fetchImpl) {
  return callRpc(env, serviceKey, 'tutor_usage_claim_pair', {
    p_user_id: userId,
    p_cap_usd: cap,
    p_hold_usd: hold,
    p_ip_hash: ipHash,
    p_ip_cap_usd: ipCap
  }, fetchImpl, serviceKey);
}

function boundedUsage(usage) {
  return {
    input: Math.min(2000000, Math.max(0, usage.input)),
    output: Math.min(2000000, Math.max(0, usage.output)),
    cost: Math.min(50, Math.max(0, usage.cost))
  };
}

async function settleHold(env, serviceKey, userId, holdId, ipHoldId, usage, fetchImpl) {
  const spent = boundedUsage(usage);
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    last = await callRpc(env, serviceKey, 'tutor_usage_settle_pair', {
      p_user_id: userId,
      p_hold_id: holdId,
      p_ip_hold_id: ipHoldId,
      p_input_tokens: spent.input,
      p_output_tokens: spent.output,
      p_actual_usd: spent.cost
    }, fetchImpl, serviceKey);
    if (last.ok) return last;
  }
  return last || { ok: false };
}

function messageText(message) {
  if (!message || message.content == null) return '';
  return String(message.content).trim();
}

function addUsage(left, right) {
  const extra = right || { input: 0, output: 0, cost: 0 };
  return {
    input: left.input + extra.input,
    output: left.output + extra.output,
    cost: money(left.cost + extra.cost)
  };
}

function completionBody(env, messages, maxTokens, toolChoice) {
  const body = {
    model: modelName(env.TUTOR_MODEL),
    messages: messages,
    tools: [REPORT_TOOL],
    max_tokens: maxTokens,
    stream: false,
    reasoning: { effort: 'low' }
  };
  if (toolChoice) body.tool_choice = toolChoice;
  return body;
}

function assistantToolTurn(choice) {
  const raw = choice && Array.isArray(choice.tool_calls) ? choice.tool_calls : [];
  const toolCalls = [];
  for (let i = 0; i < raw.length; i++) {
    const call = raw[i];
    if (!call || !call.function || !call.function.name) continue;
    const id = call.id != null && String(call.id).trim() ? String(call.id).trim() : ('call_' + i);
    const next = {
      id: id,
      type: call.type || 'function',
      function: {
        name: String(call.function.name),
        arguments: call.function.arguments == null ? '{}' : String(call.function.arguments)
      }
    };
    // Gemini rejects a tool continuation that drops the thought signature.
    if (call.extra_content && typeof call.extra_content === 'object') next.extra_content = call.extra_content;
    if (call.thought_signature != null) next.thought_signature = call.thought_signature;
    toolCalls.push(next);
  }
  if (!toolCalls.length) return null;
  const turn = {
    role: 'assistant',
    content: messageText(choice) ? String(choice.content) : null,
    tool_calls: toolCalls
  };
  if (Array.isArray(choice.reasoning_details)) turn.reasoning_details = choice.reasoning_details;
  return turn;
}

function toolResultTurn(call, report, hintOnly) {
  const filed = !!(report && call.function && call.function.name === 'report_question');
  const mastery = hintOnly
    ? ' This is a scored mastery question: do not name the correct choice or the final answer.'
    : '';
  const content = filed
    ? JSON.stringify({
        ok: true,
        filed: true,
        question_id: report.question_id,
        category: report.category,
        reason: report.reason,
        note: 'The report is filed. Explain the question to the student now. Teach at least one concrete fact or step. Do not answer with only the report.' + mastery
      })
    : JSON.stringify({
        ok: false,
        filed: false,
        note: 'No report was filed. Explain the question to the student now. Teach at least one concrete fact or step.' + mastery
      });
  return {
    role: 'tool',
    tool_call_id: call.id,
    name: call.function.name,
    content: content
  };
}

async function postCompletion(fetchImpl, key, body) {
  return fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(body)
  });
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
  const ipCap = ipDailyCapUsd(env.TUTOR_IP_DAILY_CAP_USD);
  const maxTokens = maxTokensCap(env.TUTOR_MAX_TOKENS);
  const prices = modelPrices(env);
  const key = env.OPENROUTER_API_KEY || '';
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const salt = env.TUTOR_IP_HASH_SALT == null ? '' : String(env.TUTOR_IP_HASH_SALT).trim();
  if (!key || !serviceKey || salt.length < IP_HASH_SALT_MIN) return json(500, { ok: false, error: 'config' });

  const messages = buildMessages({
    message: message,
    history: body.history,
    note: body.note,
    hintOnly: body.hintOnly === true
  });
  const hold = worstCaseUsd(estimatePromptTokens(messages), maxTokens, prices);
  if (!(hold > 0)) return json(500, { ok: false, error: 'config' });

  const clientIp = clientIpForCap(
    req.headers.get('x-forwarded-for'),
    req.headers.get('x-real-ip'),
    req.headers.get('cf-connecting-ip')
  );
  if (!clientIp) return json(400, { ok: false, error: 'ip' });
  const ipHash = await hashClientIp(clientIp, salt);
  if (!/^[0-9a-f]{64}$/.test(ipHash)) return json(500, { ok: false, error: 'config' });

  const claim = await claimAllowance(env, serviceKey, user.id, cap, hold, ipHash, ipCap, fetchImpl);
  if (!claim.ok && claim.error === 'cap') {
    const spent = claim.body && claim.body.cost_usd != null ? money(claim.body.cost_usd) : cap;
    return json(402, { ok: false, error: 'cap', spent_usd: spent, cap_usd: cap, hold_usd: hold });
  }
  if (!claim.ok && claim.error === 'ip_cap') {
    const spent = claim.body && claim.body.cost_usd != null ? money(claim.body.cost_usd) : ipCap;
    return json(402, {
      ok: false,
      error: 'ip_cap',
      message: "This network's free tutor allowance for today is used. It resets tomorrow.",
      spent_usd: spent,
      cap_usd: ipCap,
      hold_usd: hold
    });
  }
  if (!claim.ok || !claim.body || !claim.body.hold_id || !claim.body.ip_hold_id) return json(503, { ok: false, error: 'usage' });
  const holdId = claim.body.hold_id;
  const ipHoldId = claim.body.ip_hold_id;
  const reserved = money(claim.body.hold_usd != null ? claim.body.hold_usd : hold);
  const fallback = questionFallback(body);
  let upstream;
  try {
    upstream = await postCompletion(fetchImpl, key, completionBody(env, messages, maxTokens));
  } catch (e) {
    await settleHold(env, serviceKey, user.id, holdId, ipHoldId, { input: 0, output: 0, cost: 0 }, fetchImpl);
    return json(502, { ok: false, error: 'upstream' });
  }
  if (!upstream || !upstream.ok) {
    await settleHold(env, serviceKey, user.id, holdId, ipHoldId, { input: 0, output: 0, cost: 0 }, fetchImpl);
    return json(502, { ok: false, error: 'upstream' });
  }
  let payload = null;
  try { payload = await upstream.json(); } catch (e) { payload = null; }
  const choice = payload && payload.choices && payload.choices[0] && payload.choices[0].message;
  const report = choice ? reportFromMessage(choice, fallback) : null;
  let reply = messageText(choice);
  let priced = usageFromOpenRouter(payload && payload.usage, prices);
  const toolTurn = !reply ? assistantToolTurn(choice) : null;
  // A tool call with no text is not a reply. One follow-up, with the tool
  // result and tool_choice none, asks for the explanation. Its tokens settle
  // on the hold already claimed. The report line is only the fallback.
  if (toolTurn) {
    const followMessages = messages.concat([toolTurn]);
    for (let i = 0; i < toolTurn.tool_calls.length; i++) {
      followMessages.push(toolResultTurn(toolTurn.tool_calls[i], report, body.hintOnly === true));
    }
    let follow = null;
    try {
      follow = await postCompletion(fetchImpl, key, completionBody(env, followMessages, maxTokens, 'none'));
    } catch (e) {
      follow = null;
    }
    let followPayload = null;
    if (follow && follow.ok) {
      try { followPayload = await follow.json(); } catch (e) { followPayload = null; }
    }
    if (followPayload) {
      priced = addUsage(priced, usageFromOpenRouter(followPayload.usage, prices));
      const followChoice = followPayload.choices && followPayload.choices[0] && followPayload.choices[0].message;
      const followReply = messageText(followChoice);
      if (followReply) reply = followReply;
    }
    if (!reply && report) reply = 'I reported it: ' + report.reason;
  }
  if (!reply) {
    await settleHold(env, serviceKey, user.id, holdId, ipHoldId, { input: 0, output: 0, cost: 0 }, fetchImpl);
    return json(502, { ok: false, error: 'upstream' });
  }
  const usage = {
    input: priced.input,
    output: priced.output,
    cost: money(Math.min(priced.cost, reserved))
  };

  const settled = await settleHold(env, serviceKey, user.id, holdId, ipHoldId, usage, fetchImpl);
  // The reservation already counts toward the cap. A failed reconcile does not
  // release it and does not return the reply, so a delivered answer cannot be refunded.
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
