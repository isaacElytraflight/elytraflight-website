/* Skill Tree — Shared modal open/close and the queue dialog.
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


/* ====================== modal / queue ====================== */
let mb, mEl;
let modalFocusBack = null;
let treeScopeFocusBack = null;
/* The dialog stays in the page. Open and close only show or hide it, so the
   tree's camera, selection, morph timer, and the control nodes survive. */
function treeScopeOpen() {
  const back = app.$('treeScopeBack');
  return !!(back && !back.hidden);
}
function openTreeScope() {
  const back = app.$('treeScopeBack');
  if (!back || !back.hidden) return;
  treeScopeFocusBack = document.activeElement;
  back.hidden = false;
  const btn = app.$('treeScopeBtn');
  if (btn) btn.setAttribute('aria-expanded', 'true');
  const closeBtn = app.$('treeScopeClose');
  if (closeBtn) closeBtn.focus();
  app.placeScopePanel();
}
function closeTreeScope() {
  const back = app.$('treeScopeBack');
  if (!back || back.hidden) return;
  back.hidden = true;
  const btn = app.$('treeScopeBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  const backTo = treeScopeFocusBack;
  treeScopeFocusBack = null;
  try { if (backTo && backTo.focus && document.contains(backTo)) backTo.focus(); } catch (e) { }
}

function openModal({ title, body, actions, wide }) {
  modalFocusBack = document.activeElement;
  mEl.innerHTML = ''; mEl.classList.toggle('wide', !!wide); mEl.removeAttribute('aria-labelledby'); mEl.append(app.el('h2', { text: title }), body);
  const acts = app.el('div', { class: 'acts' });
  (actions || [{ label: 'Close' }]).forEach(a => acts.append(app.el('button', { class: 'btn ' + (a.kind || ''), id: a.id || null, onclick: () => { closeModal(); a.onClick && a.onClick() } }, a.label)));
  mEl.append(acts); mb.classList.add('open');
  const f = mEl.querySelector('.acts .btn.primary,.acts .btn.hot') || mEl.querySelector('.acts .btn'); f && f.focus();
}

function closeModal() { if (!mb.classList.contains('open')) return; mb.classList.remove('open'); mEl.innerHTML = ''; mEl.removeAttribute('aria-labelledby'); try { modalFocusBack && modalFocusBack.focus && modalFocusBack.focus() } catch (e) { } }

app.closeModal = closeModal;
app.closeTreeScope = closeTreeScope;
Object.defineProperty(app, "mEl", {
    get: function () { return mEl; },
    set: function (v) { mEl = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "mb", {
    get: function () { return mb; },
    set: function (v) { mb = v; },
    enumerable: true,
    configurable: true
  });
app.openModal = openModal;
app.openTreeScope = openTreeScope;
app.treeScopeOpen = treeScopeOpen;
});
