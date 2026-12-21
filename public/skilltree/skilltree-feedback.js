/* Skill Tree — Feedback dialog.
   Shares live state through the non-enumerable globalThis.SkillgroveApp object.
   Other modules reach its bindings through the factory parameter. */
(function (root, factory) {
  if (!Object.prototype.hasOwnProperty.call(root, 'SkillgroveApp')) {
    Object.defineProperty(root, 'SkillgroveApp', {
      value: Object.create(null),
      writable: true,
      configurable: true
    });
  }
  factory(root.SkillgroveApp);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (app) {
  'use strict';


/* ====================== feedback ====================== */
const APP_VERSION = (window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.app && window.SKILLTREE_CONFIG.app.version) || '1';
const FEEDBACK_MAX = 4000;

function feedbackPage() {
  return (location.pathname || '/') + (location.search || '');
}

function feedbackContext() {
  const id = app.selected && app.byId[app.selected] ? app.selected : null;
  let agent = '';
  try { agent = navigator.userAgent || ''; } catch (e) { agent = ''; }
  if (agent.length > 400) agent = agent.slice(0, 400);
  return {
    skill_id: id,
    skill_name: id ? app.byId[id].name : null,
    user_agent: agent,
    view: app.filter.view,
    layout: app.ginkgoOwnsTree() ? 'ginkgo' : 'grid'
  };
}

function feedbackFailureMessage(kind) {
  if (kind === 'missing') return "Feedback isn't set up on the server yet, so this note wasn't saved. Please try again later.";
  if (kind === 'network') return "Couldn't reach the server. Please try again.";
  if (kind === 'unavailable') return "Feedback isn't available in this session.";
  return "Couldn't send that just now. Please try again.";
}

async function postFeedback(row) {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  if (!cfg || !cfg.url || !cfg.anonKey) return { ok: false, kind: 'unavailable' };
  let token = cfg.anonKey;
  try {
    const sb = window.SkillgroveAuth && window.SkillgroveAuth.client && window.SkillgroveAuth.client();
    if (sb) {
      const { data } = await sb.auth.getSession();
      if (data && data.session && data.session.access_token) token = data.session.access_token;
    }
  } catch (e) { }
  let res;
  try {
    res = await fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: 'Bearer ' + token,
        Prefer: 'return=minimal'
      },
      body: JSON.stringify(row)
    });
  } catch (e) {
    return { ok: false, kind: 'network' };
  }
  if (res.ok) return { ok: true };
  let body = {};
  try { body = await res.json(); } catch (e) { body = {}; }
  const code = String(body.code || '');
  const message = String(body.message || '').toLowerCase();
  const missing = res.status === 404 || code === 'PGRST205' || code === '42P01' || code === 'PGRST204'
    || message.includes('schema cache') || message.includes('does not exist') || message.includes('could not find the table');
  return { ok: false, kind: missing ? 'missing' : 'error' };
}

function showFeedbackError(text) {
  const err = app.$('fbError');
  if (!err) return;
  err.hidden = false;
  err.textContent = text;
}

async function submitFeedback() {
  const ta = app.$('fbMessage');
  const cat = app.$('fbCategory');
  const btn = app.$('fbSubmit');
  if (!ta || !btn) return;
  const message = ta.value.trim();
  if (!message) { showFeedbackError('Write a short message before submitting.'); ta.focus(); return; }
  if (message.length > FEEDBACK_MAX) { showFeedbackError('That note is too long. Please keep it under 4,000 characters.'); return; }
  const category = cat && (cat.value === 'bug' || cat.value === 'suggestion') ? cat.value : null;
  const user = window.SkillgroveAuth && window.SkillgroveAuth.getUser && window.SkillgroveAuth.getUser();
  const row = {
    user_id: user && user.id ? user.id : null,
    message,
    category,
    page: feedbackPage().slice(0, 2000),
    context: feedbackContext(),
    app_version: APP_VERSION
  };
  btn.disabled = true;
  const prev = btn.textContent;
  btn.textContent = 'Sending…';
  const result = await postFeedback(row);
  if (result.ok) {
    app.closeModal();
    app.toast('Thanks — your feedback was sent.');
    return;
  }
  btn.disabled = false;
  btn.textContent = prev;
  showFeedbackError(feedbackFailureMessage(result.kind));
}

function openFeedback() {
  const ta = app.el('textarea', { id: 'fbMessage', rows: '5', maxlength: String(FEEDBACK_MAX), placeholder: 'What happened, or what would help?' });
  const cat = app.el('select', { id: 'fbCategory', 'aria-label': 'Category, optional' },
    app.el('option', { value: '', text: 'No category' }),
    app.el('option', { value: 'bug', text: 'Bug' }),
    app.el('option', { value: 'suggestion', text: 'Suggestion' }));
  const err = app.el('p', { id: 'fbError', class: 'auth-msg error', hidden: true });
  const submit = app.el('button', { class: 'btn primary', id: 'fbSubmit', type: 'button', onclick: () => { submitFeedback(); } }, 'Submit');
  const body = app.el('div', { class: 'fb-form' },
    app.el('p', { class: 'pintro', text: "Guests can send this too. It goes to the feedback box for Elytraflight's Skill Tree with the skill you have open, this page, and your browser." }),
    app.el('label', { for: 'fbMessage', text: 'Message' }),
    ta,
    app.el('label', { for: 'fbCategory', text: 'Category (optional)' }),
    cat,
    err,
    app.el('div', { class: 'fb-submit' }, submit));
  app.openModal({ title: 'Report a bug / give feedback', body, actions: [{ label: 'Cancel' }] });
  const box = app.$('fbMessage');
  if (box) box.focus();
}
function openContribute() {
  const body = app.el('div', { class: 'contrib-note' },
    app.el('p', { text: 'The skill tree grows when people add skills, questions, and explainers. Start from the project repository.' }),
    app.el('p', {},
      app.el('a', {
        id: 'contribLink',
        href: 'https://github.com/isaacElytraflight/elytraflight-website',
        target: '_blank',
        rel: 'noopener noreferrer',
        text: 'github.com/isaacElytraflight/elytraflight-website'
      })));
  app.openModal({
    title: 'Please help contribute to skill tree!',
    body,
    actions: [{ label: 'Close', id: 'contribClose' }]
  });
  const heading = app.mEl.querySelector('h2');
  if (heading) {
    heading.id = 'contribTitle';
    app.mEl.setAttribute('aria-labelledby', 'contribTitle');
  }
}

app.APP_VERSION = APP_VERSION;
app.openContribute = openContribute;
app.openFeedback = openFeedback;
});
