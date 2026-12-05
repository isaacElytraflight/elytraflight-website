/* Tutor sidebar. A signed-in student types; the site sends that message to the
   tutor-proxy Edge Function. The OpenRouter key stays on the function.
   The discussion tree is stored on this device. Topic notes are local summaries.
   An outside agent sees progress and goals only after the student allows it. */
(function () {
  'use strict';

  const core = window.SkillgroveTutorCore;
  if (!core) return;

  const MEMORY_KEY = 'skilltree.tutor.memory.v1';
  const FLAG_SESSION_KEY = 'skilltree.tutor.flag-session.v1';
  const REPORT_KEY = 'skilltree.tutor.reports.v1';
  const TREE_KEY = 'skilltree.tutor.tree.v1';

  const state = {
    open: false,
    signedIn: false,
    accessToken: '',
    userId: '',
    agentAllowed: false,
    tree: core.emptyDiscussion(),
    opener: 'quiz',
    topics: [],
    reports: core.emptyReportState(),
    sending: false,
    authError: '',
    flagSession: null,
    reportNote: ''
  };

  function $(id) { return document.getElementById(id); }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }

  function sessionGet(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function sessionSet(key, value) {
    try { sessionStorage.setItem(key, value); return true; } catch (e) { return false; }
  }

  function doFetch(url, opts) {
    const hook = window.__skillgroveTutorFetch;
    return (hook || window.fetch).call(window, url, opts);
  }

  function el(tag, props, kids) {
    const node = document.createElement(tag);
    if (props) Object.keys(props).forEach(key => {
      const value = props[key];
      if (value == null || value === false) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value === true ? '' : value);
    });
    const list = kids == null ? [] : (Array.isArray(kids) ? kids : [kids]);
    list.forEach(kid => {
      if (kid == null || kid === false) return;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    });
    return node;
  }

  function loadTopics() {
    try {
      const raw = JSON.parse(storageGet(MEMORY_KEY) || '[]');
      state.topics = Array.isArray(raw) ? raw.filter(item => typeof item === 'string').slice(-30) : [];
    } catch (e) { state.topics = []; }
  }
  function saveTopics() { storageSet(MEMORY_KEY, JSON.stringify(state.topics)); }

  function loadTree() {
    try { state.tree = core.discussionNormalize(JSON.parse(storageGet(TREE_KEY) || 'null')); }
    catch (e) { state.tree = core.emptyDiscussion(); }
  }
  function saveTree() {
    storageSet(TREE_KEY, JSON.stringify(state.tree));
  }

  function loadReports() {
    try {
      const raw = JSON.parse(sessionGet(REPORT_KEY) || 'null');
      if (raw && raw.byQuestion && typeof raw.byQuestion === 'object') {
        state.reports = { count: Number(raw.count) || 0, byQuestion: raw.byQuestion };
      }
    } catch (e) { state.reports = core.emptyReportState(); }
  }
  function saveReports() { sessionSet(REPORT_KEY, JSON.stringify(state.reports)); }

  function quizSnapshot() {
    const grove = window.__skillgrove;
    if (!grove || typeof grove.tutorSnapshot !== 'function') return null;
    try { return grove.tutorSnapshot(); } catch (e) { return null; }
  }

  function dashboardSnapshot() {
    const grove = window.__skillgrove;
    if (!grove || typeof grove.tutorDashboard !== 'function') return null;
    try { return grove.tutorDashboard(); } catch (e) { return null; }
  }

  function studentId() {
    try {
      const auth = window.SkillgroveAuth;
      const user = auth && auth.getUser && auth.getUser();
      if (user && user.id && /^[0-9a-f-]{36}$/i.test(user.id)) return 'user:' + user.id;
    } catch (e) { }
    const install = storageGet('skilltree.install.v1');
    if (install && /^[0-9a-f-]{36}$/i.test(install)) return 'install:' + install;
    return 'install:anon';
  }

  function supabaseCfg() {
    const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
    if (!cfg || !cfg.url || !cfg.anonKey) return null;
    return cfg;
  }

  function supabaseClient() {
    const auth = window.SkillgroveAuth;
    if (!auth || typeof auth.client !== 'function') return null;
    try { return auth.client(); } catch (e) { return null; }
  }

  function functionUrl(name) {
    const cfg = supabaseCfg();
    if (!cfg) return '';
    return String(cfg.url).replace(/\/$/, '') + '/functions/v1/' + name;
  }

  async function readJson(res) {
    const type = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
    if (!type.includes('json')) return null;
    try { return await res.json(); } catch (e) { return null; }
  }

  function browserInstallId() {
    let id = '';
    try { id = localStorage.getItem('skilltree.install.v1') || ''; } catch (e) { id = ''; }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return id;
    return '';
  }

  async function rpcCall(session, op, payload) {
    const cfg = supabaseCfg();
    const url = (session && session.supabaseUrl) || (cfg && cfg.url);
    const anon = (session && session.anonKey) || (cfg && cfg.anonKey);
    if (!url || !anon) return null;
    let res;
    try {
      res = await doFetch(String(url).replace(/\/$/, '') + '/rest/v1/rpc/tutor_agent_call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          apikey: anon,
          Authorization: 'Bearer ' + anon
        },
        body: JSON.stringify({
          op: op,
          token: session ? session.token : null,
          session_id: session ? session.id : null,
          payload: payload || {}
        })
      });
    } catch (e) { return null; }
    const data = await readJson(res);
    if (!res || !res.ok || !data) return null;
    return data;
  }

  async function rpcCreate(student, install) {
    const cfg = supabaseCfg();
    if (!cfg) return null;
    const data = await rpcCall({ supabaseUrl: cfg.url, anonKey: cfg.anonKey, token: null, id: null }, 'create', { student_id: student, install_id: install });
    if (!data || !data.ok || !data.id || !data.token) return null;
    return {
      transport: 'rpc',
      supabaseUrl: String(cfg.url).replace(/\/$/, ''),
      anonKey: cfg.anonKey,
      id: data.id,
      token: data.token,
      expires_at: data.expires_at
    };
  }

  function flagSessionFresh(session) {
    return !!(session && session.transport === 'rpc' && session.token && session.id && Date.parse(session.expires_at) > Date.now());
  }

  function readFlagSession() {
    try { return JSON.parse(storageGet(FLAG_SESSION_KEY) || 'null'); } catch (e) { return null; }
  }

  function keepFlagSession(session) {
    state.flagSession = session;
    if (session && session.transport === 'rpc') storageSet(FLAG_SESSION_KEY, JSON.stringify(session));
    return session;
  }

  async function ensureFlagSession() {
    if (flagSessionFresh(state.flagSession)) return state.flagSession;
    const remembered = readFlagSession();
    if (flagSessionFresh(remembered)) return keepFlagSession(remembered);
    const install = browserInstallId();
    if (!install) return null;
    const created = await rpcCreate(studentId(), install);
    if (!created) return null;
    return keepFlagSession(created);
  }

  async function flagAuth(questionId) {
    const session = await ensureFlagSession();
    const id = questionId == null ? '' : String(questionId);
    if (!session || !id || id.length > 120 || !/^[A-Za-z0-9_.:/-]+$/.test(id)) return null;
    return { token: session.token, sessionId: session.id };
  }

  function button() {
    const open = state.open;
    return el('button', {
      type: 'button',
      class: 'btn small',
      id: 'tutorBtn',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': 'tutorPanel',
      'aria-label': open ? 'Close tutor' : 'Open tutor',
      onclick: () => setOpen(!state.open, { restoreFocus: true, source: 'quiz' })
    }, ['Tutor']);
  }

  function syncToggles() {
    ['tutorBtn', 'tutorDashBtn'].forEach(id => {
      const btn = $(id);
      if (!btn) return;
      btn.setAttribute('aria-expanded', state.open ? 'true' : 'false');
      btn.setAttribute('aria-label', state.open ? 'Close tutor' : 'Open tutor');
    });
  }

  function placeTutor() {
    const panel = $('tutorPanel');
    if (!panel) return;
    const narrow = window.matchMedia('(max-width: 720px)').matches;
    const quiz = $('quiz');
    const quizOpen = !!(quiz && quiz.classList.contains('open'));
    if (narrow || quizOpen) {
      panel.style.top = '';
      return;
    }
    const strip = $('strip');
    const header = document.querySelector('header');
    const edge = strip || header;
    const bottom = edge ? edge.getBoundingClientRect().bottom : 0;
    panel.style.top = Math.max(0, Math.round(bottom)) + 'px';
  }

  function focusComposer() {
    const input = $('tutorInput');
    const sign = $('tutorSignIn');
    if (state.signedIn && input) input.focus();
    else if (sign) sign.focus();
  }

  function setOpen(open, opts) {
    opts = opts || {};
    if (opts.source) state.opener = opts.source;
    state.open = !!open;
    const quiz = $('quiz');
    syncToggles();
    if (!state.open) {
      const panel = $('tutorPanel');
      if (panel) panel.hidden = true;
      if (quiz) quiz.classList.remove('tutor-open');
      if (opts.restoreFocus) {
        const back = state.opener === 'dash' ? $('tutorDashBtn') : $('tutorBtn');
        if (back) back.focus();
      }
      return;
    }
    if (!$('tutorPanel')) mount();
    const shown = $('tutorPanel');
    if (!shown) return;
    shown.hidden = false;
    if (quiz) quiz.classList.add('tutor-open');
    placeTutor();
    renderPanel();
    const focus = opts.focus !== false;
    refreshAccess().then(() => {
      if (!state.open) return;
      renderPanel();
      if (focus) focusComposer();
    });
  }

  function mount() {
    if ($('tutorPanel')) return;
    const panel = el('aside', {
      id: 'tutorPanel',
      class: 'tutor-panel',
      hidden: !state.open,
      'aria-label': 'AI Tutor Sidebar'
    }, [
      el('div', { class: 'calc-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'calc-bar' }, [
        el('h2', { id: 'tutorTitle', text: 'AI Tutor Sidebar' }),
        el('button', {
          type: 'button',
          class: 'calc-close',
          id: 'tutorClose',
          'aria-label': 'Close tutor',
          onclick: () => setOpen(false, { restoreFocus: true })
        }, ['×'])
      ]),
      el('div', { class: 'calc-body tutor-body' }, [
        el('p', { id: 'tutorStatus', class: 'tutor-status', role: 'status' }),
        el('p', { id: 'tutorHintMode', class: 'tutor-note' }),
        el('div', { id: 'tutorConnect' }),
        el('p', { id: 'tutorReport', class: 'tutor-report', hidden: true }, [
          el('span', { id: 'tutorReportText' }),
          el('button', { type: 'button', class: 'btn small', id: 'tutorUndo', onclick: undoCurrent }, 'Undo')
        ]),
        el('p', { id: 'tutorReportNote', class: 'tutor-note' }),
        el('h3', { id: 'tutorTreeLabel', class: 'tutor-tree-label', text: 'Discussion Tree' }),
        el('div', { id: 'tutorTree', class: 'tutor-tree', role: 'group', 'aria-label': 'Discussion tree' }),
        el('div', { id: 'tutorLog', class: 'tutor-selected', role: 'log', 'aria-live': 'polite', 'aria-label': 'Selected message' })
      ]),
      el('form', { id: 'tutorForm', class: 'tutor-compose' }, [
        el('div', { id: 'tutorAllowRow' }),
        el('div', { class: 'tutor-compose-row' }, [
          el('input', { id: 'tutorInput', type: 'text', maxlength: '2000', placeholder: 'Write a message', autocomplete: 'off', 'aria-label': 'Message the tutor' }),
          el('button', { type: 'submit', class: 'btn primary small', id: 'tutorSend' }, 'Send')
        ])
      ]),
      el('details', { id: 'tutorMemory' }, [
        el('summary', { text: 'What the tutor remembers' }),
        el('ul', { id: 'tutorMemoryList' }),
        el('button', { type: 'button', class: 'btn small', id: 'tutorMemoryClear', onclick: clearMemory }, 'Clear'),
        el('p', { class: 'tutor-note', text: 'Short topic notes on this device. Not a full chat log. You can clear them.' })
      ])
    ]);
    const form = panel.querySelector('#tutorForm');
    form.addEventListener('submit', event => {
      event.preventDefault();
      send();
    });
    const input = panel.querySelector('#tutorInput');
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        send();
      }
    });
    document.body.append(panel);
  }

  function renderStatus() {
    const node = $('tutorStatus');
    if (node) node.textContent = state.signedIn ? '' : 'Sign in to use the tutor.';
    const hint = $('tutorHintMode');
    const snap = quizSnapshot();
    if (hint) {
      hint.textContent = snap && core.hintOnly(snap.mode) ? 'Hints only on this mastery round.' : '';
    }
  }

  function renderConnect() {
    const host = $('tutorConnect');
    if (!host) return;
    host.replaceChildren();
    const allow = $('tutorAllowRow');
    if (allow) allow.replaceChildren();
    if (!state.signedIn) {
      host.append(
        el('p', { class: 'tutor-note', text: 'Sign in to Skill Tree to use the tutor.' }),
        el('button', {
          type: 'button',
          class: 'btn small',
          id: 'tutorSignIn',
          onclick: () => {
            const auth = window.SkillgroveAuth;
            if (auth && auth.openSignIn) auth.openSignIn();
          }
        }, 'Sign in')
      );
      if (state.authError) host.append(el('p', { class: 'tutor-note', id: 'tutorAuthError', text: state.authError }));
      return;
    }
    host.append(el('p', { class: 'tutor-note', id: 'tutorReady', text: 'Type a message. The tutor sees the skill or question on screen.' }));
    if (allow) {
      allow.replaceChildren(
        el('p', { class: 'tutor-note', text: 'An outside agent can read your progress and learning goals only after you allow it.' }),
        state.agentAllowed
          ? el('button', { type: 'button', class: 'btn small', id: 'tutorStopAgent', onclick: () => setAgentAccess(false) }, 'Stop allowing')
          : el('button', { type: 'button', class: 'btn small', id: 'tutorAllowAgent', onclick: () => setAgentAccess(true) }, 'Allow outside agent')
      );
    }
    if (state.authError) host.append(el('p', { class: 'tutor-note', id: 'tutorAuthError', text: state.authError }));
  }

  function renderReport() {
    const row = $('tutorReport');
    const text = $('tutorReportText');
    const note = $('tutorReportNote');
    if (!row || !text) return;
    const snap = quizSnapshot();
    const id = snap && snap.question && snap.question.id;
    const report = id && state.reports.byQuestion[id];
    if (!report) {
      row.hidden = true;
      text.textContent = '';
    } else {
      row.hidden = false;
      text.textContent = 'Reported: ' + report.reason;
    }
    if (note) note.textContent = state.reportNote || '';
  }

  function renderTree() {
    const host = $('tutorTree');
    if (!host) return;
    const layout = core.discussionLayout(state.tree);
    host.replaceChildren();
    if (!layout.nodes.length) {
      host.append(el('p', { class: 'tutor-tree-empty', text: 'No messages yet. A reply starts the tree.' }));
      return;
    }
    const stage = el('div', {
      class: 'tutor-tree-stage',
      style: 'width:' + layout.width + 'px;height:' + layout.height + 'px'
    });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'tutor-tree-edges');
    svg.setAttribute('width', String(layout.width));
    svg.setAttribute('height', String(layout.height));
    svg.setAttribute('aria-hidden', 'true');
    layout.edges.forEach(edge => {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(edge.x1));
      line.setAttribute('y1', String(edge.y1));
      line.setAttribute('x2', String(edge.x2));
      line.setAttribute('y2', String(edge.y2));
      svg.append(line);
    });
    stage.append(svg);
    layout.nodes.forEach(node => {
      const selected = node.id === state.tree.selectedId;
      const source = state.tree.nodes.filter(item => item.id === node.id)[0];
      const label = node.role === 'student' ? 'Your message' : 'Tutor message';
      stage.append(el('button', {
        type: 'button',
        class: 'disc-node ' + node.role + (node.leaf ? ' leaf' : '') + (selected ? ' sel' : ''),
        'data-id': node.id,
        'data-role': node.role,
        'aria-pressed': selected ? 'true' : 'false',
        'aria-label': selected ? label + ', selected' : label,
        title: core.clip(source ? source.text : '', 80),
        style: 'left:' + (node.x - 11) + 'px;top:' + (node.y - 11) + 'px',
        onclick: () => chooseNode(node.id)
      }));
    });
    host.append(stage);
    const current = stage.querySelector('.disc-node.sel');
    if (current) {
      const pad = 8;
      const hostRect = host.getBoundingClientRect();
      const nodeRect = current.getBoundingClientRect();
      if (nodeRect.top < hostRect.top + pad) host.scrollTop += nodeRect.top - hostRect.top - pad;
      else if (nodeRect.bottom > hostRect.bottom - pad) host.scrollTop += nodeRect.bottom - hostRect.bottom + pad;
      if (nodeRect.left < hostRect.left + pad) host.scrollLeft += nodeRect.left - hostRect.left - pad;
      else if (nodeRect.right > hostRect.right - pad) host.scrollLeft += nodeRect.right - hostRect.right + pad;
    }
  }

  function renderSelected() {
    const log = $('tutorLog');
    if (!log) return;
    const node = state.tree.nodes.filter(item => item.id === state.tree.selectedId)[0];
    if (!node) {
      log.classList.add('empty');
      log.replaceChildren();
      return;
    }
    log.classList.remove('empty');
    log.replaceChildren(
      el('span', { class: 'tutor-who', text: node.role === 'student' ? 'You' : 'Tutor' }),
      document.createTextNode(node.text)
    );
  }

  function chooseNode(id) {
    state.tree = core.discussionSelect(state.tree, id);
    saveTree();
    renderTree();
    renderSelected();
  }

  function renderMemory() {
    const list = $('tutorMemoryList');
    if (!list) return;
    list.replaceChildren();
    if (!state.topics.length) {
      list.append(el('li', { text: 'Nothing yet.' }));
      return;
    }
    state.topics.slice().reverse().forEach(topic => list.append(el('li', { text: topic })));
  }

  function renderPanel() {
    renderStatus();
    renderConnect();
    renderReport();
    renderTree();
    renderSelected();
    renderMemory();
    const sendBtn = $('tutorSend');
    if (sendBtn) sendBtn.disabled = !canSend();
  }

  function canSend() {
    return state.signedIn && !state.sending;
  }

  function priorMessages(parentId) {
    if (!parentId) return [];
    return core.pathMessages(state.tree, parentId);
  }

  function addTreeNode(role, text, parentId) {
    const added = core.discussionAdd(state.tree, { role: role, text: text, parentId: parentId });
    state.tree = added.tree;
    saveTree();
    renderTree();
    renderSelected();
    return added.node;
  }

  function clearMemory() {
    state.topics = [];
    saveTopics();
    renderMemory();
  }

  async function refreshAuth() {
    state.signedIn = false;
    state.accessToken = '';
    state.userId = '';
    const client = supabaseClient();
    if (!client || !client.auth || !client.auth.getSession) return;
    try {
      const result = await client.auth.getSession();
      const session = result && result.data && result.data.session;
      if (session && session.access_token && session.user && session.user.id) {
        state.signedIn = true;
        state.accessToken = session.access_token;
        state.userId = session.user.id;
      }
    } catch (e) { }
  }

  async function loadAgentAccess() {
    state.agentAllowed = false;
    const client = supabaseClient();
    if (!state.signedIn || !client || !client.from || !state.userId) return;
    try {
      const result = await client.from('tutor_agent_consent').select('allowed').eq('user_id', state.userId).maybeSingle();
      if (result && result.data && result.data.allowed === true) state.agentAllowed = true;
    } catch (e) { }
  }

  async function refreshAccess() {
    await refreshAuth();
    if (state.signedIn) await loadAgentAccess();
    else state.agentAllowed = false;
  }

  async function setAgentAccess(allowed) {
    const client = supabaseClient();
    if (!client || !client.from || !state.userId) return;
    const now = new Date().toISOString();
    let result = null;
    try {
      result = await client.from('tutor_agent_consent').upsert({
        user_id: state.userId,
        allowed: !!allowed,
        allowed_at: allowed ? now : null,
        updated_at: now
      }, { onConflict: 'user_id' });
    } catch (e) { result = { error: e }; }
    if (!result || result.error) {
      state.authError = 'The allow step did not save.';
    } else {
      state.agentAllowed = !!allowed;
      state.authError = '';
    }
    renderConnect();
  }

  function flagFailureNote(error) {
    if (error === 'forbidden') return 'This question already has a report.';
    if (error === 'rate') return 'Report limit reached. Try again later.';
    return 'The report was not saved.';
  }

  async function fileFlag(report, skillId, snap) {
    const telemetry = window.SkillgroveTelemetry;
    const source = snap || quizSnapshot();
    const skill = skillId || (source && source.skill && source.skill.id) || '';
    if (!telemetry || !telemetry.submitTutorFlag || !skill) return { ok: false, error: 'unavailable' };
    const auth = await flagAuth(report && report.questionId);
    return telemetry.submitTutorFlag({
      skill_id: skill,
      question_id: report.questionId,
      reason: report.flagReason,
      comment: core.flagComment(report),
      question_version: report.version
    }, auth);
  }

  async function fileReport(input, snap) {
    const question = snap && snap.question;
    const validated = core.validateReport(input, question && question.id);
    if (!validated.ok) {
      state.reportNote = validated.error === 'question'
        ? 'The report did not match this question.'
        : 'The report was not saved.';
      renderReport();
      return { ok: false, error: validated.error };
    }
    if (question && question.version != null) validated.report.version = question.version;
    const applied = core.applyReport(state.reports, validated.report);
    if (!applied.ok) {
      state.reportNote = 'Report limit for this session was reached.';
      renderReport();
      return { ok: false, error: 'rate' };
    }
    const filed = await fileFlag(validated.report, snap.skill && snap.skill.id, snap);
    if (!filed || filed.ok === false) {
      state.reportNote = flagFailureNote(filed && filed.error);
      renderReport();
      return { ok: false, error: (filed && filed.error) || 'error' };
    }
    state.reports = core.mergeReport(state.reports, validated.report);
    saveReports();
    state.reportNote = '';
    renderReport();
    return { ok: true, updated: applied.updated, reason: validated.report.reason };
  }

  async function undoFlag(id) {
    const undone = core.undoReport(state.reports, id);
    if (!undone.ok) return false;
    const previous = state.reports;
    state.reports = undone.state;
    saveReports();
    state.reportNote = '';
    const telemetry = window.SkillgroveTelemetry;
    if (telemetry && telemetry.withdrawTutorFlag) {
      const auth = await flagAuth(id);
      const withdrawn = await telemetry.withdrawTutorFlag(id, auth);
      if (!withdrawn || withdrawn.ok === false) {
        state.reports = previous;
        saveReports();
        state.reportNote = 'Undo did not reach the review queue. The report is still filed.';
        return false;
      }
    }
    return true;
  }

  async function undoCurrent() {
    const snap = quizSnapshot();
    const id = snap && snap.question && snap.question.id;
    if (!id) return;
    await undoFlag(id);
    renderReport();
  }

  function currentNote(snap) {
    if (snap && snap.question) return core.noteFromQuiz(snap);
    return core.noteFromDashboard(dashboardSnapshot());
  }

  function blankSnapshot() {
    return {
      mode: '',
      skill: null,
      question: null,
      attempt: null,
      currentMisses: [],
      placement: null
    };
  }

  async function sendProxy(text, snap) {
    const parentId = core.discussionAttachId(state.tree);
    const prior = priorMessages(parentId);
    const note = currentNote(snap);
    const student = addTreeNode('student', text, parentId);
    const url = functionUrl('tutor-proxy');
    const cfg = supabaseCfg();
    let res = null;
    if (url && cfg) {
      try {
        res = await doFetch(url, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + state.accessToken,
            apikey: cfg.anonKey,
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            message: text,
            history: prior,
            note: note,
            hintOnly: !!(snap && core.hintOnly(snap.mode)),
            questionId: snap && snap.question && snap.question.id ? snap.question.id : '',
            version: snap && snap.question ? snap.question.version : null
          })
        });
      } catch (e) { res = null; }
    }
    const data = res ? await readJson(res) : null;
    const replyParent = student ? student.id : parentId;
    if (data && data.error === 'cap') {
      addTreeNode('tutor', "Today's free tutor allowance is used. It resets tomorrow.", replyParent);
      return;
    }
    if (data && data.error === 'busy') {
      addTreeNode('tutor', 'The tutor is still answering. Try again in a moment.', replyParent);
      return;
    }
    if (!res || !res.ok || !data || !data.ok || !data.reply) {
      addTreeNode('tutor', 'The tutor could not reply.', replyParent);
      return;
    }
    addTreeNode('tutor', data.reply, replyParent);
    if (data.report && snap.question && snap.question.id) {
      await fileReport({
        question_id: snap.question.id,
        version: snap.question.version,
        category: data.report.category,
        reason: data.report.reason
      }, snap);
    } else if (data.report) {
      state.reportNote = 'The report did not match this question.';
      renderReport();
    }
    state.topics = core.rememberTopic(state.topics, text, snap.question && snap.question.id);
    saveTopics();
    renderMemory();
  }

  async function send() {
    if (state.sending) return;
    await refreshAuth();
    if (!state.signedIn) {
      renderPanel();
      return;
    }
    const input = $('tutorInput');
    const text = input ? input.value.trim() : '';
    if (!text) return;
    const snap = quizSnapshot() || blankSnapshot();
    state.sending = true;
    if (input) input.value = '';
    renderPanel();
    try {
      await sendProxy(text, snap);
    } catch (e) {
      addTreeNode('tutor', 'The tutor could not reply.', core.discussionAttachId(state.tree));
    }
    state.sending = false;
    const sendBtn = $('tutorSend');
    if (sendBtn) sendBtn.disabled = !canSend();
  }

  function wireDash() {
    const dash = $('tutorDashBtn');
    if (!dash || dash.dataset.wired) return;
    dash.dataset.wired = '1';
    dash.addEventListener('click', () => setOpen(!state.open, { restoreFocus: true, source: 'dash' }));
  }

  function watchQuiz() {
    const quiz = $('quiz');
    if (!quiz || quiz.dataset.tutorWatch) return;
    quiz.dataset.tutorWatch = '1';
    const observer = new MutationObserver(() => { if (state.open) placeTutor(); });
    observer.observe(quiz, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', () => { if (state.open) placeTutor(); });
  }

  loadTopics();
  loadTree();
  loadReports();
  wireDash();
  watchQuiz();
  const rememberedFlag = readFlagSession();
  if (flagSessionFresh(rememberedFlag)) state.flagSession = rememberedFlag;

  window.SkillgroveTutor = {
    button: button,
    isOpen: () => state.open,
    close: restore => setOpen(false, { restoreFocus: !!restore })
  };
})();
