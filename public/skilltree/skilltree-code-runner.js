/* Skill Tree — In-quiz language runner registry, Python worker adapter, and
   the lazy code-box UI. Pyodide and the worker start only when a type:code
   question actually runs. */
(function (root, factory) {
  if (!Object.prototype.hasOwnProperty.call(root, 'SkillgroveApp')) {
    Object.defineProperty(root, 'SkillgroveApp', {
      value: Object.create(null),
      writable: true,
      configurable: true
    });
  }
  factory(root.SkillgroveApp, root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (app, root) {
  'use strict';

  var DEFAULT_TIMEOUT_MS = 5000;
  var MIN_TIMEOUT_MS = 100;
  var MAX_TIMEOUT_MS = 30000;
  var LOAD_TIMEOUT_MS = 60000;
  var pythonChain = Promise.resolve();
  var runners = Object.create(null);
  var pythonWorker = null;
  var pythonSeq = 0;
  var runGeneration = 0;
  var workerSpawnCount = 0;
  var pyodideFetchCount = 0;

  /**
   * Directory that holds this script, used to resolve the Python worker URL.
   */
  function runnerBaseUrl() {
    if (typeof document === 'undefined') return '';
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src;
      if (src && src.indexOf('skilltree-code-runner.js') >= 0) {
        return src.replace(/skilltree-code-runner\.js.*$/, '');
      }
    }
    return '';
  }

  /**
   * Clamp a question timeout to the allowed range, defaulting to 5000 ms.
   */
  function clampTimeout(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) return DEFAULT_TIMEOUT_MS;
    n = Math.round(n);
    if (n < MIN_TIMEOUT_MS) return MIN_TIMEOUT_MS;
    if (n > MAX_TIMEOUT_MS) return MAX_TIMEOUT_MS;
    return n;
  }

  /**
   * Register a language adapter. `adapter.run(request)` returns a Promise of
   * `{ok, stdout, stderr, error, retryable, tests}`. A later call with the
   * same language replaces the adapter so tests can install a mock.
   */
  function registerRunner(language, adapter) {
    var key = String(language || '').trim().toLowerCase();
    if (!key) throw new Error('registerRunner needs a language name');
    if (!adapter || typeof adapter.run !== 'function') {
      throw new Error('registerRunner needs an adapter with run()');
    }
    runners[key] = adapter;
    return adapter;
  }

  /** Return the adapter for `language`, or null when none is registered. */
  function getRunner(language) {
    var key = String(language || '').trim().toLowerCase();
    return runners[key] || null;
  }

  /** Languages that currently have an adapter, in insertion order. */
  function listRunners() {
    return Object.keys(runners);
  }

  /**
   * Stop the Python worker and drop in-flight replies. Safe to call twice.
   * The next code question that runs will spawn a fresh worker.
   */
  function dispose() {
    runGeneration += 1;
    pythonSeq += 1;
    stopWorker();
  }

  /**
   * Terminate the Python worker without dropping the UI generation. A
   * timeout uses this so a queued later run can still finish and unlock
   * the editor.
   */
  function stopWorker() {
    pythonSeq += 1;
    if (pythonWorker) {
      try { pythonWorker.terminate(); } catch (e) { /* already gone */ }
      pythonWorker = null;
    }
  }

  /**
   * Spawn the Python worker on first use. Startup and non-code questions
   * never call this, so no worker and no Pyodide bytes are fetched.
   */
  function ensurePythonWorker() {
    if (pythonWorker) return pythonWorker;
    if (typeof Worker === 'undefined') {
      throw new Error('This browser cannot run the Python worker.');
    }
    var url = runnerBaseUrl() + 'code-worker-python.js';
    pythonWorker = new Worker(url);
    workerSpawnCount += 1;
    pyodideFetchCount += 1;
    pythonWorker.addEventListener('error', function () {
      pythonWorker = null;
    });
    return pythonWorker;
  }

  /**
   * Run one job on the Python worker with a hard timeout. A timeout or a
   * worker crash terminates the worker so the next run starts clean.
   */
  function runOnPythonWorker(payload, timeoutMs) {
    var job = pythonChain.then(function () {
      return runOnPythonWorkerNow(payload, timeoutMs);
    });
    pythonChain = job.catch(function () { /* keep later jobs running */ });
    return job;
  }

  /**
   * Post one job after the previous job has settled. The run timeout starts
   * only after Pyodide reports ready, so a cold CDN load is not counted as
   * a learner timeout.
   */
  function runOnPythonWorkerNow(payload, timeoutMs) {
    var worker;
    try {
      worker = ensurePythonWorker();
    } catch (err) {
      return Promise.resolve({
        ok: false,
        retryable: true,
        stdout: '',
        stderr: '',
        error: err && err.message ? String(err.message) : 'Python worker failed to start.',
        tests: []
      });
    }
    var id = ++pythonSeq;
    var generation = runGeneration;
    var waitForReady = payload && payload.op === 'run';
    return new Promise(function (resolve) {
      var settled = false;
      var timer = null;
      function failTimeout(message, timedOut) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        stopWorker();
        resolve({
          ok: false,
          retryable: true,
          timedOut: !!timedOut,
          stdout: '',
          stderr: '',
          error: message,
          tests: []
        });
      }
      function startRunTimer() {
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          failTimeout('The code ran too long and was stopped. You can try again.', true);
        }, timeoutMs);
      }
      if (waitForReady) {
        timer = setTimeout(function () {
          failTimeout('Python could not be loaded. Check your connection and try again.', false);
        }, LOAD_TIMEOUT_MS);
      } else {
        startRunTimer();
      }
      function onMessage(event) {
        var data = event.data || {};
        if (data.id !== id) return;
        if (generation !== runGeneration) return;
        if (settled) return;
        if (data.phase === 'loading') return;
        if (data.phase === 'ready') {
          startRunTimer();
          return;
        }
        settled = true;
        if (timer) clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        resolve({
          ok: !!data.ok,
          retryable: !!data.retryable,
          timedOut: !!data.timedOut,
          stdout: data.stdout == null ? '' : String(data.stdout),
          stderr: data.stderr == null ? '' : String(data.stderr),
          error: data.error == null ? null : String(data.error),
          tests: Array.isArray(data.tests) ? data.tests : []
        });
      }
      function onError() {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        stopWorker();
        resolve({
          ok: false,
          retryable: true,
          stdout: '',
          stderr: '',
          error: 'Python could not be loaded. Check your connection and try again.',
          tests: []
        });
      }
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      try {
        worker.postMessage(Object.assign({}, payload, { id: id }));
      } catch (err) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        stopWorker();
        resolve({
          ok: false,
          retryable: true,
          stdout: '',
          stderr: '',
          error: 'Python could not be loaded. Check your connection and try again.',
          tests: []
        });
      }
    });
  }

  /**
   * Python adapter. The first `run` starts the worker; Pyodide loads inside
   * that worker on the first real execution.
   */
  var pythonAdapter = {
    language: 'python',
    label: 'Python',
    /**
     * Execute `code` against `tests`. `timeoutMs` defaults to 5000.
     */
    run: function (request) {
      request = request || {};
      var timeoutMs = clampTimeout(request.timeoutMs);
      return runOnPythonWorker({
        op: 'run',
        code: request.code == null ? '' : String(request.code),
        tests: request.tests || []
      }, timeoutMs).catch(function (err) {
        return {
          ok: false,
          retryable: true,
          stdout: '',
          stderr: '',
          error: err && err.message ? String(err.message) : 'Python failed to run.',
          tests: []
        };
      });
    },
    dispose: dispose
  };

  registerRunner('python', pythonAdapter);

  /**
   * Run a code question through the registered adapter. Unknown languages
   * and thrown adapter errors become a failed result, never a rejection.
   */
  function runQuestion(question, code) {
    var language = question && question.language ? question.language : 'python';
    var runner = getRunner(language);
    if (!runner) {
      return Promise.resolve({
        ok: false,
        retryable: false,
        stdout: '',
        stderr: '',
        error: 'No runner is registered for ' + language + '.',
        tests: []
      });
    }
    var timeoutMs = clampTimeout(question && question.timeout_ms);
    return Promise.resolve().then(function () {
      return runner.run({
        code: code == null ? '' : String(code),
        tests: (question && question.tests) || [],
        timeoutMs: timeoutMs,
        language: language
      });
    }).then(function (result) {
      result = result || {};
      return {
        ok: !!result.ok,
        retryable: !!result.retryable,
        timedOut: !!result.timedOut,
        stdout: result.stdout == null ? '' : String(result.stdout),
        stderr: result.stderr == null ? '' : String(result.stderr),
        error: result.error == null ? null : String(result.error),
        tests: Array.isArray(result.tests) ? result.tests : []
      };
    }).catch(function (err) {
      return {
        ok: false,
        retryable: true,
        stdout: '',
        stderr: '',
        error: err && err.message ? String(err.message) : 'The code runner failed.',
        tests: []
      };
    });
  }

  /**
   * Grade every code item in `items` by running its tests. Other types are
   * left alone. Used by exam submit, which otherwise grades synchronously.
   */
  function gradeCodeItems(items) {
    var list = Array.isArray(items) ? items : [];
    var chain = Promise.resolve();
    list.forEach(function (item) {
      if (!item || !item.q || item.q.type !== 'code') return;
      chain = chain.then(function () {
        var source = item.text || '';
        return runQuestion(item.q, source).then(function (result) {
          item.codeRun = result;
          item.codeRunSource = source;
        });
      });
    });
    return chain;
  }

  /**
   * Insert spaces or remove one indent level in a textarea, keeping the
   * selection on the edited block.
   */
  function indentTextarea(textarea, outdent) {
    var value = textarea.value;
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var indent = '    ';
    if (start === end && !outdent) {
      textarea.value = value.slice(0, start) + indent + value.slice(end);
      textarea.selectionStart = textarea.selectionEnd = start + indent.length;
      return textarea.value;
    }
    var lineStart = value.lastIndexOf('\n', start - 1) + 1;
    var lineEnd = value.indexOf('\n', end);
    if (lineEnd < 0) lineEnd = value.length;
    var block = value.slice(lineStart, lineEnd);
    var lines = block.split('\n');
    var next = lines.map(function (line) {
      if (outdent) {
        if (line.indexOf(indent) === 0) return line.slice(indent.length);
        if (line.charAt(0) === '\t') return line.slice(1);
        if (line.charAt(0) === ' ') return line.replace(/^ {1,4}/, '');
        return line;
      }
      return indent + line;
    }).join('\n');
    textarea.value = value.slice(0, lineStart) + next + value.slice(lineEnd);
    textarea.selectionStart = lineStart;
    textarea.selectionEnd = lineStart + next.length;
    return textarea.value;
  }

  function el(tag, attrs, children) {
    if (app.el) return app.el(tag, attrs, children);
    var node = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (key) {
      if (key === 'text') node.textContent = attrs[key];
      else if (key.slice(0, 2) === 'on' && typeof attrs[key] === 'function') node.addEventListener(key.slice(2).toLowerCase(), attrs[key]);
      else if (attrs[key] != null && attrs[key] !== false) node.setAttribute(key, attrs[key] === true ? '' : String(attrs[key]));
    });
    (Array.isArray(children) ? children : [children]).forEach(function (child) {
      if (child == null) return;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    });
    return node;
  }

  /**
   * Paint stdout, stderr, a runner error, and per-test pass/fail into `host`.
   */
  function paintRunResult(host, result) {
    host.replaceChildren();
    if (!result) return;
    if (result.error && result.retryable) {
      host.append(el('div', { class: 'code-error', id: 'codeRunError', role: 'alert', text: result.error }));
      host.append(el('button', { type: 'button', class: 'btn small', id: 'codeRetryBtn', text: 'Retry' }));
      return;
    }
    if (result.stdout) {
      host.append(el('div', { class: 'code-pane-label', text: 'Output' }));
      host.append(el('pre', { class: 'code-stdout', id: 'codeStdout', text: result.stdout }));
    }
    if (result.stderr) {
      host.append(el('div', { class: 'code-pane-label', text: 'Errors' }));
      host.append(el('pre', { class: 'code-stderr', id: 'codeStderr', text: result.stderr }));
    }
    if (result.error && !result.tests.length) {
      host.append(el('div', { class: 'code-error', id: 'codeRunError', role: 'alert', text: result.error }));
    }
    if (result.tests && result.tests.length) {
      var list = el('ul', { class: 'code-tests', id: 'codeTests' });
      result.tests.forEach(function (row, i) {
        var item = el('li', {
          class: 'code-test ' + (row.passed ? 'pass' : 'fail'),
          'data-i': String(i),
          text: (row.passed ? 'Passed: ' : 'Failed: ') + (row.name || ('Test ' + (i + 1))) + (row.message && !row.passed ? ' — ' + row.message : '')
        });
        list.append(item);
      });
      host.append(list);
    }
  }

  /** Build the code-box DOM for one question and return the live controls. */
  function buildCodeBox(item, hooks, reveal, starter) {
    var q = item.q;
    var box = el('div', { class: 'codebox', id: 'codeBox' });
    var head = el('div', { class: 'codebox-head' });
    head.append(el('span', { class: 'code-lang', id: 'codeLang', text: (getRunner(q.language) && getRunner(q.language).label) || q.language || 'Python' }));
    box.append(head);
    var editor = el('textarea', {
      id: 'codeEditor',
      class: 'code-editor',
      spellcheck: 'false',
      autocomplete: 'off',
      'aria-label': 'Code editor',
      disabled: reveal
    });
    editor.value = item.text;
    box.append(editor);
    var actions = el('div', { class: 'code-actions' });
    var runBtn = el('button', { type: 'button', class: 'btn', id: 'codeRunBtn', disabled: reveal }, 'Run');
    var resetBtn = el('button', { type: 'button', class: 'btn', id: 'codeResetBtn', disabled: reveal }, 'Reset');
    actions.append(runBtn, resetBtn);
    if (hooks.showCheck || reveal) {
      actions.append(el('button', {
        type: 'button',
        class: 'btn primary',
        id: 'checkBtn',
        disabled: reveal
      }, 'Check'));
    }
    box.append(actions);
    var status = el('div', { class: 'code-status', id: 'codeStatus', role: 'status' });
    box.append(status);
    var output = el('div', { class: 'code-output', id: 'codeOutput' });
    box.append(output);
    if (item.codeRun) paintRunResult(output, item.codeRun);
    if (reveal && q.solution_code) {
      box.append(el('div', { class: 'code-pane-label', text: 'Reference solution' }));
      box.append(el('pre', { class: 'code-solution', id: 'codeSolution', text: q.solution_code }));
    }
    return { box: box, editor: editor, runBtn: runBtn, resetBtn: resetBtn, status: status, output: output, starter: starter };
  }

  /** Bind typing, run, reset, and check on a mounted code box. */
  function bindCodeBox(parts, item, hooks, reveal) {
    var editor = parts.editor;
    var box = parts.box;
    var output = parts.output;
    var status = parts.status;
    var runBtn = parts.runBtn;
    var resetBtn = parts.resetBtn;
    var q = item.q;

    function syncText() {
      item.text = editor.value;
      if (typeof hooks.onText === 'function') hooks.onText(item.text);
    }

    var localSeq = 0;
    function setBusy(busy) {
      // Run stays enabled so a second click can supersede an in-flight job.
      runBtn.disabled = reveal;
      resetBtn.disabled = reveal || busy;
      editor.disabled = reveal || busy;
      var check = box.querySelector('#checkBtn');
      if (check) check.disabled = reveal || busy;
      status.textContent = busy ? 'Running…' : '';
    }

    function paintRetry(result) {
      item.codeRun = result;
      setBusy(false);
      paintRunResult(output, result);
      var retry = output.querySelector('#codeRetryBtn');
      if (retry) retry.addEventListener('click', function () { runCurrent(false); });
    }

    function runCurrent(thenCheck) {
      if (reveal) return Promise.resolve(item.codeRun || null);
      syncText();
      var seq = ++localSeq;
      var generation = runGeneration;
      var ranSource = item.text;
      setBusy(true);
      output.replaceChildren();
      return runQuestion(q, ranSource).then(function (result) {
        if (seq !== localSeq || generation !== runGeneration) return result;
        item.codeRunSource = ranSource;
        paintRetry(result);
        if (thenCheck && typeof hooks.onCodeCheck === 'function') {
          if ((item.text || '') !== ranSource) {
            app.toast && app.toast('The code changed while it was running. Check again.');
            return result;
          }
          hooks.onCodeCheck(result);
        }
        return result;
      }).catch(function (err) {
        if (seq !== localSeq || generation !== runGeneration) return null;
        var result = {
          ok: false,
          retryable: true,
          stdout: '',
          stderr: '',
          error: err && err.message ? String(err.message) : 'The code runner failed.',
          tests: []
        };
        item.codeRunSource = ranSource;
        paintRetry(result);
        return result;
      });
    }

    editor.addEventListener('input', syncText);
    editor.addEventListener('keydown', function (event) {
      if (event.key === 'Tab') {
        event.preventDefault();
        editor.value = indentTextarea(editor, event.shiftKey);
        syncText();
        return;
      }
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        runCurrent(false);
      }
    });
    runBtn.addEventListener('click', function () { runCurrent(false); });
    resetBtn.addEventListener('click', function () {
      editor.value = parts.starter;
      item.codeRun = null;
      item.codeRunSource = '';
      syncText();
      output.replaceChildren();
      status.textContent = '';
    });
    var checkBtn = box.querySelector('#checkBtn');
    if (checkBtn && !reveal) {
      checkBtn.addEventListener('click', function () { runCurrent(true); });
    }
    if (hooks.focusInput && !reveal) {
      setTimeout(function () { editor.focus(); }, 0);
    }
  }

  /**
   * Build the code box for one question. Called only for type:code, so
   * other questions never create this DOM.
   */
  function mountCodeQuestion(card, item, hooks) {
    hooks = hooks || {};
    var q = item.q;
    var reveal = !!hooks.reveal;
    var starter = q.starter_code == null ? '' : String(q.starter_code);
    if (item.text == null) item.text = starter;
    var parts = buildCodeBox(item, hooks, reveal, starter);
    card.append(parts.box);
    bindCodeBox(parts, item, hooks, reveal);
    return parts.box;
  }

  var api = {
    registerRunner: registerRunner,
    getRunner: getRunner,
    listRunners: listRunners,
    dispose: dispose,
    runQuestion: runQuestion,
    gradeCodeItems: gradeCodeItems,
    mountCodeQuestion: mountCodeQuestion,
    clampTimeout: clampTimeout,
    indentTextarea: indentTextarea,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS,
    stats: function () {
      return {
        workers: workerSpawnCount,
        liveWorker: !!pythonWorker,
        pyodideRuns: pyodideFetchCount,
        generation: runGeneration
      };
    },
    /** Test helper: post a raw worker job, including the timeout-test loop. */
    runWorkerOp: function (payload, timeoutMs) {
      return runOnPythonWorker(payload || { op: 'ping' }, clampTimeout(timeoutMs));
    }
  };

  root.SkillgroveCodeRunner = api;
  app.registerRunner = registerRunner;
  app.getRunner = getRunner;
  app.listRunners = listRunners;
  app.disposeCodeRunner = dispose;
  app.runCodeQuestion = runQuestion;
  app.gradeCodeItems = gradeCodeItems;
  app.mountCodeQuestion = mountCodeQuestion;
  if (typeof module === 'object' && module.exports) module.exports = api;
});
