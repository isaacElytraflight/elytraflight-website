/* Skill Tree — Python code-question worker. Loaded only after a type:code
   question asks the Python runner to execute. Pyodide is imported on the
   first run, never at page start. */
'use strict';

var pyodideReady = null;
var PYODIDE_INDEX = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

/**
 * Load Pyodide once inside this worker. A failed load clears the cache so a
 * later retry can try the CDN again.
 */
function loadPyodideOnce() {
  if (pyodideReady) return pyodideReady;
  pyodideReady = Promise.resolve().then(function () {
    importScripts(PYODIDE_INDEX + 'pyodide.js');
    return loadPyodide({ indexURL: PYODIDE_INDEX });
  }).catch(function (err) {
    pyodideReady = null;
    throw err;
  });
  return pyodideReady;
}

/**
 * Turn the question's tests field into a list of {name, code} rows.
 * Strings become assertion blocks; objects keep name and code.
 */
function normalizeTests(tests) {
  if (!Array.isArray(tests)) return [];
  return tests.map(function (row, i) {
    if (typeof row === 'string') return { name: 'Test ' + (i + 1), code: row };
    var name = row && typeof row.name === 'string' && row.name.trim() ? row.name.trim() : ('Test ' + (i + 1));
    var code = row && typeof row.code === 'string' ? row.code : '';
    return { name: name, code: code };
  });
}

/**
 * Run the learner's code, then each test, capturing stdout and stderr.
 * A load or syntax failure returns ok:false with a retryable flag when the
 * CDN could not be reached.
 */
async function runPython(payload) {
  var stdout = [];
  var stderr = [];
  var tests = normalizeTests(payload.tests);
  var results = tests.map(function (row) {
    return { name: row.name, passed: false, message: 'Did not run.' };
  });
  var pyodide;
  try {
    pyodide = await loadPyodideOnce();
  } catch (err) {
    return {
      ok: false,
      retryable: true,
      stdout: '',
      stderr: '',
      error: 'Python could not be loaded. Check your connection and try again.',
      tests: results
    };
  }
  pyodide.setStdout({ batched: function (text) { stdout.push(String(text)); } });
  pyodide.setStderr({ batched: function (text) { stderr.push(String(text)); } });
  try {
    await pyodide.runPythonAsync(String(payload.code || ''));
  } catch (err) {
    var message = err && err.message ? String(err.message) : 'The code raised an error.';
    return {
      ok: false,
      retryable: false,
      stdout: stdout.join('\n'),
      stderr: stderr.concat([message]).join('\n'),
      error: message,
      tests: results.map(function (row) {
        return { name: row.name, passed: false, message: 'The code did not finish, so this test did not run.' };
      })
    };
  }
  var allPassed = tests.length > 0;
  for (var i = 0; i < tests.length; i++) {
    try {
      await pyodide.runPythonAsync(tests[i].code);
      results[i] = { name: tests[i].name, passed: true, message: 'Passed.' };
    } catch (err) {
      allPassed = false;
      results[i] = {
        name: tests[i].name,
        passed: false,
        message: err && err.message ? String(err.message) : 'Failed.'
      };
    }
  }
  return {
    ok: allPassed,
    retryable: false,
    stdout: stdout.join('\n'),
    stderr: stderr.join('\n'),
    error: allPassed ? null : 'One or more tests failed.',
    tests: results
  };
}

var jobChain = Promise.resolve();

self.onmessage = function (event) {
  var data = event.data || {};
  if (data.op === 'loop') {
    while (true) { /* timeout tests ask the worker to spin until terminate */ }
  }
  if (data.op === 'ping') {
    self.postMessage({ id: data.id, ok: true, stdout: '', stderr: '', error: null, retryable: false, tests: [] });
    return;
  }
  if (data.op !== 'run') return;
  jobChain = jobChain.then(function () {
    self.postMessage({ id: data.id, phase: 'loading' });
    return loadPyodideOnce().then(function () {
      self.postMessage({ id: data.id, phase: 'ready' });
      return runPython(data);
    }).then(function (result) {
      result.id = data.id;
      self.postMessage(result);
    }).catch(function (err) {
      self.postMessage({
        id: data.id,
        ok: false,
        retryable: true,
        stdout: '',
        stderr: '',
        error: err && err.message ? String(err.message) : 'Python failed to run.',
        tests: []
      });
    });
  }).catch(function () { /* keep the queue alive after a failed job */ });
};
