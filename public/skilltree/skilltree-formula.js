/* Skill Tree — Shared MathQuill formula field and LaTeX-to-SkillExpr conversion.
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

const FORMULA_AUTO_COMMANDS = 'pi theta sqrt alpha beta gamma delta epsilon lambda mu nu sigma phi omega';
// Quiz answers are SkillExpr strings. Auto-converting `sqrt` puts the cursor
// inside a radical, so a typed `sqrt(x)+1` would grade as `sqrt(x+1)`.
const FORMULA_QUIZ_AUTO_COMMANDS = 'pi theta alpha beta gamma delta epsilon lambda mu nu sigma phi omega';

/** Return the MathQuill v2 interface, or null when the library is missing. */
function formulaMathQuill() {
  try { return window.MathQuill && window.MathQuill.getInterface && window.MathQuill.getInterface(2); }
  catch (e) { return null; }
}

/**
 * Convert MathQuill LaTeX into the SkillExpr string the calculator and
 * symbolic grader already parse. Returns null when the LaTeX is unreadable,
 * `{ incomplete: true }` when a group is still open, or the expression text.
 */
function latexToSkill(src) {
  const s = String(src || '');
  let i = 0;
  let bad = false;
  let incomplete = false;
  const names = {
    pi: 'pi', theta: 'theta', alpha: 'alpha', beta: 'beta', gamma: 'gamma',
    delta: 'delta', epsilon: 'epsilon', varepsilon: 'epsilon', lambda: 'lambda',
    mu: 'mu', nu: 'nu', xi: 'xi', rho: 'rho', sigma: 'sigma', tau: 'tau',
    phi: 'phi', varphi: 'phi', chi: 'chi', psi: 'psi', omega: 'omega',
    Gamma: 'Gamma', Delta: 'Delta', Theta: 'Theta', Lambda: 'Lambda',
    Xi: 'Xi', Pi: 'Pi', Sigma: 'Sigma', Phi: 'Phi', Psi: 'Psi', Omega: 'Omega',
    sin: 'sin', cos: 'cos', tan: 'tan', ln: 'ln', log: 'log', exp: 'exp', abs: 'abs',
    cdot: '*', times: '*', div: '/'
  };
  function skip() { while (s[i] === ' ' || s[i] === '\t') i++; }
  function parseSeq(stop) {
    let out = '';
    while (i < s.length && s[i] !== stop) {
      const from = i;
      skip();
      const spaced = i > from;
      if (i >= s.length || s[i] === stop) break;
      // MathQuill writes a space after a command. That space separates tokens
      // (\pi r is pi times r), so keep it as multiplication instead of gluing names.
      if (spaced && out && /[A-Za-z0-9_)]$/.test(out) && /[A-Za-z0-9({\\]/.test(s[i])) out += '*';
      if (s[i] === '^') {
        i++;
        const exp = parseGroup();
        if (!exp) { incomplete = true; continue; }
        out += '^(' + exp + ')';
        continue;
      }
      if (s[i] === '_') {
        i++;
        const sub = parseGroup();
        if (!sub) { incomplete = true; continue; }
        if (/^[A-Za-z0-9]+$/.test(sub)) out += '_' + sub;
        else bad = true;
        continue;
      }
      const before = i;
      out += parseAtom();
      if (i === before) { bad = true; i++; }
    }
    return out;
  }
  function parseGroup() {
    skip();
    if (s[i] === '{') { i++; const inner = parseSeq('}'); if (s[i] === '}') i++; return inner; }
    return parseAtom();
  }
  function parseAtom() {
    skip();
    if (i >= s.length) return '';
    if (s[i] === '{') return parseGroup();
    if (s[i] === '\\') return parseCommand();
    if (s[i] === '^' || s[i] === '_') return '';
    if (s[i] === '}') { bad = true; i++; return ''; }
    return s[i++];
  }
  function parseCommand() {
    i++;
    if (s[i] === ' ' || s[i] === ',' || s[i] === ';' || s[i] === '!' || s[i] === ':') { i++; return ''; }
    if (s[i] === '\\') { i++; return ''; }
    if (s[i] && '\\{}()[]|%&'.includes(s[i])) return s[i++];
    let name = '';
    while (i < s.length && /[A-Za-z]/.test(s[i])) name += s[i++];
    if (!name) { bad = true; return ''; }
    if (name === 'left' || name === 'right') return '';
    if (name === 'frac' || name === 'dfrac' || name === 'cfrac' || name === 'tfrac') {
      const num = parseGroup();
      const den = parseGroup();
      if (!num || !den) { incomplete = true; return ''; }
      return '(' + num + ')/(' + den + ')';
    }
    if (name === 'sqrt') {
      let n = '';
      skip();
      if (s[i] === '[') { i++; n = parseSeq(']'); if (s[i] === ']') i++; }
      const body = parseGroup();
      if (!body) { incomplete = true; return ''; }
      if (String(n).trim()) return '(' + body + ')^(1/(' + n + '))';
      return 'sqrt(' + body + ')';
    }
    if (name === 'operatorname') return parseGroup();
    if (Object.prototype.hasOwnProperty.call(names, name)) return names[name];
    bad = true;
    return '';
  }
  const text = parseSeq('');
  if (bad) return null;
  if (incomplete) return { incomplete: true };
  return text.trim();
}

/**
 * Turn a formula field's LaTeX into the expression string SkillExpr.grade
 * expects. Empty LaTeX stays empty so the grader's empty-entry path is unchanged.
 */
function formulaExprFromLatex(latex) {
  const skill = latexToSkill(latex);
  if (skill && typeof skill === 'object' && skill.incomplete) {
    return { invalid: true, text: '', message: 'Could not read that expression.' };
  }
  if (skill == null) {
    return { invalid: true, text: '', message: 'Could not read that expression.' };
  }
  return { invalid: false, text: String(skill) };
}

/** Mark the formula host and the control that receives focus as invalid, or clear that mark. */
function markFormulaInvalid(host, invalid) {
  if (!host) return;
  const flag = invalid ? 'true' : 'false';
  host.setAttribute('aria-invalid', flag);
  const control = host.querySelector('textarea, input');
  if (control) control.setAttribute('aria-invalid', flag);
}

function lockFormulaHost(host, locked) {
  if (!host) return;
  host.classList.toggle('formula-locked', !!locked);
  host.setAttribute('aria-disabled', locked ? 'true' : 'false');
  const textarea = host.querySelector('textarea');
  if (textarea) textarea.disabled = !!locked;
  const input = host.querySelector('input');
  if (input) input.disabled = !!locked;
}

/** MathQuill Node class. Its `byId` map keeps every mounted node, including after revert. */
let mathQuillNodeClass = null;

/**
 * Remember MathQuill's node class from a live controller so teardown can
 * drop registry entries after the field DOM is gone.
 */
function rememberMathQuillRegistry(controller) {
  if (mathQuillNodeClass || !controller || !controller.root) return;
  let proto = controller.root;
  while (proto) {
    if (proto.constructor && proto.constructor.byId) {
      mathQuillNodeClass = proto.constructor;
      return;
    }
    proto = Object.getPrototypeOf(proto);
  }
}

/**
 * Collect MathQuill node ids under `node`, including the cursor.
 * Cursor nodes often have an empty jQ list, so a DOM query misses them.
 */
function collectMathQuillNodeIds(node, ids, seen) {
  if (!node || seen.has(node)) return;
  seen.add(node);
  if (node.id != null) ids.push(node.id);
  if (node.cursor) collectMathQuillNodeIds(node.cursor, ids, seen);
  if (typeof node.eachChild === 'function') {
    try {
      node.eachChild(function (child) { collectMathQuillNodeIds(child, ids, seen); });
    } catch (e) { /* tree already torn down */ }
  }
}

/** Ids for one live MathQuill controller, gathered before revert empties the host. */
function mathQuillIdsForController(controller) {
  const ids = [];
  if (!controller) return ids;
  rememberMathQuillRegistry(controller);
  const seen = new Set();
  collectMathQuillNodeIds(controller.root, ids, seen);
  if (controller.cursor) collectMathQuillNodeIds(controller.cursor, ids, seen);
  return ids;
}

/**
 * Stop MathQuill timers and drop the handler graph before revert.
 * Revert unbinds `.mathquill` events, but cursor blink intervals and
 * `options.handlers` can still pin the host after the field leaves the page.
 */
function releaseMathQuillController(controller) {
  if (!controller) return;
  const cursor = controller.cursor;
  if (cursor && cursor.intervalId) {
    clearInterval(cursor.intervalId);
    cursor.intervalId = null;
  }
  if (cursor && cursor.blink && cursor.blink.intervalId) {
    clearInterval(cursor.blink.intervalId);
    cursor.blink.intervalId = null;
  }
  if (controller.options) controller.options.handlers = null;
}

/**
 * Drop MathQuill registry entries for `ids`.
 * MathQuill 0.10 revert unbinds the host and never calls Node.dispose, so
 * `byId` would otherwise keep detached field DOM alive across open/close.
 */
function disposeMathQuillIds(ids) {
  const registry = mathQuillNodeClass && mathQuillNodeClass.byId;
  if (!registry || !ids || !ids.length) return;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const node = registry[id];
    if (!node) continue;
    if (typeof node.dispose === 'function') {
      try { node.dispose(); } catch (e) { delete registry[id]; }
    } else {
      delete registry[id];
    }
  }
}

