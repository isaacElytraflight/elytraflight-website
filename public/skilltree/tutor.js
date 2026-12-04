/* Tutor sidebar. OpenRouter streams in this tab and is billed to the student.
   The OpenRouter key stays in memory and is not written to storage.
   The discussion tree is stored on this device. Bring-your-own-agent uses the session-token API.
   Topic notes are local summaries. */
(function () {
  'use strict';

  const core = window.SkillgroveTutorCore;
  if (!core) return;

  const MEMORY_KEY = 'skilltree.tutor.memory.v1';
  const SESSION_KEY = 'skilltree.tutor.session.v1';
  const FLAG_SESSION_KEY = 'skilltree.tutor.flag-session.v1';
  const REPORT_KEY = 'skilltree.tutor.reports.v1';
  const PKCE_KEY = 'skilltree.tutor.pkce.v1';
  const TREE_KEY = 'skilltree.tutor.tree.v1';

  const state = {
    open: false,
    mode: null,
    key: null,
    session: null,
    flagSession: null,
    connected: false,
    tree: core.emptyDiscussion(),
    rawById: Object.create(null),
    awaiting: [],
    opener: 'quiz',
    topics: [],
    reports: core.emptyReportState(),
    clientCursor: 0,
    polling: false,
    sending: false,
    authError: '',
    skillText: '',
    lastSkillId: '',
    reportNote: ''
  };

  function $(id) { return document.getElementById(id); }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function storageRemove(key) {
    try { localStorage.removeItem(key); } catch (e) { }
  }
  function sessionGet(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function sessionSet(key, value) {
    try { sessionStorage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function sessionRemove(key) {
    try { sessionStorage.removeItem(key); } catch (e) { }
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

  function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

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

  function readSession() {
    try {
      const raw = JSON.parse(storageGet(SESSION_KEY) || 'null');
      if (!raw || !raw.id || !raw.token || !raw.expires_at) return null;
      if (Date.parse(raw.expires_at) <= Date.now()) {
        storageRemove(SESSION_KEY);
        return null;
      }
      return raw;
    } catch (e) { return null; }
  }
  function writeSession(session) {
    const stored = Object.assign({}, session);
    if (state.lastSkillId) stored.lastSkillId = state.lastSkillId;
    storageSet(SESSION_KEY, JSON.stringify(stored));
  }

  function quizSnapshot() {
    const grove = window.__skillgrove;
    if (!grove || typeof grove.tutorSnapshot !== 'function') return null;
    try { return grove.tutorSnapshot(); } catch (e) { return null; }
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

  async function httpCreate(origin, student, install) {
    let res;
    try {
      res = await doFetch(origin.replace(/\/$/, '') + '/api/agent/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ student_id: student, install_id: install })
      });
    } catch (e) { return null; }
    if (!res || !res.ok) return null;
    const data = await readJson(res);
    if (!data || !data.ok || !data.id || !data.token) return null;
    return {
      transport: 'http',
      apiBase: origin.replace(/\/$/, ''),
      id: data.id,
      token: data.token,
      expires_at: data.expires_at
    };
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

  async function createRemote() {
    const student = studentId();
    const install = browserInstallId();
    if (!install) return null;
    const configured = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.agentApi;
    if (configured) return httpCreate(String(configured), student, install);
    const same = await httpCreate(location.origin, student, install);
    if (same) return same;
    return rpcCreate(student, install);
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
    if (flagSessionFresh(state.session)) return keepFlagSession(state.session);
    const install = browserInstallId();
    if (!install) return null;
    const created = await rpcCreate(studentId(), install);
    if (!created) return null;
    return keepFlagSession(created);
  }

  function flagWriterId() {
    if (flagSessionFresh(state.flagSession)) return state.flagSession.id;
    const remembered = readFlagSession();
    if (flagSessionFresh(remembered)) return remembered.id;
    if (flagSessionFresh(state.session)) return state.session.id;
    return '';
  }

  async function flagAuth(questionId) {
    const session = await ensureFlagSession();
    const id = questionId == null ? '' : String(questionId);
    if (!session || !id || id.length > 120 || !/^[A-Za-z0-9_.:/-]+$/.test(id)) return null;
    return { token: session.token, sessionId: session.id };
  }

  async function sessionRequest(path, opts) {
    const session = state.session;
    if (!session) return null;
    if (session.transport === 'rpc') return null;
    let res;
    try {
      res = await doFetch(session.apiBase.replace(/\/$/, '') + '/api/agent/session/' + session.id + path, Object.assign({
        headers: {
          Authorization: 'Bearer ' + session.token,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        }
      }, opts || {}));
    } catch (e) { return null; }
    const data = await readJson(res);
    if (data && (data.error === 'expired' || data.error === 'unauthorized')) {
      dropSession();
    }
    return data;
  }

  function dropSession() {
    state.session = null;
    state.connected = false;
    state.polling = false;
    storageRemove(SESSION_KEY);
    renderStatus();
  }

  async function getStatus() {
    if (!state.session) return null;
    if (state.session.transport === 'rpc') return rpcCall(state.session, 'status', {});
    return sessionRequest('', { method: 'GET' });
  }

  async function pollClient(wait) {
    if (!state.session) return null;
    if (state.session.transport === 'rpc') {
      const data = await rpcCall(state.session, 'poll_client', { cursor: state.clientCursor });
      if (data) data.immediate = true;
      return data;
    }
    return sessionRequest('/client?cursor=' + encodeURIComponent(state.clientCursor) + '&wait=' + encodeURIComponent(wait), { method: 'GET' });
  }

  async function postStudent(body) {
    if (!state.session) return null;
    if (state.session.transport === 'rpc') return rpcCall(state.session, 'post', body);
    return sessionRequest('/messages', { method: 'POST', body: JSON.stringify(body) });
  }

  async function postUndo(questionId) {
    if (!state.session) return null;
    if (state.session.transport === 'rpc') return rpcCall(state.session, 'undo', { question_id: questionId });
    return sessionRequest('/undo', { method: 'POST', body: JSON.stringify({ question_id: questionId }) });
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
    if (opts.focus !== false) {
      const input = $('tutorInput');
      const sign = $('tutorOpenRouter');
      if (input && !input.disabled) input.focus();
      else if (sign) sign.focus();
    }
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
        el('div', { id: 'tutorSkillBox', hidden: true }, [
          el('p', { class: 'tutor-note', text: 'Paste this skill into your agent, or run the MCP tool it names.' }),
          el('textarea', { id: 'tutorSkillText', readonly: 'readonly', 'aria-label': 'Tutor skill' }),
          el('button', { type: 'button', class: 'btn small', id: 'tutorSkillCopy', onclick: copySkill }, 'Copy skill')
        ]),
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
        el('input', { id: 'tutorInput', type: 'text', maxlength: '2000', placeholder: 'Write a message', autocomplete: 'off', 'aria-label': 'Message the tutor' }),
        el('button', { type: 'submit', class: 'btn primary small', id: 'tutorSend' }, 'Send')
      ]),
      el('details', { id: 'tutorMemory' }, [
        el('summary', { text: 'What the tutor remembers' }),
        el('ul', { id: 'tutorMemoryList' }),
        el('button', { type: 'button', class: 'btn small', id: 'tutorMemoryClear', onclick: clearMemory }, 'Clear'),
        el('p', { class: 'tutor-note', text: 'Short topic notes on this device, or in your own agent. Not a full chat log. You can clear them.' })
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

  function statusText() {
    if (state.mode === 'openrouter' && state.key) return core.STATUS_CONNECTED;
    if (state.mode === 'agent') return core.statusLine(!!state.connected);
    return '';
  }

  function renderStatus() {
    const node = $('tutorStatus');
    if (node) node.textContent = statusText();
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
    if (state.mode === 'openrouter' && state.key) {
      host.append(
        el('p', { class: 'tutor-note', text: 'Signed in with OpenRouter. Replies stream in this browser and are billed to your OpenRouter balance.' }),
        el('button', { type: 'button', class: 'btn small', id: 'tutorLeaveRouter', onclick: leaveRouter }, 'Leave OpenRouter')
      );
      return;
    }
    host.append(
      el('p', { class: 'tutor-note', text: 'Sign in with OpenRouter to stream replies here, billed to your balance. Or bring your own agent.' }),
      el('button', { type: 'button', class: 'btn small', id: 'tutorOpenRouter', onclick: signIn }, 'Sign in with OpenRouter'),
      el('button', { type: 'button', class: 'btn small', id: 'tutorBringAgent', onclick: startAgent }, 'Bring your own agent')
    );
    if (state.authError) host.append(el('p', { class: 'tutor-note', id: 'tutorAuthError', text: state.authError }));
  }

  function renderSkill() {
    const box = $('tutorSkillBox');
    const area = $('tutorSkillText');
    if (!box || !area) return;
    const show = state.mode === 'agent' && !!state.skillText;
    box.hidden = !show;
    if (show && area.value !== state.skillText) area.value = state.skillText;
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
    renderSkill();
    renderReport();
    renderTree();
    renderSelected();
    renderMemory();
    const sendBtn = $('tutorSend');
    if (sendBtn) sendBtn.disabled = state.sending || !canSend();
  }

  function canSend() {
    if (state.mode === 'openrouter' && state.key) return true;
    if (state.mode === 'agent' && state.session) return true;
    return false;
  }

  function priorMessages(parentId) {
    if (!parentId) return [];
    return core.discussionPath(state.tree, parentId, core.DISCUSSION_PATH_LIMIT).map(node => {
      const stored = node.role === 'student' ? state.rawById[node.id] : '';
      const content = stored || node.text;
      if (!content) return null;
      return { role: node.role === 'tutor' ? 'assistant' : 'user', content: content };
    }).filter(Boolean);
  }

  function addTreeNode(role, text, parentId, raw) {
    const added = core.discussionAdd(state.tree, { role: role, text: text, parentId: parentId });
    state.tree = added.tree;
    if (added.node && raw) state.rawById[added.node.id] = raw;
    saveTree();
    renderTree();
    renderSelected();
    return added.node;
  }

  function showTutorText(id, text) {
    state.tree = core.discussionUpdate(state.tree, id, text);
    saveTree();
    renderSelected();
  }

  async function copySkill() {
    const area = $('tutorSkillText');
    if (!area) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(area.value);
      else { area.focus(); area.select(); }
    } catch (e) {
      area.focus();
      area.select();
    }
  }

  function clearMemory() {
    state.topics = [];
    saveTopics();
    renderMemory();
  }

  function leaveRouter() {
    state.key = null;
    state.mode = state.session ? 'agent' : null;
    renderPanel();
  }

  function base64url(bytes) {
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  async function signIn() {
    state.authError = '';
    const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
    const verifier = base64url(verifierBytes);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = base64url(new Uint8Array(digest));
    const oauthState = base64url(crypto.getRandomValues(new Uint8Array(16)));
    sessionSet(PKCE_KEY, JSON.stringify({ verifier: verifier, state: oauthState }));
    const callback = location.origin + location.pathname;
    const url = new URL('https://openrouter.ai/auth');
    url.searchParams.set('callback_url', callback);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('state', oauthState);
    url.searchParams.set('key_label', "Elytraflight's Skill Tree tutor");
    location.assign(url.toString());
  }

  function stripOAuthParams() {
    const url = new URL(location.href);
    if (!url.searchParams.has('code') && !url.searchParams.has('state')) return;
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  async function finishOAuth() {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    if (!code) return;
    let pending = null;
    try { pending = JSON.parse(sessionGet(PKCE_KEY) || 'null'); } catch (e) { pending = null; }
    if (!pending || !pending.verifier) return;
    if (pending.state && params.get('state') && pending.state !== params.get('state')) return;
    sessionRemove(PKCE_KEY);
    state.mode = 'openrouter';
    let res;
    try {
      res = await doFetch('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          code: code,
          code_verifier: pending.verifier,
          code_challenge_method: 'S256'
        })
      });
    } catch (e) {
      state.authError = 'OpenRouter did not answer.';
      stripOAuthParams();
      return;
    }
    const data = await readJson(res) || {};
    const key = data.key || (data.data && data.data.key);
    if (!res.ok || !key) {
      state.authError = 'OpenRouter did not return a key.';
      stripOAuthParams();
      return;
    }
    state.key = key;
    state.authError = '';
    stripOAuthParams();
  }

  async function skillTemplate() {
    try {
      const res = await doFetch(new URL('tutor-skill.md', document.baseURI).href);
      if (res && res.ok) {
        const text = await res.text();
        if (text && text.indexOf('{{PROACTIVE_RULES}}') >= 0) return text;
      }
    } catch (e) { }
    return core.PROACTIVE_RULES + '\n\n{{TRANSPORT_NOTES}}\n';
  }

  async function fillSkill(session) {
    const template = await skillTemplate();
    const cfg = supabaseCfg();
    return core.skillDocument(template, {
      transport: session.transport,
      apiBase: session.apiBase || location.origin,
      token: session.token,
      id: session.id,
      expires: session.expires_at,
      supabaseUrl: session.supabaseUrl || (cfg && String(cfg.url).replace(/\/$/, '')) || '',
      anonKey: session.anonKey || (cfg && cfg.anonKey) || ''
    });
  }

  async function startAgent() {
    state.mode = 'agent';
    state.authError = '';
    const existing = state.session || readSession();
    if (existing) {
      state.session = existing;
      state.skillText = state.skillText || await fillSkill(existing);
      writeSession(existing);
      renderPanel();
      startLoops();
      return;
    }
    const created = await createRemote();
    if (!created) {
      state.connected = false;
      state.skillText = '';
      renderPanel();
      return;
    }
    state.session = created;
    state.skillText = await fillSkill(created);
    writeSession(created);
    renderPanel();
    startLoops();
  }

  function startLoops() {
    if (state.polling || !state.session) return;
    state.polling = true;
    statusLoop();
    clientLoop();
  }

  async function statusLoop() {
    while (state.polling && state.session) {
      const st = await getStatus();
      if (st && st.ok) state.connected = !!st.connected;
      renderStatus();
      await sleep(2000);
    }
  }

  async function clientLoop() {
    while (state.polling && state.session) {
      const polled = await pollClient(20000);
      if (polled && polled.ok && Array.isArray(polled.events)) {
        for (let i = 0; i < polled.events.length; i++) await applyClientEvent(polled.events[i]);
        if (polled.cursor != null) state.clientCursor = polled.cursor;
      }
      if (polled && polled.ok && polled.connected != null) {
        state.connected = !!polled.connected;
        renderStatus();
      }
      if (!polled || !polled.ok || polled.immediate || !polled.events || !polled.events.length) {
        if (!state.session || state.session.transport === 'rpc' || !polled || polled.immediate) await sleep(2000);
      }
    }
  }

  function eventReport(event) {
    if (event.report) return event.report;
    if (event.body && event.body.report) return event.body.report;
    return null;
  }

  async function applyClientEvent(event) {
    const type = event.type;
    if (type === 'reply') {
      const text = event.text || (event.body && event.body.text) || '';
      if (!text) return;
      const queued = state.awaiting.shift();
      const parentId = queued || core.discussionAttachId(state.tree);
      addTreeNode('tutor', text, parentId);
      const parent = state.tree.nodes.filter(node => node.id === parentId)[0];
      const snap = quizSnapshot();
      state.topics = core.rememberTopic(state.topics, parent && parent.role === 'student' ? parent.text : '', snap && snap.question && snap.question.id);
      saveTopics();
      renderMemory();
      return;
    }
    if (type === 'report') {
      const report = eventReport(event);
      if (!report || !report.questionId) return;
      const snap = quizSnapshot();
      const skillId = event.skillId || (event.body && event.body.skillId) || state.lastSkillId || (snap && snap.skill && snap.skill.id) || '';
      if (skillId) {
        state.lastSkillId = skillId;
        if (state.session) writeSession(state.session);
      }
      const filed = await fileFlag(report, skillId, snap);
      if (!filed || filed.ok === false) {
        state.reportNote = flagFailureNote(filed && filed.error);
        renderReport();
        return;
      }
      state.reports = {
        count: state.reports.count,
        byQuestion: Object.assign({}, state.reports.byQuestion, { [report.questionId]: report })
      };
      saveReports();
      state.reportNote = '';
      renderReport();
      return;
    }
    if (type === 'undo') {
      const id = event.questionId || (event.body && event.body.questionId);
      await applyUndo(id, state.session);
      renderReport();
    }
  }

  function dropLocalReport(id) {
    const undone = core.undoReport(state.reports, id);
    if (!undone.ok) return false;
    state.reports = undone.state;
    saveReports();
    state.reportNote = '';
    return true;
  }

  function undoClearedStampedFlag(session) {
    return !!(session && session.transport === 'rpc' && flagWriterId() === session.id);
  }

  async function applyUndo(id, session) {
    if (undoClearedStampedFlag(session)) dropLocalReport(id);
    else await undoFlag(id);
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

  function flagFailureNote(error) {
    if (error === 'forbidden') return 'This question already has a report.';
    if (error === 'rate') return 'Report limit reached. Try again later.';
    return 'The report was not saved.';
  }

  async function fileFlag(report, skillId, snap) {
    const telemetry = window.SkillgroveTelemetry;
    const source = snap || quizSnapshot();
    const skill = skillId || state.lastSkillId || (source && source.skill && source.skill.id) || '';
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
    if (!validated.ok) return { ok: false, error: validated.error };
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

  async function undoCurrent() {
    const snap = quizSnapshot();
    const id = snap && snap.question && snap.question.id;
    if (!id) return;
    const posted = await postUndo(id);
    if (posted && posted.ok) await applyUndo(id, state.session);
    else await undoFlag(id);
    renderReport();
  }

  async function streamCompletion(body, onText) {
    const res = await doFetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + state.key,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'HTTP-Referer': location.origin,
        'X-Title': "Elytraflight's Skill Tree"
      },
      body: JSON.stringify(body)
    });
    const accum = core.createStreamAccum();
    if (!res || !res.ok || !res.body) {
      onText('The tutor could not reply' + (res && res.status ? ' (' + res.status + ').' : '.'));
      return accum;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      buf += decoder.decode(step.value, { stream: true });
      let nl = buf.indexOf('\n');
      while (nl >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.indexOf('data:') === 0) {
          const data = line.slice(5).trim();
          if (data && data !== '[DONE]') {
            try {
              const json = JSON.parse(data);
              const delta = json.choices && json.choices[0] && json.choices[0].delta;
              if (delta) core.applyChatDelta(accum, delta);
              if (accum.content) onText(accum.content);
            } catch (e) { /* a split JSON line arrives with the next chunk */ }
          }
        }
        nl = buf.indexOf('\n');
      }
    }
    return accum;
  }

  async function sendOpenRouter(text, snap) {
    const packed = core.envelope(Object.assign({}, snap, { topics: state.topics }), text, state.topics);
    const parentId = core.discussionAttachId(state.tree);
    const prior = priorMessages(parentId);
    const student = addTreeNode('student', text, parentId, JSON.stringify(packed));
    let tutorId = null;
    function showReply(replyText) {
      if (!tutorId) {
        const node = addTreeNode('tutor', replyText, student ? student.id : parentId);
        tutorId = node && node.id;
        return;
      }
      showTutorText(tutorId, replyText);
    }
    let nextBody = core.openRouterBody({
      hintOnly: packed.context.hintOnly,
      messages: prior,
      envelope: packed
    });
    for (let round = 0; round < 2; round++) {
      const accum = await streamCompletion(nextBody, showReply);
      const calls = core.toolCalls(accum).filter(call => call.name);
      if (!calls.length) break;
      const toolMessages = [];
      for (let i = 0; i < calls.length; i++) {
        const call = calls[i];
        const args = core.parseToolArguments(call.arguments);
        let output;
        if (args == null) output = { ok: false, error: 'invalid' };
        else if (call.name === 'report_question') output = await fileReport(args, snap);
        else if (call.name === 'get_learner_context') output = core.deepContext(Object.assign({}, snap, { topics: state.topics }), state.topics);
        else output = { ok: false, error: 'tool' };
        toolMessages.push({
          role: 'tool',
          tool_call_id: call.id || ('call_' + i),
          content: JSON.stringify(output)
        });
      }
      nextBody = {
        model: 'openrouter/auto',
        stream: true,
        tools: core.TOOLS,
        messages: nextBody.messages.concat([
          {
            role: 'assistant',
            content: accum.content || null,
            tool_calls: calls.map((call, i) => ({
              id: call.id || ('call_' + i),
              type: 'function',
              function: { name: call.name, arguments: call.arguments || '{}' }
            }))
          }
        ], toolMessages)
      };
    }
    if (!tutorId) showReply('The tutor could not reply.');
    saveTree();
    state.topics = core.rememberTopic(state.topics, text, snap.question && snap.question.id);
    saveTopics();
    renderMemory();
  }

  async function sendAgent(text, snap) {
    const packed = core.envelope(Object.assign({}, snap, { topics: state.topics }), text, state.topics);
    packed.deepContext = core.deepContext(Object.assign({}, snap, { topics: state.topics }), state.topics);
    const parentId = core.discussionAttachId(state.tree);
    const student = addTreeNode('student', text, parentId);
    if (student) state.awaiting.push(student.id);
    const posted = await postStudent(packed);
    if (!posted || !posted.ok) {
      if (student) state.awaiting = state.awaiting.filter(id => id !== student.id);
      addTreeNode('tutor', 'The message did not reach your agent.', student ? student.id : parentId);
    }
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

  async function send() {
    if (state.sending || !canSend()) return;
    const input = $('tutorInput');
    const text = input ? input.value.trim() : '';
    if (!text) return;
    const snap = quizSnapshot() || blankSnapshot();
    if (snap.skill && snap.skill.id) state.lastSkillId = snap.skill.id;
    if (state.session) writeSession(state.session);
    state.sending = true;
    if (input) input.value = '';
    renderPanel();
    try {
      if (state.mode === 'openrouter' && state.key) await sendOpenRouter(text, snap);
      else await sendAgent(text, snap);
    } catch (e) {
      addTreeNode('tutor', 'The tutor could not reply.', core.discussionAttachId(state.tree));
    }
    state.sending = false;
    const sendBtn = $('tutorSend');
    if (sendBtn) sendBtn.disabled = !canSend();
  }

  function rememberKey(key) {
    state.key = key;
    state.mode = 'openrouter';
    state.authError = '';
    if (state.open) renderPanel();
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
  const saved = readSession();
  if (saved) {
    state.session = saved;
    state.lastSkillId = saved.lastSkillId || '';
    state.mode = 'agent';
    fillSkill(saved).then(text => {
      state.skillText = text;
      if (state.open) renderSkill();
    });
    startLoops();
  }
  finishOAuth().then(() => { if (state.open) renderPanel(); });

  window.SkillgroveTutor = {
    button: button,
    isOpen: () => state.open,
    close: restore => setOpen(false, { restoreFocus: !!restore }),
    _rememberKey: rememberKey
  };
})();
