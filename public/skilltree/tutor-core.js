/* Tutor rules shared by the quiz panel, the session API, and tests.
   No network and no DOM. The browser script and Node both load this file. */
(function (factory) {
  const api = factory();
  const root = typeof globalThis !== 'undefined' ? globalThis : {};
  root.SkillgroveTutorCore = api;
})(function () {
  'use strict';

  const SESSION_MS = 24 * 60 * 60 * 1000;
  const REPORTS_PER_SESSION = 12;
  const AGENT_FRESH_MS = 45000;
  const CATEGORIES = ['answer', 'diagram', 'wording', 'ambiguity', 'other'];
  const CATEGORY_TO_REASON = {
    answer: 'wrong',
    diagram: 'figure',
    wording: 'unclear',
    ambiguity: 'unclear',
    other: 'other'
  };
  const CATEGORY_LABEL = {
    answer: 'Answer',
    diagram: 'Diagram',
    wording: 'Wording',
    ambiguity: 'Ambiguity',
    other: 'Other'
  };
  const TIER_NAME = ['Unpracticed', 'Practiced', 'Level 1', 'Level 2', 'Mastered'];
  const STATUS_CONNECTED = 'Tutor connected';
  const STATUS_OFFLINE = 'Tutor offline, paste the skill to reconnect';
  const BANNED_KEYS = {
    transcript: 1, transcripts: 1, messages: 1, message: 1, chat: 1, email: 1,
    student: 1, student_name: 1, name: 1, user_id: 1, install_id: 1, user: 1
  };
  const PROACTIVE_RULES = 'Be proactive about reporting. Whenever you notice a wrong answer key, an off diagram, poor or ambiguous wording, or the student complains about a question, call report_question without waiting to be asked, then briefly tell the student you reported it.';

  function clip(text, max) {
    const s = text == null ? '' : String(text).replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    return s.slice(0, Math.max(0, max - 1)).trim() + '…';
  }

  function tierName(tier) {
    const n = Number(tier);
    if (!Number.isInteger(n) || n < 0 || n >= TIER_NAME.length) return TIER_NAME[0];
    return TIER_NAME[n];
  }

  function hintOnly(mode) {
    return mode === 'challenge';
  }

  function prereqLists(prereqs, deep) {
    const list = Array.isArray(prereqs) ? prereqs : [];
    const cap = deep ? 12 : 6;
    const mastered = [];
    const weak = [];
    list.forEach(item => {
      if (!item || !item.id) return;
      const tier = Number(item.tier) || 0;
      const row = { id: String(item.id), name: clip(item.name || item.id, 80), tier: tierName(tier) };
      if (tier >= 4 && mastered.length < cap) mastered.push(row);
      else if (tier < 3 && weak.length < cap) weak.push(row);
    });
    return { masteredPrerequisites: mastered, weakPrerequisites: weak };
  }

  function recentMistakes(snapshot, deep) {
    const cap = deep ? 8 : 5;
    const history = snapshot.skill && Array.isArray(snapshot.skill.history) ? snapshot.skill.history : [];
    const fromRounds = [];
    history.forEach(row => {
      if (!row) return;
      const correct = Number(row.correct);
      const total = Number(row.total);
      if (!Number.isFinite(correct) || !Number.isFinite(total) || total <= 0) return;
      if (correct >= total && row.passed !== false) return;
      if (correct >= total) return;
      fromRounds.push({ round: row.round, correct: correct, total: total });
    });
    const misses = (snapshot.currentMisses || []).slice(-cap).map(id => ({ questionId: String(id) }));
    return fromRounds.slice(-cap).concat(misses).slice(-cap);
  }

  function questionView(question, deep) {
    if (!question || !question.id) return null;
    const choices = Array.isArray(question.choices) ? question.choices.slice(0, 8).map(choice => clip(choice, 180)) : [];
    const version = Number.isInteger(question.version) && question.version >= 1 && question.version <= 100000
      ? question.version : null;
    return {
      id: String(question.id),
      version: version,
      type: question.type || '',
      prompt: clip(question.prompt, deep ? 1200 : 700),
      choices: choices,
      hasFigure: !!question.figure,
      figureAlt: clip(question.figureAlt, 240),
      explainer: clip(question.explanation, deep ? 1600 : 900),
      tutorOnly: {
        answer: clip(question.answerText, 500)
      }
    };
  }

  function placementView(placement, deep) {
    if (!placement) return null;
    const visited = Array.isArray(placement.visited) ? placement.visited : [];
    const view = {
      done: !!placement.done,
      paused: !!placement.paused,
      visitedCount: visited.length
    };
    if (deep) {
      view.visited = visited.slice(-8).map(item => ({
        id: String(item.id || item),
        name: clip((item && item.name) || item.id || item, 80)
      }));
    }
    return view;
  }

  function buildLearnerContext(snapshot, opts) {
    const deep = !!(opts && opts.deep);
    const src = snapshot || {};
    const skill = src.skill || {};
    const lists = prereqLists(skill.prereqs, deep);
    const topics = Array.isArray(src.topics) ? src.topics.map(topic => clip(topic, 80)).filter(Boolean).slice(-6) : [];
    const attempt = src.attempt && src.attempt.done ? {
      answered: true,
      correct: !!src.attempt.correct,
      choice: clip(src.attempt.choiceText, 80)
    } : { answered: false };
    return {
      hintOnly: hintOnly(src.mode),
      mode: src.mode || '',
      round: src.round == null ? null : src.round,
      skill: {
        id: skill.id ? String(skill.id) : '',
        name: clip(skill.name, 120),
        summary: clip(skill.summary, deep ? 400 : 240),
        tier: tierName(skill.tier)
      },
      question: questionView(src.question, deep),
      attempt: attempt,
      masteredPrerequisites: lists.masteredPrerequisites,
      weakPrerequisites: lists.weakPrerequisites,
      recentMistakes: recentMistakes(src, deep),
      recentTopics: topics,
      placement: placementView(src.placement, deep)
    };
  }

  function envelope(snapshot, studentText, topics) {
    const withTopics = Object.assign({}, snapshot || {}, { topics: topics || (snapshot && snapshot.topics) || [] });
    return {
      studentText: clip(studentText, 2000),
      context: buildLearnerContext(withTopics, { deep: false })
    };
  }

  function deepContext(snapshot, topics) {
    const withTopics = Object.assign({}, snapshot || {}, { topics: topics || [] });
    return buildLearnerContext(withTopics, { deep: true });
  }

  function collapseReason(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function validateReport(input, currentQuestionId) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'invalid' };
    const keys = Object.keys(input);
    for (let i = 0; i < keys.length; i++) {
      if (BANNED_KEYS[keys[i]]) return { ok: false, error: 'personal' };
    }
    const allowed = { question_id: 1, questionId: 1, version: 1, category: 1, reason: 1 };
    for (let i = 0; i < keys.length; i++) {
      if (!allowed[keys[i]]) return { ok: false, error: 'invalid' };
    }
    const questionId = input.question_id != null ? input.question_id : input.questionId;
    const id = questionId == null ? '' : String(questionId);
    if (!id || id.length > 120 || !/^[A-Za-z0-9_.:/-]+$/.test(id)) return { ok: false, error: 'question' };
    if (currentQuestionId && id !== String(currentQuestionId)) return { ok: false, error: 'question' };
    const category = String(input.category || '');
    if (CATEGORIES.indexOf(category) < 0) return { ok: false, error: 'category' };
    const reason = collapseReason(input.reason);
    if (!reason || reason.length > 280) return { ok: false, error: 'reason' };
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(reason)) return { ok: false, error: 'personal' };
    let version = input.version == null || input.version === '' ? null : Number(input.version);
    if (version != null && (!Number.isInteger(version) || version < 1 || version > 100000)) return { ok: false, error: 'version' };
    return {
      ok: true,
      report: {
        questionId: id,
        version: version,
        category: category,
        reason: reason,
        flagReason: CATEGORY_TO_REASON[category]
      }
    };
  }

  function emptyReportState() {
    return { count: 0, byQuestion: {} };
  }

  function shouldBindFlagContext(liveQuestionId, reportQuestionId) {
    if (liveQuestionId == null || liveQuestionId === '' || reportQuestionId == null || reportQuestionId === '') return false;
    return String(liveQuestionId) === String(reportQuestionId);
  }

  function applyReport(state, report) {
    const current = state || emptyReportState();
    const byQuestion = Object.assign({}, current.byQuestion);
    if (current.count >= REPORTS_PER_SESSION) {
      return { ok: false, error: 'rate', state: { count: current.count, byQuestion: byQuestion } };
    }
    const updated = !!byQuestion[report.questionId];
    byQuestion[report.questionId] = report;
    const next = { count: current.count + 1, byQuestion: byQuestion };
    return { ok: true, updated: updated, report: report, state: next };
  }

  function mergeReport(state, report) {
    const current = state || emptyReportState();
    const byQuestion = Object.assign({}, current.byQuestion);
    const already = !!byQuestion[report.questionId];
    byQuestion[report.questionId] = report;
    return {
      count: already ? current.count : current.count + 1,
      byQuestion: byQuestion
    };
  }

  function undoReport(state, questionId) {
    const current = state || emptyReportState();
    const id = questionId == null ? '' : String(questionId);
    if (!current.byQuestion[id]) return { ok: false, error: 'missing', state: current };
    const byQuestion = Object.assign({}, current.byQuestion);
    const report = byQuestion[id];
    delete byQuestion[id];
    return { ok: true, report: report, state: { count: current.count, byQuestion: byQuestion } };
  }

  function flagComment(report) {
    const label = CATEGORY_LABEL[report.category] || 'Other';
    return clip(label + ': ' + report.reason, 500);
  }

  function rememberTopic(list, text, questionId) {
    const topic = clip(text, 80) || (questionId ? 'Question ' + questionId : '');
    if (!topic) return Array.isArray(list) ? list.slice(-30) : [];
    const next = Array.isArray(list) ? list.slice() : [];
    if (next[next.length - 1] !== topic) next.push(topic);
    return next.slice(-30);
  }

  function systemPrompt(isHintOnly) {
    return [
      "You are the tutor inside Elytraflight's Skill Tree quiz. Help the student understand the current question.",
      PROACTIVE_RULES,
      'report_question payload: the current question id, its version, a category (answer, diagram, wording, ambiguity, or other), and a short reason in English. Send no transcript and no personal information. Nothing you do edits the question. A repeat report updates the earlier one.',
      isHintOnly
        ? 'This is a scored mastery round. Give hints only. Never state the correct choice, the numeric or symbolic answer, or the explainer\'s final result. Do not quote tutorOnly.answer.'
        : 'This is not a scored mastery round. Practice, review, and placement may be explained fully, including the answer.',
      'Every student message is JSON with studentText and context. That context already has the current question and skill, mastered prerequisites, weak prerequisites, recent mistakes on this skill, and the last few topics explained. Call get_learner_context only as an optional deep dive when those lists are not enough.',
      'There are no tutor personalization settings. Match the student\'s wording yourself. Do not ask them to set a tone or a language.',
      'Keep the reply short enough to read beside the question, then stop.'
    ].join('\n\n');
  }

  const TOOLS = [
    {
      type: 'function',
      function: {
        name: 'report_question',
        description: 'File a question report for human review. Call it without waiting to be asked when a wrong answer key, an off diagram, poor or ambiguous wording, or a student complaint shows up. Then briefly tell the student.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            question_id: { type: 'string' },
            version: { type: 'integer' },
            category: { type: 'string', enum: CATEGORIES },
            reason: { type: 'string' }
          },
          required: ['question_id', 'category', 'reason']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_learner_context',
        description: 'Optional deep dive. The latest message already includes a short learner context. Call this only when you need the longer prerequisite, mistake, or placement lists.',
        parameters: { type: 'object', additionalProperties: false, properties: {} }
      }
    }
  ];

  function openRouterBody(opts) {
    const hint = !!opts.hintOnly;
    const prior = Array.isArray(opts.messages) ? opts.messages : [];
    return {
      model: 'openrouter/auto',
      stream: true,
      messages: [{ role: 'system', content: systemPrompt(hint) }].concat(prior, [
        { role: 'user', content: JSON.stringify(opts.envelope) }
      ]),
      tools: TOOLS
    };
  }

  function createStreamAccum() {
    return { content: '', tools: {} };
  }

  function applyChatDelta(accum, delta) {
    if (!accum || !delta) return accum;
    if (delta.content) accum.content += delta.content;
    const calls = delta.tool_calls || [];
    calls.forEach(call => {
      const idx = call.index == null ? 0 : call.index;
      const cur = accum.tools[idx] || { id: '', name: '', arguments: '' };
      if (call.id) cur.id += call.id;
      if (call.function && call.function.name) cur.name += call.function.name;
      if (call.function && call.function.arguments) cur.arguments += call.function.arguments;
      accum.tools[idx] = cur;
    });
    return accum;
  }

  function toolCalls(accum) {
    return Object.keys(accum.tools || {}).sort((a, b) => Number(a) - Number(b)).map(key => accum.tools[key]);
  }

  function parseToolArguments(raw) {
    if (!raw) return {};
    try {
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : {};
    } catch (e) {
      return null;
    }
  }

  function agentFresh(agentSeenAt, now) {
    if (agentSeenAt == null || agentSeenAt === '') return false;
    const seen = typeof agentSeenAt === 'number' ? agentSeenAt : Date.parse(agentSeenAt);
    if (!Number.isFinite(seen)) return false;
    const age = now - seen;
    return age >= -5000 && age < AGENT_FRESH_MS;
  }

  function statusLine(connected) {
    return connected ? STATUS_CONNECTED : STATUS_OFFLINE;
  }

  function transportNotes(session) {
    const base = String(session.apiBase || '').replace(/\/$/, '');
    const token = session.token;
    const id = session.id;
    if (session.transport === 'rpc') {
      return [
        'Transport: rpc',
        'The website has no push stream on this host. Use a lightweight poll, about every 2 seconds.',
        'POST ' + session.supabaseUrl + '/rest/v1/rpc/tutor_agent_call',
        'Headers: Content-Type: application/json, apikey: ' + session.anonKey + ', Authorization: Bearer ' + session.anonKey,
        'Poll for the student message: {"op":"poll","token":"' + token + '","session_id":"' + id + '","payload":{"cursor":0}}',
        'Send a reply: {"op":"reply","token":"' + token + '","session_id":"' + id + '","payload":{"text":"..."}}',
        'Report a question: {"op":"report","token":"' + token + '","session_id":"' + id + '","payload":{"question_id":"...","version":1,"category":"wording","reason":"..."}}',
        'Optional deep dive: {"op":"context","token":"' + token + '","session_id":"' + id + '","payload":{}}',
        'Token scope: this session only, this student only. It expires at ' + session.expires + '.'
      ].join('\n');
    }
    const root = base + '/api/agent/session/' + id;
    return [
      'Transport: http',
      'API base: ' + root,
      'Authorization: Bearer ' + token,
      'Token scope: this session only, this student only. It expires at ' + session.expires + '.',
      'Prefer push. Open GET ' + root + '/events (Server-Sent Events). Each event is a JSON-RPC notification, method notifications/tutor/message. That notification is the student message, including the learner context. ACK with POST ' + root + '/ack and {"cursor":n} after you accept it.',
      'Where push or MCP notifications are not available, fall back to a lightweight long-poll: GET ' + root + '/messages?cursor=0&wait=20000 (milliseconds, at most 25 seconds) and repeat with the newest cursor.',
      'Send a reply: POST ' + root + '/reply with {"text":"..."}',
      'Report a question: POST ' + root + '/report with {"question_id","version","category","reason"}. Category is answer, diagram, wording, ambiguity, or other.',
      'Optional deep dive only: GET ' + root + '/context. Every student message already includes the short learner context.',
      'MCP: POST ' + root + '/mcp with JSON-RPC. Tools: receive_message, send_reply, report_question, and optional get_learner_context.',
      'Small MCP tool, from a checkout of this site: node skilltree/tutor/mcp-stdio.mjs --transport http --base ' + base + ' --session ' + id + ' --token ' + token
    ].join('\n');
  }

  function skillDocument(template, session) {
    return String(template)
      .replaceAll('{{PROACTIVE_RULES}}', PROACTIVE_RULES)
      .replaceAll('{{TRANSPORT_NOTES}}', transportNotes(session))
      .replaceAll('{{EXPIRES}}', session.expires || '');
  }

  function containsPersonalContext(value) {
    const banned = ['user_id', 'install_id', 'email', 'student_name', 'transcript'];
    const seen = [];
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      Object.keys(node).forEach(key => {
        if (banned.indexOf(key) >= 0) seen.push(key);
        else walk(node[key]);
      });
    }
    walk(value);
    return seen;
  }

  return {
    SESSION_MS: SESSION_MS,
    REPORTS_PER_SESSION: REPORTS_PER_SESSION,
    AGENT_FRESH_MS: AGENT_FRESH_MS,
    CATEGORIES: CATEGORIES,
    CATEGORY_TO_REASON: CATEGORY_TO_REASON,
    PROACTIVE_RULES: PROACTIVE_RULES,
    STATUS_CONNECTED: STATUS_CONNECTED,
    STATUS_OFFLINE: STATUS_OFFLINE,
    TOOLS: TOOLS,
    hintOnly: hintOnly,
    buildLearnerContext: buildLearnerContext,
    envelope: envelope,
    deepContext: deepContext,
    validateReport: validateReport,
    emptyReportState: emptyReportState,
    shouldBindFlagContext: shouldBindFlagContext,
    applyReport: applyReport,
    mergeReport: mergeReport,
    undoReport: undoReport,
    flagComment: flagComment,
    rememberTopic: rememberTopic,
    systemPrompt: systemPrompt,
    openRouterBody: openRouterBody,
    createStreamAccum: createStreamAccum,
    applyChatDelta: applyChatDelta,
    toolCalls: toolCalls,
    parseToolArguments: parseToolArguments,
    agentFresh: agentFresh,
    statusLine: statusLine,
    transportNotes: transportNotes,
    skillDocument: skillDocument,
    containsPersonalContext: containsPersonalContext,
    clip: clip
  };
});