/**
 * Mount the shared formula field on `host`. Uses MathQuill when it is loaded,
 * otherwise a plain text input. Returns `{ latex, focus, revert, fallback }`.
 *
 * opts.value          initial LaTeX or fallback text
 * opts.disabled       lock the field after submit
 * opts.ariaLabel      accessible name
 * opts.fallbackClass  class on the plain input (calculator and tutor use calc-fn)
 * opts.onEdit(value)  called with LaTeX, or with the typed text in fallback
 * opts.onFallbackKeydown  optional key handler for the plain input
 */
function mountFormulaField(host, opts) {
  opts = opts || {};
  if (!host) return null;
  if (host._formulaField && typeof host._formulaField.revert === 'function') {
    try { host._formulaField.revert(); } catch (e) { /* field already removed */ }
  }
  host.replaceChildren();
  host._formulaField = null;
  const MQ = formulaMathQuill();
  const label = opts.ariaLabel || host.getAttribute('aria-label') || 'Expression';
  host.setAttribute('aria-label', label);

  if (!MQ) {
    let input = document.createElement('input');
    input.type = 'text';
    input.className = opts.fallbackClass || 'formula-fallback';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = opts.value || '';
    input.disabled = !!opts.disabled;
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => {
      markFormulaInvalid(host, false);
      if (typeof opts.onEdit === 'function') opts.onEdit(input.value);
    });
    if (typeof opts.onFallbackKeydown === 'function') {
      input.addEventListener('keydown', opts.onFallbackKeydown);
    }
    host.append(input);
    lockFormulaHost(host, !!opts.disabled);
    const field = {
      fallback: true,
      latex: function (v) {
        if (!input) return '';
        if (arguments.length) {
          input.value = v == null ? '' : String(v);
          if (typeof opts.onEdit === 'function') opts.onEdit(input.value);
          return this;
        }
        return input.value;
      },
      focus: function () { if (input) input.focus(); return this; },
      revert: function () {
        if (input) input.remove();
        if (host) {
          host._formulaField = null;
          host.replaceChildren();
        }
        opts.onEdit = null;
        opts.onFallbackKeydown = null;
        input = null;
        host = null;
      }
    };
    host._formulaField = field;
    return field;
  }

  let mute = true;
  let mqField = MQ.MathField(host, {
    spaceBehavesLikeTab: true,
    autoCommands: opts.autoCommands != null ? opts.autoCommands : FORMULA_AUTO_COMMANDS,
    handlers: {
      edit: function (mf) {
        if (mute || !mf || typeof mf.latex !== 'function') return;
        if (opts.disabled) return;
        markFormulaInvalid(host, false);
        if (typeof opts.onEdit === 'function') opts.onEdit(mf.latex());
      }
    }
  });
  const saved = opts.value || '';
  if (saved) {
    try { mqField.latex(saved); } catch (e) { mqField.latex(''); }
  }
  mute = false;
  lockFormulaHost(host, !!opts.disabled);
  rememberMathQuillRegistry(mqField.__controller);
  const field = {
    fallback: false,
    _isMathQuill: true,
    latex: function (v) {
      if (!mqField) return '';
      if (arguments.length) {
        try { mqField.latex(v == null ? '' : String(v)); } catch (e) { mqField.latex(''); }
        if (!opts.disabled && typeof opts.onEdit === 'function') opts.onEdit(mqField.latex());
        return this;
      }
      return mqField.latex();
    },
    focus: function () { if (mqField) mqField.focus(); return this; },
    revert: function () {
      const controller = mqField && mqField.__controller;
      const registryIds = mathQuillIdsForController(controller);
      if (mqField) {
        try { mqField.revert(); } catch (e) { /* already reverted */ }
      }
      releaseMathQuillController(controller);
      disposeMathQuillIds(registryIds);
      if (host) {
        host._formulaField = null;
        // MathQuill can leave helper nodes and listeners on the host after revert.
        host.replaceChildren();
      }
      // Drop DOM and controller refs so a leftover field object cannot pin the host tree.
      opts.onEdit = null;
      opts.onFallbackKeydown = null;
      field.__controller = null;
      field._katexReflow = false;
      mqField = null;
      host = null;
    },
    _katexReflow: false
  };
  // Calculator reflow reads MathQuill internals off the returned object.
  field.__controller = mqField.__controller;
  host._formulaField = field;
  return field;
}

