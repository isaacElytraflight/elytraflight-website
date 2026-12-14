/**
 * SkillgroveExam — shared timed-exam runner.
 *
 * A producer hands create() a prepared question list and a config. This
 * module owns exam state, the countdown, navigation, flagging, grading, and
 * the localStorage save. It does not render and it never writes mastery,
 * progress, streaks, or any synced skill state.
 *
 * Producers:
 *   - Course sampling (sampleEvenly + the course pools in skilltree.js).
 *   - Authored practice exams (#263). Build the same item list from the
 *     authored problems and pass it to create(); do not reimplement the
 *     timer, navigation, flagging, submit, or save.
 *
 * Item (one prepared question):
 *   {
 *     key, skillId, skillName,
 *     q,                  // original question for the existing renderer and grader
 *     perm, opts, ci,     // prepareQ() shuffle; null when the type has none
 *     reasonPerm,         // prepareQ() reason shuffle; null when unused
 *     chosen, picks, text, reason, flagged, touched
 *   }
 * The host prepares q with the existing prepareQ() once, at launch. The save
 * stores that snapshot so a reload shows the same option order. Grade with
 * the existing grader passed as config.grade(item) -> boolean. The runner
 * calls it only at submit.
 *
 * Config:
 *   {
 *     title: string,
 *     source: object,          // opaque; course sampling uses { kind:'course', boxId }
 *     timeLimitMs: number,     // wall-clock budget from start()
 *     storageKey?: string,     // default 'skilltree.exam.v1'
 *     now?: () => number,      // default Date.now
 *     grade: (item) => boolean,
 *     onTick?: (remainingMs) => void,
 *     onExpire?: (result) => void   // fired only for a timeout submit
 *   }
 *
 * create(items, config) -> session
 *   Disposes any previous session's timer first. A second create does not
 *   leave the previous interval running.
 * session.start()            begins the clock and writes the save
 * session.arm()              resumes the interval without moving endsAt
 * session.answer(index, patch)
 * session.flag(index)        toggles the flag
 * session.go(index) / next() / prev()
 * session.remainingMs()
 * session.tick()             auto-submits when now() >= endsAt
 * session.submit(reason)     reason is 'submit' or 'timeout'; clears the save
 * session.dispose()          stops the timer; does not grade
 *
 * restore(config) -> { ok, discarded, reason, session, resumed, expired }
 *   A missing save is { ok:false, discarded:false, reason:'empty' }.
 *   Corrupt JSON, a wrong version, a clock that starts in the future, or a
 *   save that cannot be rendered is removed and returned as discarded.
 *   An endsAt already in the past is resumed as expired so the host can
 *   submit; it is not discarded. submit() deletes the in-progress save,
 *   and only if that save is still this session's id.
 *
 * saveResults(session) writes a finished exam to 'skilltree.exam.results.v1'.
 * readResults() returns that payload, or { discarded:true } when it is
 * corrupt (the bad value is removed). clearResults() removes it. The host
 * uses this when a closed exam expires, and clears it after the learner
 * views the results. It is not the in-progress save.
 *
 * sampleEvenly(pools, count, rng) -> [{ skillId, skillName, question, key }]
 *   pools: [{ skillId, skillName, questions: [...] }]. Empty pools are
 *   dropped, so a coming-soon skill with no questions adds nothing.
 *   When every pool has enough questions, per-skill counts differ by at
 *   most 1. When count is smaller than the number of pools, pools are
 *   chosen with an even stride (not only the first skills). rng defaults
 *   to Math.random and should return a number in [0, 1).
 *
 * itemAnswered(item) -> boolean
 *   Order questions count only after the learner moves a step. The current
 *   arrangement is still what submit grades.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'skilltree.exam.v1';
  var RESULTS_KEY = 'skilltree.exam.results.v1';
  var active = null;
  var liveTimers = 0;

  function clockOf(config) {
    return config && typeof config.now === 'function' ? config.now : function () { return Date.now(); };
  }

  function storageKey(config) {
    var key = config && config.storageKey;
    return typeof key === 'string' && key ? key : STORAGE_KEY;
  }

  function copyItem(item) {
    item = item || {};
    return {
      key: item.key == null ? '' : String(item.key),
      skillId: item.skillId == null ? '' : String(item.skillId),
      skillName: item.skillName == null ? String(item.skillId || '') : String(item.skillName),
      q: item.q,
      perm: Array.isArray(item.perm) ? item.perm.slice() : null,
      opts: Array.isArray(item.opts) ? item.opts.slice() : null,
      ci: item.ci == null ? null : item.ci,
      reasonPerm: Array.isArray(item.reasonPerm) ? item.reasonPerm.slice() : null,
      chosen: item.chosen == null ? null : item.chosen,
      picks: Array.isArray(item.picks) ? item.picks.slice() : [],
      text: item.text == null ? '' : String(item.text),
      reason: item.reason == null ? null : item.reason,
      flagged: !!item.flagged,
      touched: !!item.touched
    };
  }

  function itemAnswered(item) {
    if (!item || !item.q) return false;
    var type = item.q.type;
    if (type === 'mc') return item.chosen != null;
    if (type === 'error') {
      if (item.q.reasons && item.q.reasons.length) return item.chosen != null && item.reason != null;
      return item.chosen != null;
    }
    if (type === 'multi') return !!(item.picks && item.picks.length);
    if (type === 'numeric' || type === 'symbolic') return String(item.text || '').trim() !== '';
    if (type === 'order') return !!item.touched;
    return false;
  }

  function itemRenderable(item) {
    if (!item || typeof item.skillId !== 'string' || !item.q || typeof item.q.type !== 'string') return false;
    var type = item.q.type;
    if (type === 'mc' || type === 'multi') {
      return Array.isArray(item.q.options) && Array.isArray(item.perm) && Array.isArray(item.opts);
    }
    if (type === 'order') return Array.isArray(item.q.steps) && Array.isArray(item.perm);
    if (type === 'error') return Array.isArray(item.q.steps);
    if (type === 'numeric' || type === 'symbolic') return true;
    return false;
  }

  function validateSave(data, now) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'corrupt';
    if (data.v !== 1) return 'stale';
    if (typeof data.id !== 'string' || !data.id) return 'corrupt';
    if (typeof data.title !== 'string' || !data.title) return 'corrupt';
    if (!Number.isFinite(data.startedAt) || !Number.isFinite(data.endsAt)) return 'corrupt';
    if (data.endsAt < data.startedAt) return 'stale';
    if (data.startedAt > now + 5 * 60 * 1000) return 'stale';
    if (!Array.isArray(data.items) || !data.items.length || data.items.length > 500) return 'corrupt';
    if (!Number.isInteger(data.index) || data.index < 0 || data.index >= data.items.length) return 'corrupt';
    for (var i = 0; i < data.items.length; i++) {
      if (!itemRenderable(copyItem(data.items[i]))) return 'corrupt';
    }
    return '';
  }

  function missedSkills(items) {
    var map = new Map();
    items.forEach(function (item) {
      var row = map.get(item.skillId);
      if (!row) {
        row = { skillId: item.skillId, skillName: item.skillName, missed: 0, total: 0 };
        map.set(item.skillId, row);
      }
      row.total += 1;
      if (!item.correct) row.missed += 1;
    });
    var out = [];
    map.forEach(function (row) { if (row.missed > 0) out.push(row); });
    return out;
  }

  function readRaw(key) {
    try { return { raw: localStorage.getItem(key) }; }
    catch (e) { return { error: true }; }
  }

  function removeKey(key) {
    try { localStorage.removeItem(key); } catch (e) { }
  }

  function makeSession(items, config) {
    var session = {
      id: 'exam-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      title: config && typeof config.title === 'string' && config.title ? config.title : 'Exam',
      source: config && config.source && typeof config.source === 'object' ? config.source : null,
      storageKey: storageKey(config),
      clock: clockOf(config),
      grade: config && typeof config.grade === 'function' ? config.grade : function () { return false; },
      onTick: config && typeof config.onTick === 'function' ? config.onTick : null,
      onExpire: config && typeof config.onExpire === 'function' ? config.onExpire : null,
      items: items.map(copyItem),
      index: 0,
      startedAt: 0,
      endsAt: 0,
      status: 'ready',
      result: null,
      _handle: null
    };
    var limit = Number(config && config.timeLimitMs);
    session.timeLimitMs = Number.isFinite(limit) && limit > 0 ? limit : session.items.length * 90 * 1000;

    session.remainingMs = function () {
      if (!session.endsAt) return session.timeLimitMs;
      return Math.max(0, session.endsAt - session.clock());
    };

    session.toJSON = function () {
      return {
        v: 1,
        id: session.id,
        title: session.title,
        source: session.source,
        startedAt: session.startedAt,
        endsAt: session.endsAt,
        index: session.index,
        items: session.items.map(copyItem)
      };
    };

    session.persist = function () {
      if (session.status === 'done') return;
      try { localStorage.setItem(session.storageKey, JSON.stringify(session.toJSON())); }
      catch (e) { }
    };

    session.clearSave = function () {
      var got = readRaw(session.storageKey);
      if (got.error || got.raw == null) return;
      try {
        var data = JSON.parse(got.raw);
        if (data && data.id && data.id !== session.id) return;
      } catch (e) { }
      removeKey(session.storageKey);
    };

    session.stopTimer = function () {
      if (!session._handle) return;
      clearInterval(session._handle);
      session._handle = null;
      liveTimers = Math.max(0, liveTimers - 1);
    };

    session.arm = function () {
      session.stopTimer();
      if (session.status !== 'running') return;
      session._handle = setInterval(function () { session.tick(); }, 250);
      liveTimers += 1;
    };

    session.dispose = function () {
      session.stopTimer();
      if (active === session) active = null;
    };

    session.answer = function (index, patch) {
      if (session.status !== 'running') return;
      var item = session.items[index];
      if (!item || !patch) return;
      if (Object.prototype.hasOwnProperty.call(patch, 'chosen')) item.chosen = patch.chosen;
      if (Object.prototype.hasOwnProperty.call(patch, 'picks') && Array.isArray(patch.picks)) item.picks = patch.picks.slice();
      if (Object.prototype.hasOwnProperty.call(patch, 'text')) item.text = patch.text == null ? '' : String(patch.text);
      if (Object.prototype.hasOwnProperty.call(patch, 'reason')) item.reason = patch.reason;
      if (Object.prototype.hasOwnProperty.call(patch, 'perm') && Array.isArray(patch.perm)) item.perm = patch.perm.slice();
      if (Object.prototype.hasOwnProperty.call(patch, 'touched')) item.touched = !!patch.touched;
      session.persist();
    };

    session.flag = function (index) {
      if (session.status !== 'running') return false;
      var item = session.items[index];
      if (!item) return false;
      item.flagged = !item.flagged;
      session.persist();
      return item.flagged;
    };

    session.go = function (index) {
      if (session.status !== 'running') return;
      if (!Number.isInteger(index) || index < 0 || index >= session.items.length) return;
      session.index = index;
      session.persist();
    };
    session.next = function () { session.go(session.index + 1); };
    session.prev = function () { session.go(session.index - 1); };

    session.submit = function (reason) {
      if (session.status === 'done') return session.result;
      session.status = 'grading';
      session.stopTimer();
      var now = session.clock();
      var elapsed = Math.max(0, now - session.startedAt);
      if (elapsed > session.timeLimitMs) elapsed = session.timeLimitMs;
      session.items.forEach(function (item) {
        var correct = false;
        try { correct = !!session.grade(item); } catch (e) { correct = false; }
        item.correct = correct;
      });
      var correctN = session.items.filter(function (item) { return item.correct; }).length;
      session.result = {
        correct: correctN,
        total: session.items.length,
        score: session.items.length ? correctN / session.items.length : 0,
        timeUsedMs: elapsed,
        timeLimitMs: session.timeLimitMs,
        reason: reason === 'timeout' ? 'timeout' : 'submit',
        items: session.items,
        missedSkills: missedSkills(session.items)
      };
      session.status = 'done';
      session.clearSave();
      if (active === session) active = null;
      if (session.result.reason === 'timeout' && session.onExpire) session.onExpire(session.result);
      return session.result;
    };

    session.tick = function () {
      if (session.status !== 'running') return session.status;
      if (session.remainingMs() > 0) {
        if (session.onTick) session.onTick(session.remainingMs());
        return 'running';
      }
      session.submit('timeout');
      return 'done';
    };

    session.start = function () {
      var now = session.clock();
      session.startedAt = now;
      session.endsAt = now + session.timeLimitMs;
      session.status = 'running';
      session.result = null;
      session.persist();
      session.arm();
      return session;
    };

    return session;
  }

  function create(items, config) {
    if (!Array.isArray(items) || !items.length) throw new Error('exam has no questions');
    if (active) active.dispose();
    var session = makeSession(items, config || {});
    active = session;
    return session;
  }

  function restore(config) {
    config = config || {};
    var key = storageKey(config);
    var got = readRaw(key);
    if (got.error) return { ok: false, discarded: true, reason: 'unreadable', session: null };
    if (got.raw == null || got.raw === '') return { ok: false, discarded: false, reason: 'empty', session: null };
    var data;
    try { data = JSON.parse(got.raw); }
    catch (e) {
      removeKey(key);
      return { ok: false, discarded: true, reason: 'corrupt', session: null };
    }
    var now = clockOf(config)();
    var problem = validateSave(data, now);
    if (problem) {
      removeKey(key);
      return { ok: false, discarded: true, reason: problem, session: null };
    }
    if (active) active.dispose();
    var session = makeSession(data.items, config);
    session.id = data.id;
    session.title = data.title;
    session.source = data.source || null;
    session.startedAt = data.startedAt;
    session.endsAt = data.endsAt;
    session.index = data.index;
    session.timeLimitMs = data.endsAt - data.startedAt;
    session.status = 'running';
    active = session;
    return {
      ok: true,
      discarded: false,
      resumed: true,
      expired: session.remainingMs() <= 0,
      reason: '',
      session: session
    };
  }

  function shuffleWith(list, rng) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      if (j < 0) j = 0;
      if (j > i) j = i;
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function sampleEvenly(pools, count, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    var usable = (pools || []).filter(function (pool) {
      return pool && Array.isArray(pool.questions) && pool.questions.length;
    });
    var n = usable.length;
    var want = Math.max(0, Math.round(Number(count) || 0));
    if (!n || !want) return [];
    var bags = usable.map(function (pool) { return shuffleWith(pool.questions, rng); });
    var available = bags.reduce(function (sum, bag) { return sum + bag.length; }, 0);
    var left = Math.min(want, available);
    var take = bags.map(function () { return 0; });
    if (left <= n) {
      var stride = [];
      for (var s = 0; s < left; s++) stride.push(Math.floor(s * n / left));
      stride.forEach(function (index) { if (take[index] < bags[index].length) take[index] += 1; });
    } else {
      var base = Math.floor(left / n);
      var rem = left % n;
      for (var i = 0; i < n; i++) take[i] = Math.min(base + (i < rem ? 1 : 0), bags[i].length);
    }
    var short = left - take.reduce(function (sum, k) { return sum + k; }, 0);
    var guard = 0;
    while (short > 0 && guard < n * left + n) {
      guard += 1;
      var moved = false;
      for (var k = 0; k < n && short > 0; k++) {
        if (take[k] < bags[k].length) {
          take[k] += 1;
          short -= 1;
          moved = true;
        }
      }
      if (!moved) break;
    }
    var groups = take.map(function (countK, index) {
      var pool = usable[index];
      var rows = [];
      for (var q = 0; q < countK; q++) {
        var question = bags[index][q];
        rows.push({
          skillId: pool.skillId,
          skillName: pool.skillName || pool.skillId,
          question: question,
          key: String(pool.skillId) + ':' + (question && question.id != null ? question.id : q) + ':' + q
        });
      }
      return rows;
    });
    var cursors = groups.map(function () { return 0; });
    var out = [];
    var pending = groups.reduce(function (sum, group) { return sum + group.length; }, 0);
    while (pending > 0) {
      var progressed = false;
      for (var g = 0; g < groups.length; g++) {
        if (cursors[g] < groups[g].length) {
          out.push(groups[g][cursors[g]]);
          cursors[g] += 1;
          pending -= 1;
          progressed = true;
        }
      }
      if (!progressed) break;
    }
    return out;
  }

  function saveResults(session) {
    if (!session || !session.result) return;
    var items = (session.result.items || []).map(function (item) {
      var copy = copyItem(item);
      copy.correct = !!item.correct;
      return copy;
    });
    var result = session.result;
    var payload = {
      v: 1,
      id: session.id,
      title: session.title,
      source: session.source || null,
      items: items,
      result: {
        correct: result.correct,
        total: result.total,
        score: result.score,
        timeUsedMs: result.timeUsedMs,
        timeLimitMs: result.timeLimitMs,
        reason: result.reason,
        missedSkills: result.missedSkills || []
      }
    };
    try { localStorage.setItem(RESULTS_KEY, JSON.stringify(payload)); } catch (e) { }
  }

  function readResults() {
    var got = readRaw(RESULTS_KEY);
    if (got.error || got.raw == null || got.raw === '') return null;
    var data;
    try { data = JSON.parse(got.raw); }
    catch (e) {
      removeKey(RESULTS_KEY);
      return { discarded: true };
    }
    if (!data || data.v !== 1 || !data.result || !Array.isArray(data.items) || !data.items.length) {
      removeKey(RESULTS_KEY);
      return { discarded: true };
    }
    data.result.items = data.items;
    return { discarded: false, data: data };
  }

  function clearResults() {
    removeKey(RESULTS_KEY);
  }

  root.SkillgroveExam = {
    STORAGE_KEY: STORAGE_KEY,
    RESULTS_KEY: RESULTS_KEY,
    create: create,
    restore: restore,
    sampleEvenly: sampleEvenly,
    itemAnswered: itemAnswered,
    timerCount: function () { return liveTimers; },
    validateSave: validateSave,
    saveResults: saveResults,
    readResults: readResults,
    clearResults: clearResults
  };
})(typeof window !== 'undefined' ? window : globalThis);
