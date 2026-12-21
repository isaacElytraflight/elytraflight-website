/* Tutor rules shared by the quiz panel, the session API, and tests.
   No network and no DOM. The browser script and Node both load this file. */
(function (factory) {
  const api = factory();
  const root = typeof globalThis !== 'undefined' ? globalThis : {};
  root.ElytraTutorCore = api;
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
  // Copied from skilltree/supabase/functions/tutor-proxy/logic.mjs. Keep the text identical.
  const REPORTING_RULES = 'Call report_question only when the student explicitly says the question, the answer key, the diagram, or the wording is wrong, or complains about it, or when you can quote a concrete error visible in the question text or the choices themselves. Never report because the student is confused, unsure, guessing, reasoning, or answered wrong. In a scored mastery round, never claim the answer key is wrong, because you can\'t see it. Report at most once per question, and always explain the question to the student too.';
  const HELPFULNESS_RULES = 'When the student says they don\'t understand, restate in plain words what the question asks and teach the one or two concepts they need. When the student offers reasoning, say clearly which parts are right or wrong and why. Correcting a misconception is allowed in mastery. Naming the correct choice or the final answer is not. When the student asks for your reasoning, give it. Do not ask an empty Socratic question. Every reply teaches at least one concrete fact or step, and may end with one guiding question.';
  const LATEX_RULES = 'When a reply needs math, write LaTeX. Use \\( ... \\) for inline math and \\[ ... \\] for a display equation. Never use $ as a math delimiter. Do not use raw HTML. Leave a price such as $5 as plain text.';
  const PROACTIVE_RULES = REPORTING_RULES;

  function clip(text, max) {
    const s = text == null ? '' : String(text).replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    return s.slice(0, Math.max(0, max - 1)).trim() + '…';
  }

  function clipMessage(text, max) {
    let s = text == null ? '' : String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    s = s.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (s.length <= max) return s;
    return s.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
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

  function systemPrompt(isHintOnly) {
    return [
      "You are the tutor inside Elytraflight's Skill Tree quiz. Help the student understand the current question.",
      PROACTIVE_RULES,
      HELPFULNESS_RULES,
      LATEX_RULES,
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
        description: REPORTING_RULES,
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
      .replaceAll('{{HELPFULNESS_RULES}}', HELPFULNESS_RULES)
      .replaceAll('{{TRANSPORT_NOTES}}', transportNotes(session))
      .replaceAll('{{EXPIRES}}', session.expires || '');
  }

  const DISCUSSION_NODE_LIMIT = 80;
  const DISCUSSION_PATH_LIMIT = 8;
  const DISCUSSION_GAP_X = 40;
  const DISCUSSION_GAP_Y = 46;
  const DISCUSSION_PAD = 16;

  function emptyDiscussion() {
    return { seq: 0, nodes: [], selectedId: null, branchTipId: null };
  }

  function discussionMap(nodes) {
    const map = Object.create(null);
    (nodes || []).forEach(node => {
      if (node && node.id) map[node.id] = node;
    });
    return map;
  }

  function discussionChildren(nodes, id) {
    return (nodes || []).filter(node => node.parentId === id).sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
  }

  function discussionLatest(tree, id) {
    const nodes = tree && Array.isArray(tree.nodes) ? tree.nodes : [];
    const map = discussionMap(nodes);
    if (!id || !map[id]) return null;
    let cur = id;
    const seen = Object.create(null);
    while (cur && !seen[cur]) {
      seen[cur] = 1;
      const kids = discussionChildren(nodes, cur);
      if (!kids.length) return cur;
      cur = kids[kids.length - 1].id;
    }
    return cur;
  }

  function discussionAttachId(tree) {
    const nodes = tree && Array.isArray(tree.nodes) ? tree.nodes : [];
    const map = discussionMap(nodes);
    if (tree && tree.selectedId && map[tree.selectedId]) return tree.selectedId;
    if (tree && tree.branchTipId && map[tree.branchTipId]) return tree.branchTipId;
    return null;
  }

  function discussionIdOk(id) {
    return typeof id === 'string' && /^n[1-9][0-9]{0,8}$/.test(id);
  }

  function pairFieldText(value) {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object' && typeof value.text === 'string') return value.text;
    return '';
  }

  // Pair-shaped saves stored one turn on a node: the learner ask plus the tutor reply.
  function legacyPairAsk(item) {
    const named = pairFieldText(item.ask) || pairFieldText(item.student) || pairFieldText(item.user);
    if (named) return named;
    if (item.role === 'tutor') return '';
    return pairFieldText(item.text);
  }

  function legacyPairReply(item) {
    return pairFieldText(item.reply) || pairFieldText(item.tutor) || pairFieldText(item.assistant);
  }

  function isLegacyPairNode(item) {
    if (!item || typeof item !== 'object') return false;
    const reply = legacyPairReply(item);
    if (item.role === 'student' || item.role === 'tutor') return !!reply;
    return !!(legacyPairAsk(item) || reply);
  }

  function nextDiscussionSeq(seq, used) {
    let next = seq;
    do {
      next += 1;
    } while (used['n' + next]);
    used['n' + next] = 1;
    return next;
  }

  // Split each legacy pair into a learner node and a tutor child. Children that
  // pointed at the pair now point at the reply, so later turns stay above it.
  function expandLegacyDiscussion(raw) {
    const incoming = Array.isArray(raw.nodes) ? raw.nodes : [];
    const used = Object.create(null);
    let seq = Number(raw.seq);
    if (!Number.isInteger(seq) || seq < 0 || seq > 100000000) seq = 0;
    incoming.forEach(item => {
      if (!item || !discussionIdOk(item.id) || used[item.id]) return;
      used[item.id] = 1;
      const n = Number(item.id.slice(1));
      if (n > seq) seq = n;
    });
    const replyOf = Object.create(null);
    const expanded = [];
    incoming.forEach(item => {
      if (!item || typeof item !== 'object') return;
      if (!isLegacyPairNode(item)) {
        expanded.push(item);
        return;
      }
      const ask = clipMessage(legacyPairAsk(item), 8000);
      const reply = clipMessage(legacyPairReply(item), 8000);
      if (!ask && !reply) return;
      let id = discussionIdOk(item.id) ? item.id : '';
      if (!id) {
        seq = nextDiscussionSeq(seq, used);
        id = 'n' + seq;
      }
      const createdNum = Number(item.created);
      const created = Number.isInteger(createdNum) && createdNum >= 1 && createdNum <= 100000000 ? createdNum : Math.max(1, seq);
      const parentId = typeof item.parentId === 'string' ? item.parentId : null;
      if (ask) {
        expanded.push({ id: id, role: 'student', text: ask, parentId: parentId, created: created });
      }
      if (reply) {
        let replyId = id;
        let replyParent = parentId;
        if (ask) {
          seq = nextDiscussionSeq(seq, used);
          replyId = 'n' + seq;
          replyParent = id;
          replyOf[id] = replyId;
        }
        expanded.push({
          id: replyId,
          role: 'tutor',
          text: reply,
          parentId: replyParent,
          created: created
        });
      }
    });
    expanded.forEach(node => {
      if (!node || typeof node !== 'object') return;
      const mapped = node.parentId && replyOf[node.parentId];
      if (mapped && mapped !== node.id) node.parentId = mapped;
    });
    function remap(id) {
      return typeof id === 'string' && replyOf[id] ? replyOf[id] : id;
    }
    return {
      seq: seq,
      nodes: expanded,
      selectedId: remap(raw.selectedId),
      branchTipId: remap(raw.branchTipId)
    };
  }

  function discussionNormalize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyDiscussion();
    const expanded = expandLegacyDiscussion(raw);
    const incoming = expanded.nodes;
    const nodes = [];
    const seen = Object.create(null);
    incoming.forEach(item => {
      if (!item || typeof item !== 'object') return;
      const id = typeof item.id === 'string' ? item.id : '';
      if (!discussionIdOk(id) || seen[id]) return;
      const role = item.role === 'tutor' ? 'tutor' : (item.role === 'student' ? 'student' : '');
      if (!role) return;
      const created = Number(item.created);
      if (!Number.isInteger(created) || created < 1 || created > 100000000) return;
      seen[id] = 1;
      nodes.push({
        id: id,
        role: role,
        text: clipMessage(item.text, 8000),
        parentId: typeof item.parentId === 'string' ? item.parentId : null,
        created: created
      });
    });
    nodes.sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
    const map = discussionMap(nodes);
    nodes.forEach(node => {
      const parent = node.parentId && map[node.parentId];
      if (!parent || parent.created > node.created) node.parentId = null;
    });
    const maxCreated = nodes.reduce((max, node) => Math.max(max, node.created), 0);
    let seq = Number(expanded.seq);
    const maxId = nodes.reduce((max, node) => Math.max(max, Number(node.id.slice(1))), 0);
    if (!Number.isInteger(seq) || seq < maxCreated || seq < maxId || seq > 100000000) seq = Math.max(maxCreated, maxId);
    function live(id) {
      return typeof id === 'string' && map[id] ? id : null;
    }
    let branchTipId = live(expanded.branchTipId);
    if (!branchTipId && nodes.length) branchTipId = nodes[nodes.length - 1].id;
    return {
      seq: seq,
      nodes: nodes,
      selectedId: live(expanded.selectedId),
      branchTipId: branchTipId
    };
  }

  function discussionSelect(tree, id) {
    const base = discussionNormalize(tree);
    const map = discussionMap(base.nodes);
    if (!map[id]) return base;
    const tip = discussionLatest(base, id);
    if (base.selectedId === id) {
      return { seq: base.seq, nodes: base.nodes, selectedId: null, branchTipId: tip };
    }
    return { seq: base.seq, nodes: base.nodes, selectedId: id, branchTipId: tip };
  }

  function pruneDiscussion(tree, keepId) {
    let nodes = tree.nodes.map(node => ({
      id: node.id,
      role: node.role,
      text: node.text,
      parentId: node.parentId,
      created: node.created
    }));
    let guard = 0;
    while (nodes.length > DISCUSSION_NODE_LIMIT && guard < DISCUSSION_NODE_LIMIT + 5) {
      guard += 1;
      const map = discussionMap(nodes);
      const protect = Object.create(null);
      function shield(id) {
        let cur = id;
        const walked = Object.create(null);
        while (cur && map[cur] && !walked[cur]) {
          walked[cur] = 1;
          protect[cur] = 1;
          cur = map[cur].parentId;
        }
      }
      shield(keepId);
      shield(tree.selectedId);
      // The pane shows the selected node's one message. Keep that node and
      // its ancestry even when they are not ancestors of the node just added.
      discussionShown({ nodes: nodes }, tree.selectedId).forEach(node => shield(node.id));
      const victim = nodes.slice().sort((a, b) => a.created - b.created).find(node => !protect[node.id]);
      if (!victim) break;
      nodes = nodes.filter(node => node.id !== victim.id).map(node => {
        if (node.parentId !== victim.id) return node;
        return {
          id: node.id,
          role: node.role,
          text: node.text,
          parentId: victim.parentId,
          created: node.created
        };
      });
    }
    const map = discussionMap(nodes);
    return {
      seq: tree.seq,
      nodes: nodes,
      selectedId: tree.selectedId && map[tree.selectedId] ? tree.selectedId : null,
      branchTipId: tree.branchTipId && map[tree.branchTipId] ? tree.branchTipId : (map[keepId] ? keepId : null)
    };
  }

  function discussionAdd(tree, spec) {
    const base = discussionNormalize(tree);
    const input = spec && typeof spec === 'object' ? spec : {};
    const role = input.role === 'tutor' ? 'tutor' : 'student';
    const text = clipMessage(input.text, 8000);
    const explicit = Object.prototype.hasOwnProperty.call(input, 'parentId');
    let parentId = explicit ? input.parentId : discussionAttachId(base);
    const map = discussionMap(base.nodes);
    if (!parentId || !map[parentId]) parentId = null;
    const seq = base.seq + 1;
    const id = 'n' + seq;
    const nodes = base.nodes.map(node => ({
      id: node.id,
      role: node.role,
      text: node.text,
      parentId: node.parentId,
      created: node.created
    }));
    nodes.push({ id: id, role: role, text: text, parentId: parentId, created: seq });
    const selectedId = input.select === false ? base.selectedId : id;
    const next = pruneDiscussion({
      seq: seq,
      nodes: nodes,
      selectedId: selectedId,
      branchTipId: id
    }, id);
    return { tree: next, node: next.nodes.filter(node => node.id === id)[0] || null };
  }

  function discussionUpdate(tree, id, text) {
    const base = discussionNormalize(tree);
    const nextText = clipMessage(text, 8000);
    let found = false;
    const nodes = base.nodes.map(node => {
      if (node.id !== id) return node;
      found = true;
      return { id: node.id, role: node.role, text: nextText, parentId: node.parentId, created: node.created };
    });
    if (!found) return base;
    return { seq: base.seq, nodes: nodes, selectedId: base.selectedId, branchTipId: base.branchTipId };
  }

  function discussionPath(tree, id, limit) {
    const base = tree && Array.isArray(tree.nodes) ? tree : emptyDiscussion();
    const map = discussionMap(base.nodes);
    const path = [];
    const seen = Object.create(null);
    let cur = map[id];
    while (cur && !seen[cur.id]) {
      seen[cur.id] = 1;
      path.push(cur);
      cur = cur.parentId ? map[cur.parentId] : null;
    }
    path.reverse();
    const cap = Number(limit);
    if (Number.isInteger(cap) && cap >= 0 && path.length > cap) return path.slice(path.length - cap);
    return path;
  }

  // The pane shows one message: the selected node. Ancestors stay in the tree
  // and in the prompt, not in this list.
  function discussionShown(tree, id) {
    const base = tree && Array.isArray(tree.nodes) ? tree : emptyDiscussion();
    const map = discussionMap(base.nodes);
    const node = map[id];
    return node ? [node] : [];
  }

  // Kept so older callers still resolve. The pane now shows one message.
  function discussionPair(tree, id) {
    return discussionShown(tree, id);
  }

  function copyDiscussionNode(node) {
    return {
      id: node.id,
      role: node.role,
      text: node.text,
      parentId: node.parentId,
      created: node.created
    };
  }

  // Union two trees so a second tab cannot drop the other tab's messages.
  // Same id with different text or parent keeps both nodes; the local copy gets a new id.
  function discussionMerge(localRaw, remoteRaw) {
    return discussionMergeResult(localRaw, remoteRaw).tree;
  }

  function discussionMergeResult(localRaw, remoteRaw) {
    const local = discussionNormalize(localRaw);
    const remote = discussionNormalize(remoteRaw);
    const nodes = remote.nodes.map(copyDiscussionNode);
    const map = discussionMap(nodes);
    const fromLocal = Object.create(null);
    let seq = Math.max(local.seq, remote.seq);
    const remap = Object.create(null);
    local.nodes.forEach(node => {
      const other = map[node.id];
      if (!other) {
        const kept = copyDiscussionNode(node);
        nodes.push(kept);
        map[kept.id] = kept;
        fromLocal[kept.id] = 1;
        return;
      }
      if (other.role === node.role && other.text === node.text && other.parentId === node.parentId) return;
      seq += 1;
      const id = 'n' + seq;
      remap[node.id] = id;
      const kept = copyDiscussionNode(node);
      kept.id = id;
      kept.created = seq;
      nodes.push(kept);
      map[id] = kept;
      fromLocal[id] = 1;
    });
    nodes.forEach(node => {
      if (fromLocal[node.id] && remap[node.parentId]) node.parentId = remap[node.parentId];
    });
    nodes.sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
    const mergedMap = discussionMap(nodes);
    function live(id) {
      if (typeof id !== 'string') return null;
      if (mergedMap[id]) return id;
      return remap[id] && mergedMap[remap[id]] ? remap[id] : null;
    }
    const selectedId = live(local.selectedId);
    let branchTipId = live(local.branchTipId) || live(remote.branchTipId);
    if (!branchTipId && nodes.length) branchTipId = nodes[nodes.length - 1].id;
    return {
      tree: {
        seq: Math.max(seq, nodes.reduce((max, node) => Math.max(max, Number(node.id.slice(1))), 0)),
        nodes: nodes,
        selectedId: selectedId,
        branchTipId: branchTipId
      },
      remap: remap
    };
  }

  function discussionLayout(tree) {
    const base = discussionNormalize(tree);
    if (!base.nodes.length) return { width: 0, height: 0, nodes: [], edges: [] };
    const map = discussionMap(base.nodes);
    const childIds = Object.create(null);
    base.nodes.forEach(node => {
      const parent = node.parentId && map[node.parentId] ? node.parentId : '';
      if (!childIds[parent]) childIds[parent] = [];
      childIds[parent].push(node.id);
    });
    Object.keys(childIds).forEach(key => {
      childIds[key].sort((a, b) => map[a].created - map[b].created);
    });
    function measure(id) {
      const kids = (childIds[id] || []).map(measure);
      const summed = kids.reduce((sum, kid) => sum + kid.width, 0);
      return { id: id, width: Math.max(DISCUSSION_GAP_X, summed), kids: kids };
    }
    const boxes = (childIds[''] || []).map(measure);
    const total = boxes.reduce((sum, box) => sum + box.width, 0);
    const placed = [];
    let maxDepth = 0;
    function place(box, left, depth) {
      if (depth > maxDepth) maxDepth = depth;
      placed.push({ id: box.id, x: left + box.width / 2, depth: depth });
      let cursor = left;
      box.kids.forEach(kid => {
        place(kid, cursor, depth + 1);
        cursor += kid.width;
      });
    }
    let cursor = 0;
    boxes.forEach(box => {
      place(box, cursor, 0);
      cursor += box.width;
    });
    const nodes = placed.map(item => {
      const kids = childIds[item.id] || [];
      return {
        id: item.id,
        role: map[item.id].role,
        leaf: kids.length === 0,
        x: item.x + DISCUSSION_PAD,
        y: DISCUSSION_PAD + 11 + (maxDepth - item.depth) * DISCUSSION_GAP_Y
      };
    });
    const at = Object.create(null);
    nodes.forEach(node => { at[node.id] = node; });
    const edges = [];
    base.nodes.forEach(node => {
      if (!node.parentId || !at[node.id] || !at[node.parentId]) return;
      edges.push({
        x1: at[node.parentId].x,
        y1: at[node.parentId].y,
        x2: at[node.id].x,
        y2: at[node.id].y
      });
    });
    return {
      width: total + DISCUSSION_PAD * 2,
      height: DISCUSSION_PAD * 2 + 22 + maxDepth * DISCUSSION_GAP_Y,
      nodes: nodes,
      edges: edges
    };
  }

  function compactNote(fields) {
    const order = ['where', 'progress', 'goals', 'skill', 'mode', 'q', 'choices', 'answered', 'weak', 'next', 'id', 'version'];
    const lines = [];
    order.forEach(key => {
      const value = fields && fields[key] != null ? String(fields[key]).replace(/\s+/g, ' ').trim() : '';
      if (value) lines.push(key + ': ' + value);
    });
    return lines.join('\n');
  }

  function quizModeLabel(mode) {
    if (hintOnly(mode)) return 'mastery, hints only';
    if (mode === 'practice') return 'practice';
    if (mode === 'review') return 'review';
    if (mode === 'diagnostic') return 'placement';
    return '';
  }

  function choiceLine(choices) {
    const list = Array.isArray(choices) ? choices : [];
    const parts = [];
    list.slice(0, 8).forEach(choice => {
      const text = clip(choice, 80);
      if (!text) return;
      const letter = String.fromCharCode(65 + parts.length);
      parts.push(letter + ' ' + text);
    });
    return parts.join(' | ');
  }

  function noteFromQuiz(snapshot) {
    const src = snapshot || {};
    const skill = src.skill || {};
    const question = src.question || {};
    const weak = [];
    (Array.isArray(skill.prereqs) ? skill.prereqs : []).forEach(item => {
      if (weak.length >= 6) return;
      if (!item || !item.name || Number(item.tier) >= 3) return;
      weak.push(clip(item.name, 80));
    });
    let answered = '';
    const attempt = src.attempt;
    if (attempt && attempt.done) {
      const choice = clip(attempt.choiceText, 80);
      answered = (attempt.correct ? 'right' : 'wrong') + (choice ? ', chose ' + choice : '');
    }
    return compactNote({
      where: 'quiz',
      skill: skill.name || '',
      mode: quizModeLabel(src.mode),
      q: question.prompt || '',
      choices: choiceLine(question.choices),
      answered: answered,
      weak: weak.join(', '),
      id: question.id || '',
      version: question.version == null || question.version === '' ? '' : String(question.version)
    });
  }

  function noteFromDashboard(dash) {
    const src = dash || {};
    return compactNote({
      where: src.where || 'dashboard',
      progress: src.progress,
      goals: src.goals,
      weak: src.weak,
      next: src.next
    });
  }

  function pathMessages(tree, id) {
    return discussionPath(tree, id, DISCUSSION_PATH_LIMIT).map(node => {
      if (!node || !node.text) return null;
      return { role: node.role === 'tutor' ? 'assistant' : 'user', content: node.text };
    }).filter(Boolean);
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

  // Markdown first (fences, inline code, **bold**), then math. Code is opaque.
  // $...$ is inline math only under Pandoc's rule: no whitespace right after
  // the opening $, no whitespace right before the closing $, the closing $ is
  // not immediately followed by a digit, and the span stays on one line.
  // A span that starts with a digit stays literal when its body has an
  // unescaped % (TeX would comment the percent out). Price text (digits
  // plus a word of two or more letters, and no TeX) also stays literal
  // when that closing $ opens later math. A one-letter factor such as 2x
  // still renders. When that closing $ is also the first character of a
  // $$ display span, it closes the inline span and still opens the display.
  // \$ is a literal dollar. Unclosed delimiters stay plain text.
  function tutorMessageParts(raw) {
    const text = raw == null ? '' : String(raw);
    const parts = [];
    scanTutorMessage(text, 0, text.length, parts, true);
    return parts;
  }

  function tutorPartsHaveMath(parts) {
    return (parts || []).some(part => {
      if (!part) return false;
      if (part.type === 'math') return true;
      return part.type === 'strong' && tutorPartsHaveMath(part.parts);
    });
  }

  function tutorMessageHasMath(text) {
    return tutorPartsHaveMath(tutorMessageParts(text));
  }

  function scanTutorMessage(text, start, end, parts, blockOk) {
    let i = start;
    let buf = '';
    function flush() {
      if (!buf) return;
      const last = parts[parts.length - 1];
      if (last && last.type === 'text') last.text += buf;
      else parts.push({ type: 'text', text: buf });
      buf = '';
    }
    while (i < end) {
      const bol = i === start || text.charAt(i - 1) === '\n';
      if (blockOk && bol && text.startsWith('```', i)) {
        const fence = readTutorFence(text, i, end);
        if (fence) {
          flush();
          parts.push({ type: 'code', block: true, text: fence.body });
          i = fence.next;
          continue;
        }
      }
      if (text.charAt(i) === '`' && !text.startsWith('```', i)) {
        const close = text.indexOf('`', i + 1);
        if (close >= 0 && close < end && text.slice(i + 1, close).indexOf('\n') < 0) {
          flush();
          parts.push({ type: 'code', block: false, text: text.slice(i + 1, close) });
          i = close + 1;
          continue;
        }
      }
      if (text.startsWith('**', i)) {
        const close = text.indexOf('**', i + 2);
        if (close > i + 2 && close + 2 <= end) {
          flush();
          const inner = [];
          scanTutorMessage(text, i + 2, close, inner, false);
          parts.push({ type: 'strong', parts: inner });
          i = close + 2;
          continue;
        }
      }
      if (text.charAt(i) === '\\' && text.charAt(i + 1) === '$') {
        buf += '$';
        i += 2;
        continue;
      }
      const math = readTutorMath(text, i, end);
      if (math) {
        flush();
        parts.push(math.part);
        i = math.next;
        continue;
      }
      buf += text.charAt(i);
      i += 1;
    }
    flush();
  }

  function readTutorFence(text, i, end) {
    if (!text.startsWith('```', i)) return null;
    const lineEnd = text.indexOf('\n', i);
    if (lineEnd < 0 || lineEnd >= end) return { body: text.slice(i + 3, end), next: end };
    const contentStart = lineEnd + 1;
    let j = contentStart;
    while (j < end) {
      const atBol = j === contentStart || text.charAt(j - 1) === '\n';
      if (atBol && text.startsWith('```', j)) {
        let k = j + 3;
        while (k < end && (text.charAt(k) === ' ' || text.charAt(k) === '\t')) k += 1;
        if (k >= end || text.charAt(k) === '\n') {
          return {
            body: text.slice(contentStart, j).replace(/\n$/, ''),
            next: k < end && text.charAt(k) === '\n' ? k + 1 : k
          };
        }
      }
      j += 1;
    }
    return { body: text.slice(contentStart, end), next: end };
  }

  function boundedIndex(text, needle, from, end) {
    const at = text.indexOf(needle, from);
    if (at < 0 || at + needle.length > end) return -1;
    return at;
  }

  // Pandoc's $...$ match, without the digit-leading price exceptions below.
  function pandocDollarSpan(text, i, end) {
    if (i >= end || text.charAt(i) !== '$') return null;
    const next = text.charAt(i + 1);
    if (!next || i + 1 >= end || next === '$' || /\s/.test(next)) return null;
    let j = i + 1;
    while (j < end && text.charAt(j) !== '$' && text.charAt(j) !== '\n') j += 1;
    if (j >= end || text.charAt(j) !== '$' || j === i + 1 || /\s/.test(text.charAt(j - 1))) return null;
    if (/[0-9]/.test(text.charAt(j + 1))) return null;
    return { close: j, tex: text.slice(i + 1, j) };
  }

  // A % preceded by an even number of backslashes is a TeX comment.
  function hasUnescapedPercent(tex) {
    for (let k = 0; k < tex.length; k += 1) {
      if (tex.charAt(k) !== '%') continue;
      let slashes = 0;
      for (let s = k - 1; s >= 0 && tex.charAt(s) === '\\'; s -= 1) slashes += 1;
      if (slashes % 2 === 0) return true;
    }
    return false;
  }

  // "5for" is a price word. "2x" and "59" are math.
  function priceStealsMath(tex) {
    if (/[\\^_{}]/.test(tex)) return false;
    return /[A-Za-z]{2,}/.test(tex);
  }

  function dollarOpensMath(text, j, end) {
    if (text.startsWith('$$', j)) {
      const close = boundedIndex(text, '$$', j + 2, end);
      if (close > j + 2) return true;
    }
    return !!pandocDollarSpan(text, j, end);
  }

  function readTutorMath(text, i, end) {
    if (i >= end) return null;
    if (text.startsWith('\\[', i)) {
      const close = boundedIndex(text, '\\]', i + 2, end);
      if (close >= 0) return tutorMathPart(text, i, close + 2, text.slice(i + 2, close), true);
      return null;
    }
    if (text.startsWith('\\(', i)) {
      const close = boundedIndex(text, '\\)', i + 2, end);
      if (close >= 0) return tutorMathPart(text, i, close + 2, text.slice(i + 2, close), false);
      return null;
    }
    if (text.startsWith('$$', i)) {
      const close = boundedIndex(text, '$$', i + 2, end);
      if (close > i + 2) return tutorMathPart(text, i, close + 2, text.slice(i + 2, close), true);
    }
    const span = pandocDollarSpan(text, i, end);
    if (!span) return null;
    if (/[0-9]/.test(span.tex.charAt(0))) {
      if (hasUnescapedPercent(span.tex)) return null;
      if (priceStealsMath(span.tex) && dollarOpensMath(text, span.close, end)) return null;
    }
    const math = tutorMathPart(text, i, span.close + 1, span.tex, false);
    // $59$$x^2$$ has two dollars between the spans, so the closer is also
    // the first character of the display. $59$$$x^2$$ has three: the closer
    // is its own delimiter and the display starts on the next dollar.
    if (text.startsWith('$$', span.close) && text.charAt(span.close + 2) !== '$') {
      const displayEnd = boundedIndex(text, '$$', span.close + 2, end);
      if (displayEnd > span.close + 2) math.next = span.close;
    }
    return math;
  }

  function tutorMathPart(text, start, next, tex, display) {
    return {
      next: next,
      part: { type: 'math', tex: tex, display: !!display, source: text.slice(start, next) }
    };
  }

  // Same KaTeX options as appendMathSpan in skilltree.js. A throw, or a missing
  // KaTeX, becomes the original delimited source as text. Never writes HTML
  // from the source string.
  function paintTutorMath(host, part, katexImpl) {
    const tex = part && part.tex != null ? String(part.tex) : '';
    const source = part && part.source != null ? String(part.source) : tex;
    const opts = {
      displayMode: !!(part && part.display),
      throwOnError: true,
      strict: 'ignore',
      output: 'htmlAndMathml'
    };
    try {
      if (!katexImpl || typeof katexImpl.render !== 'function') throw new Error('KaTeX not loaded');
      katexImpl.render(tex, host, opts);
      return { ok: true };
    } catch (err) {
      if (host) {
        host.textContent = source;
        if (host.classList && typeof host.classList.add === 'function') host.classList.add('matherr');
        else if (typeof host.className === 'string' && host.className.split(/\s+/).indexOf('matherr') < 0) {
          host.className = host.className ? host.className + ' matherr' : 'matherr';
        }
      }
      return { ok: false, text: source };
    }
  }

  return {
    SESSION_MS: SESSION_MS,
    REPORTS_PER_SESSION: REPORTS_PER_SESSION,
    AGENT_FRESH_MS: AGENT_FRESH_MS,
    CATEGORIES: CATEGORIES,
    CATEGORY_TO_REASON: CATEGORY_TO_REASON,
    REPORTING_RULES: REPORTING_RULES,
    HELPFULNESS_RULES: HELPFULNESS_RULES,
    LATEX_RULES: LATEX_RULES,
    PROACTIVE_RULES: PROACTIVE_RULES,
    tutorMessageParts: tutorMessageParts,
    tutorMessageHasMath: tutorMessageHasMath,
    paintTutorMath: paintTutorMath,
    STATUS_CONNECTED: STATUS_CONNECTED,
    STATUS_OFFLINE: STATUS_OFFLINE,
    TOOLS: TOOLS,
    hintOnly: hintOnly,
    buildLearnerContext: buildLearnerContext,
    envelope: envelope,
    deepContext: deepContext,
    validateReport: validateReport,
    emptyReportState: emptyReportState,
    applyReport: applyReport,
    mergeReport: mergeReport,
    undoReport: undoReport,
    flagComment: flagComment,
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
    clip: clip,
    DISCUSSION_NODE_LIMIT: DISCUSSION_NODE_LIMIT,
    DISCUSSION_PATH_LIMIT: DISCUSSION_PATH_LIMIT,
    emptyDiscussion: emptyDiscussion,
    discussionNormalize: discussionNormalize,
    discussionAttachId: discussionAttachId,
    discussionLatest: discussionLatest,
    discussionSelect: discussionSelect,
    discussionAdd: discussionAdd,
    discussionUpdate: discussionUpdate,
    discussionPath: discussionPath,
    discussionShown: discussionShown,
    discussionPair: discussionPair,
    discussionMerge: discussionMerge,
    discussionMergeResult: discussionMergeResult,
    pruneDiscussion: pruneDiscussion,
    discussionLayout: discussionLayout,
    compactNote: compactNote,
    noteFromQuiz: noteFromQuiz,
    noteFromDashboard: noteFromDashboard,
    pathMessages: pathMessages
  };
});