/**
 * Read the live quiz/exam formula field into `it.text` as a SkillExpr string.
 * Fallback typing is stored unchanged so banks keep grading as they do today.
 */
function syncFormulaAnswer(it) {
  const host = typeof app.$ === 'function' ? app.$('exprIn') : document.getElementById('exprIn');
  const field = host && host._formulaField;
  if (!it || !field || typeof field.latex !== 'function') return { invalid: false, text: it && it.text };
  const raw = field.latex();
  if (field.fallback) {
    it.formulaLatex = '';
    it.text = raw;
    return { invalid: false, text: raw };
  }
  it.formulaLatex = raw;
  const converted = formulaExprFromLatex(raw);
  if (converted.invalid) {
    it.text = raw;
    return converted;
  }
  it.text = converted.text;
  return converted;
}

app.formulaMathQuill = formulaMathQuill;
app.latexToSkill = latexToSkill;
app.formulaExprFromLatex = formulaExprFromLatex;
/**
 * Revert every formula field under `root`, including `root` itself.
 * Used when a quiz, exam, or calculator surface is torn down.
 */
function releaseFormulaTree(root) {
  if (!root) return;
  if (root._formulaField && typeof root._formulaField.revert === 'function') {
    try { root._formulaField.revert(); } catch (e) { /* field already gone */ }
  }
  const nodes = root.querySelectorAll ? root.querySelectorAll('*') : [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node._formulaField && typeof node._formulaField.revert === 'function') {
      try { node._formulaField.revert(); } catch (e) { /* field already gone */ }
    }
  }
}

app.mountFormulaField = mountFormulaField;
app.releaseFormulaTree = releaseFormulaTree;
app.syncFormulaAnswer = syncFormulaAnswer;
app.markFormulaInvalid = markFormulaInvalid;
app.FORMULA_QUIZ_AUTO_COMMANDS = FORMULA_QUIZ_AUTO_COMMANDS;
});
