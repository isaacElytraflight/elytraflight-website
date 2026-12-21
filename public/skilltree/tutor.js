/* Tutor sidebar. A signed-in student types; the site sends that message to the
   tutor-proxy Edge Function. The OpenRouter key stays on the function.
   The discussion tree is stored on this device, one message per node.
   Clear tree removes it. An outside agent uses a login code from the profile page. */
(function () {
  'use strict';

  const core = window.ElytraTutorCore;
  if (!core) return;

  const FLAG_SESSION_KEY = 'skilltree.tutor.flag-session.v1';
  const REPORT_KEY = 'skilltree.tutor.reports.v1';
  const TREE_KEY = 'skilltree.tutor.tree.v1';

  const state = {
    open: false,
    signedIn: false,
    accessToken: '',
    userId: '',
    tree: core.emptyDiscussion(),
    treeClearArmed: false,
    opener: 'quiz',
    reports: core.emptyReportState(),
    sending: false,
    clearAfterSend: false,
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

  let treeSavedAt = 0;
  let lastWrittenTree = '';
  let treeEpoch = 0;

  function readStoredTree() {
    try { return JSON.parse(storageGet(TREE_KEY) || 'null'); }
    catch (e) { return null; }
  }

  function storedSavedAt(raw) {
    const n = raw && Number(raw.savedAt);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function treeNeedsRewrite(raw, tree) {
    if (!raw || typeof raw !== 'object') return false;
    const incoming = Array.isArray(raw.nodes) ? raw.nodes : [];
    if (incoming.length !== tree.nodes.length) return true;
    return incoming.some(item => item && (item.ask != null || item.reply != null || item.student != null || item.tutor != null || item.user != null || item.assistant != null));
  }

  function loadTree() {
    const raw = readStoredTree();
    const hadNodes = !!(state.tree && state.tree.nodes && state.tree.nodes.length);
    try { state.tree = core.discussionNormalize(raw); }
    catch (e) { state.tree = core.emptyDiscussion(); }
    treeSavedAt = storedSavedAt(raw);
    lastWrittenTree = storageGet(TREE_KEY) || '';
    if (hadNodes && !state.tree.nodes.length) treeEpoch += 1;
    if (treeNeedsRewrite(raw, state.tree)) saveTree();
  }

  // Merge when storage changed since this tab last wrote, even if savedAt matches.
  // A replace write is a local clear. A newer empty store is a clear from another tab.
  function saveTree(opts) {
    const replace = !!(opts && opts.replace);
    const storedRaw = storageGet(TREE_KEY) || '';
    const stored = readStoredTree();
    const remap = Object.create(null);
    if (!replace && stored && storedRaw !== lastWrittenTree) {
      if (!Array.isArray(stored.nodes) || stored.nodes.length === 0) {
        state.tree = core.emptyDiscussion();
        treeEpoch += 1;
      } else {
        const merged = core.discussionMergeResult(state.tree, stored);
        Object.keys(merged.remap).forEach(id => { remap[id] = merged.remap[id]; });
        state.tree = core.pruneDiscussion(merged.tree, merged.tree.selectedId || merged.tree.branchTipId);
      }
    }
    treeSavedAt = Math.max(Date.now(), treeSavedAt + 1);
    const payload = {
      seq: state.tree.seq,
      nodes: state.tree.nodes,
      selectedId: state.tree.selectedId,
      branchTipId: state.tree.branchTipId,
      savedAt: treeSavedAt
    };
    const written = JSON.stringify(payload);
    if (storageSet(TREE_KEY, written)) lastWrittenTree = written;
    return remap;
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
    const header = document.querySelector('header');
    const bottom = header ? header.getBoundingClientRect().bottom : 0;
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
      closeEqPicker();
      const panel = $('tutorPanel');
      if (panel) panel.hidden = true;
      if (quiz) quiz.classList.remove('tutor-open');
      document.dispatchEvent(new Event('skilltree-tutor-layout'));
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
    document.dispatchEvent(new Event('skilltree-tutor-layout'));
    renderPanel();
    fitTutorInput();
    const focus = opts.focus !== false;
    refreshAccess().then(() => {
      if (!state.open) return;
      renderPanel();
      fitTutorInput();
      if (focus && !eqPickerOpen()) focusComposer();
    });
  }

  function tutorInputBox(input) {
    const cs = window.getComputedStyle(input);
    const fontSize = parseFloat(cs.fontSize) || 14;
    let line = parseFloat(cs.lineHeight);
    if (!Number.isFinite(line)) line = fontSize * 1.35;
    const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    return { line, pad, border, borderBox: cs.boxSizing === 'border-box' };
  }

  function tutorInputCap(input) {
    const panel = $('tutorPanel');
    const box = tutorInputBox(input);
    const one = box.line + box.pad + box.border;
    const six = box.line * 6 + box.pad + box.border;
    const panelH = panel && !panel.hidden ? panel.clientHeight : 0;
    const portion = panelH > 0 ? panelH * 0.4 : six;
    return Math.max(one, Math.min(six, portion));
  }

  function fitTutorInput() {
    const input = $('tutorInput');
    const panel = $('tutorPanel');
    if (!input || input.tagName !== 'TEXTAREA' || !panel || panel.hidden) return;
    const log = $('tutorLog');
    const box = tutorInputBox(input);
    const cap = tutorInputCap(input);
    // A single line that already fits does not need the height:0 measurement,
    // which forces layout on every key. A wrapped line, or a tall field that
    // should shrink back, still falls through.
    if (!input.value.includes('\n')) {
      const style = getComputedStyle(input);
      const line = parseFloat(style.lineHeight) || 0;
      const pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const one = line + pad + (box.borderBox ? box.border : 0);
      if (one > 0 && input.scrollHeight <= line + pad + 1 && input.offsetHeight <= one + 1) return;
    }
    const before = input.offsetHeight;
    input.style.height = '0px';
    // scrollHeight stops at the padding edge. A border-box height has to add the
    // border, or the last line is clipped while overflow stays hidden.
    const full = input.scrollHeight + (box.borderBox ? box.border : 0);
    const next = Math.min(Math.max(full, 0), cap);
    input.style.height = next + 'px';
    input.style.overflowY = full > next + 1 ? 'auto' : 'hidden';
    if (log && next !== before) log.scrollTop = log.scrollHeight;
    const body = panel.querySelector('.tutor-body');
    if (body) body.scrollTop = body.scrollHeight;
  }

  let eqField = null;

  function eqPickerOpen() {
    const picker = $('tutorEqPicker');
    return !!(picker && !picker.hidden);
  }

  function closeEqPicker(opts) {
    const picker = $('tutorEqPicker');
    const btn = $('tutorEq');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (picker) picker.hidden = true;
    if (eqField && typeof eqField.revert === 'function') {
      try { eqField.revert(); } catch (e) { /* field already removed */ }
    }
    eqField = null;
    const host = $('tutorEqField');
    if (host) host.replaceChildren();
    if (opts && opts.focus) {
      const input = $('tutorInput');
      if (input) input.focus();
    }
  }

  function mathQuillApi() {
    try { return window.MathQuill && window.MathQuill.getInterface && window.MathQuill.getInterface(2); }
    catch (e) { return null; }
  }

  function mountEqField() {
    const span = $('tutorEqField');
    if (!span) return null;
    span.replaceChildren();
    const MQ = mathQuillApi();
    if (!MQ) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'calc-fn';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', 'Equation');
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') event.preventDefault();
      });
      span.append(input);
      return {
        latex: function (v) {
          if (arguments.length) { input.value = v; return this; }
          return input.value;
        },
        focus: function () { input.focus(); return this; },
        revert: function () { input.remove(); }
      };
    }
    return MQ.MathField(span, {
      spaceBehavesLikeTab: true,
      autoCommands: 'pi theta sqrt alpha beta gamma delta epsilon lambda mu nu sigma phi omega'
    });
  }

  function openEqPicker() {
    const picker = $('tutorEqPicker');
    if (!picker) return;
    if (eqPickerOpen()) {
      closeEqPicker({ focus: true });
      return;
    }
    closeEqPicker();
    picker.hidden = false;
    const btn = $('tutorEq');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    eqField = mountEqField();
    if (eqField && typeof eqField.focus === 'function') eqField.focus();
  }

  function insertAtCaret(input, token) {
    const value = input.value || '';
    const start = input.selectionStart == null ? value.length : input.selectionStart;
    const end = input.selectionEnd == null ? value.length : input.selectionEnd;
    const before = value.slice(0, start);
    const after = value.slice(end);
    let chunk = token;
    if (before && !/\s$/.test(before)) chunk = ' ' + chunk;
    if (after && !/^\s/.test(after)) chunk += ' ';
    if ((before + chunk + after).length > 2000) return false;
    input.value = before + chunk + after;
    const caret = (before + chunk).length;
    if (typeof input.setSelectionRange === 'function') input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function insertEquation() {
    if (!eqField || typeof eqField.latex !== 'function') return;
    const latex = String(eqField.latex() || '').trim();
    if (!latex || latex.indexOf('\\(') >= 0 || latex.indexOf('\\)') >= 0) return;
    const input = $('tutorInput');
    if (!input) return;
    if (!insertAtCaret(input, '\\(' + latex + '\\)')) return;
    closeEqPicker({ focus: true });
    refreshDraftPreview();
    fitTutorInput();
  }

  function appendTutorParts(node, parts) {
    (parts || []).forEach(part => {
      if (!part) return;
      if (part.type === 'text') {
        node.append(document.createTextNode(part.text));
        return;
      }
      if (part.type === 'strong') {
        const strong = document.createElement('strong');
        appendTutorParts(strong, part.parts);
        node.append(strong);
        return;
      }
      if (part.type === 'code') {
        const code = document.createElement('code');
        code.textContent = part.text;
        if (part.block) {
          const pre = document.createElement('pre');
          pre.append(code);
          node.append(pre);
        } else node.append(code);
        return;
      }
      if (part.type === 'math') {
        const sp = document.createElement(part.display ? 'div' : 'span');
        sp.className = part.display ? 'mathd' : 'mathi';
        core.paintTutorMath(sp, part, window.katex);
        node.append(sp);
      }
    });
  }

  function renderTutorMessage(node, text) {
    node.replaceChildren();
    appendTutorParts(node, core.tutorMessageParts(text));
  }

  function scheduleDraftPreview() {
    const input = $('tutorInput');
    const text = input ? input.value : '';
    if (!core.tutorMessageHasMath(text)) {
      clearTimeout(scheduleDraftPreview.t);
      refreshDraftPreview();
      return;
    }
    clearTimeout(scheduleDraftPreview.t);
    scheduleDraftPreview.t = setTimeout(refreshDraftPreview, 150);
  }
  function refreshDraftPreview() {
    const preview = $('tutorDraftPreview');
    const input = $('tutorInput');
    if (!preview) return;
    const text = input ? input.value : '';
    if (!core.tutorMessageHasMath(text)) {
      preview.hidden = true;
      preview.replaceChildren();
      return;
    }
    preview.hidden = false;
    renderTutorMessage(preview, text);
  }

  function mount() {
    if ($('tutorPanel')) return;
    const panel = el('aside', {
      id: 'tutorPanel',
      class: 'tutor-panel',
      hidden: !state.open,
      'aria-label': 'Professor Ginkgo the AI tutor'
    }, [
      el('div', { class: 'calc-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'calc-bar' }, [
        el('h2', { id: 'tutorTitle', text: 'Professor Ginkgo the AI tutor' }),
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
        el('div', { class: 'tutor-tree-head' }, [
          el('h3', { id: 'tutorTreeLabel', class: 'tutor-tree-label', text: 'Discussion Tree' }),
          el('button', { type: 'button', class: 'btn small', id: 'tutorClearTree', onclick: armClearTree }, 'Clear tree')
        ]),
        el('div', { id: 'tutorClearConfirm', hidden: true }, [
          el('p', { class: 'tutor-note', text: 'Clear the discussion tree on this device?' }),
          el('button', { type: 'button', class: 'btn small', id: 'tutorClearTreeYes', onclick: confirmClearTree }, 'Clear tree'),
          el('button', { type: 'button', class: 'btn small', id: 'tutorClearTreeCancel', onclick: cancelClearTree }, 'Cancel')
        ]),
        el('div', { id: 'tutorTree', class: 'tutor-tree', role: 'group', 'aria-label': 'Discussion tree' }),
        el('div', { id: 'tutorLog', class: 'tutor-selected', role: 'log', 'aria-live': 'polite', 'aria-label': 'Selected message' })
      ]),
      el('form', { id: 'tutorForm', class: 'tutor-compose' }, [
        el('div', { id: 'tutorDraftPreview', class: 'tutor-draft-preview', hidden: true, 'aria-label': 'Equation preview' }),
        el('div', { class: 'tutor-compose-row' }, [
          el('textarea', { id: 'tutorInput', rows: '1', maxlength: '2000', placeholder: 'Write a message', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Message Professor Ginkgo' }),
          el('button', { type: 'button', class: 'btn small', id: 'tutorEq', 'aria-label': 'Insert equation', 'aria-expanded': 'false', title: 'Insert equation' }, 'Eq'),
          el('button', { type: 'submit', class: 'btn primary small', id: 'tutorSend' }, 'Send')
        ]),
        el('div', { id: 'tutorEqPicker', class: 'tutor-eq-picker', hidden: true }, [
          el('div', { id: 'tutorEqField', class: 'tutor-eq-field', 'aria-label': 'Equation' }),
          el('div', { class: 'tutor-eq-actions' }, [
            el('button', { type: 'button', class: 'btn small primary', id: 'tutorEqInsert' }, 'Insert'),
            el('button', { type: 'button', class: 'btn small', id: 'tutorEqCancel' }, 'Cancel')
          ])
        ])
      ])
    ]);
    const form = panel.querySelector('#tutorForm');
    const picker = panel.querySelector('#tutorEqPicker');
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (eqPickerOpen() && event.submitter && event.submitter.id !== 'tutorSend') return;
      send();
    });
    panel.querySelector('#tutorEq').addEventListener('click', () => openEqPicker());
    panel.querySelector('#tutorEqInsert').addEventListener('click', () => insertEquation());
    panel.querySelector('#tutorEqCancel').addEventListener('click', () => closeEqPicker({ focus: true }));
    picker.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeEqPicker({ focus: true });
    }, true);
    form.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || !eqPickerOpen()) return;
      if (!picker.contains(event.target)) return;
      if (event.target.closest && event.target.closest('button')) return;
      event.preventDefault();
    });
    const input = panel.querySelector('#tutorInput');
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && eqPickerOpen()) {
        event.preventDefault();
        closeEqPicker({ focus: true });
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (eqPickerOpen()) return;
        send();
      }
    });
    input.addEventListener('input', () => {
      fitTutorInput();
      scheduleDraftPreview();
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
      return;
    }
    host.append(el('p', { class: 'tutor-note', id: 'tutorReady', text: 'Type a message. Professor Ginkgo sees the skill or question on screen.' }));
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
    scrollSelectedNode();
  }

  function scrollSelectedNode() {
    const host = $('tutorTree');
    if (!host) return;
    const current = host.querySelector('.disc-node.sel');
    if (!current) return;
    const pad = 8;
    const hostRect = host.getBoundingClientRect();
    const nodeRect = current.getBoundingClientRect();
    if (nodeRect.top < hostRect.top + pad) host.scrollTop += nodeRect.top - hostRect.top - pad;
    else if (nodeRect.bottom > hostRect.bottom - pad) host.scrollTop += nodeRect.bottom - hostRect.bottom + pad;
    if (nodeRect.left < hostRect.left + pad) host.scrollLeft += nodeRect.left - hostRect.left - pad;
    else if (nodeRect.right > hostRect.right - pad) host.scrollLeft += nodeRect.right - hostRect.right + pad;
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
    const list = core.discussionShown(state.tree, node.id);
    log.replaceChildren();
    list.forEach(item => {
      const bubble = el('div', { class: 'tutor-bubble' + (item.id === node.id ? ' is-selected' : '') });
      bubble.append(el('span', { class: 'tutor-who', text: item.role === 'student' ? 'You' : 'Professor Ginkgo' }));
      const body = el('div', { class: 'tutor-msg' });
      renderTutorMessage(body, item.text);
      bubble.append(body);
      log.append(bubble);
    });
  }

  function chooseNode(id) {
    closeEqPicker();
    state.tree = core.discussionSelect(state.tree, id);
    saveTree();
    renderTree();
    renderSelected();
  }

  function renderClearTree() {
    const arm = $('tutorClearTree');
    const box = $('tutorClearConfirm');
    if (arm) arm.hidden = !!state.treeClearArmed;
    if (box) box.hidden = !state.treeClearArmed;
  }

  function renderPanel() {
    renderStatus();
    renderConnect();
    renderReport();
    renderClearTree();
    renderTree();
    renderSelected();
    const sendBtn = $('tutorSend');
    if (sendBtn) sendBtn.disabled = !canSend();
  }

  function armClearTree() {
    state.treeClearArmed = true;
    renderClearTree();
  }

  function cancelClearTree() {
    state.treeClearArmed = false;
    renderClearTree();
  }

  function emptyTreeNow() {
    state.tree = core.emptyDiscussion();
    state.treeClearArmed = false;
    treeEpoch += 1;
    saveTree({ replace: true });
    renderPanel();
  }

  function confirmClearTree() {
    emptyTreeNow();
  }

  function clearDiscussion() {
    if (state.sending) {
      state.clearAfterSend = true;
      return;
    }
    emptyTreeNow();
  }

  function canSend() {
    return state.signedIn && !state.sending;
  }

  function priorMessages(parentId) {
    if (!parentId) return [];
    return core.pathMessages(state.tree, parentId);
  }

  function addTreeNode(role, text, parentId, opts) {
    const spec = { role: role, text: text, parentId: parentId };
    if (opts && opts.select === false) spec.select = false;
    const added = core.discussionAdd(state.tree, spec);
    state.tree = added.tree;
    const remap = saveTree();
    renderTree();
    renderSelected();
    const liveId = added.node && remap[added.node.id] ? remap[added.node.id] : (added.node && added.node.id);
    return state.tree.nodes.filter(node => node.id === liveId)[0] || added.node;
  }

  function livePendingId(node) {
    if (!node) return null;
    const current = state.tree.nodes.filter(item => item.id === node.id)[0];
    if (current && current.role === node.role && current.text === node.text && current.created === node.created) {
      return current.id;
    }
    const moved = state.tree.nodes.filter(item => {
      return item.role === node.role && item.text === node.text && item.created === node.created;
    });
    return moved.length === 1 ? moved[0].id : null;
  }

  function landReply(text, replyParent, pendingId, epoch) {
    if (epoch != null && epoch !== treeEpoch) return;
    const parentId = replyParent && state.tree.nodes.some(node => node.id === replyParent) ? replyParent : null;
    const selected = state.tree.selectedId;
    const leftForAnother = !!(pendingId && selected && selected !== pendingId);
    addTreeNode('tutor', text, parentId, leftForAnother ? { select: false } : null);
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

  async function refreshAccess() {
    await refreshAuth();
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
    const epoch = treeEpoch;
    const parentId = core.discussionAttachId(state.tree);
    const parentNode = parentId ? state.tree.nodes.filter(node => node.id === parentId)[0] : null;
    const prior = priorMessages(parentId);
    const note = currentNote(snap);
    const student = addTreeNode('student', text, parentId);
    const pendingId = student ? student.id : null;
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
    if (treeEpoch !== epoch) return;
    const liveId = student ? livePendingId(student) : pendingId;
    const liveParent = parentNode ? livePendingId(parentNode) : null;
    const replyParent = liveId || liveParent;
    if (data && data.error === 'cap') {
      landReply("Today's free tutor allowance is used. It resets tomorrow.", replyParent, liveId, epoch);
      return;
    }
    if (data && data.error === 'ip_cap') {
      const note = data.message || "This network's free tutor allowance for today is used. It resets tomorrow.";
      landReply(note, replyParent, liveId, epoch);
      return;
    }
    if (!res || !res.ok || !data || !data.ok || !data.reply) {
      landReply('The tutor could not reply.', replyParent, liveId, epoch);
      return;
    }
    landReply(data.reply, replyParent, liveId, epoch);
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
  }

  async function send() {
    if (state.sending) return;
    const input = $('tutorInput');
    const text = input ? input.value.trim() : '';
    if (!text) return;
    state.sending = true;
    const sendBtn = $('tutorSend');
    if (sendBtn) sendBtn.disabled = true;
    const epoch = treeEpoch;
    try {
      await refreshAuth();
      if (!state.signedIn) {
        renderPanel();
        return;
      }
      closeEqPicker();
      if (input) input.value = '';
      fitTutorInput();
      refreshDraftPreview();
      renderPanel();
      const snap = quizSnapshot() || blankSnapshot();
      await sendProxy(text, snap);
    } catch (e) {
      if (treeEpoch === epoch) addTreeNode('tutor', 'The tutor could not reply.', core.discussionAttachId(state.tree));
    } finally {
      state.sending = false;
      if (state.clearAfterSend) {
        state.clearAfterSend = false;
        emptyTreeNow();
      } else {
        const btn = $('tutorSend');
        if (btn) btn.disabled = !canSend();
      }
    }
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
    window.addEventListener('resize', () => {
      if (state.open) {
        placeTutor();
        scrollSelectedNode();
      }
      fitTutorInput();
    });
  }

  loadTree();
  loadReports();
  wireDash();
  watchQuiz();
  window.addEventListener('storage', event => {
    if (!event || event.key !== TREE_KEY) return;
    loadTree();
    if (state.open) renderPanel();
  });
  const rememberedFlag = readFlagSession();
  if (flagSessionFresh(rememberedFlag)) state.flagSession = rememberedFlag;

  window.ElytraTutor = {
    button: button,
    isOpen: () => state.open,
    close: restore => setOpen(false, { restoreFocus: !!restore }),
    clearDiscussion: clearDiscussion
  };
})();
