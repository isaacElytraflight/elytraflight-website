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
 * session.start()            begins the clock and writes the record
 * session.arm()              resumes the interval without moving endsAt
 * session.answer(index, patch) / flag / go / next / prev
 *   Every mutation calls saveExam().
 * session.remainingMs()
 * session.tick()             when the clock is up, calls onExpire if set,
 *                            otherwise finish('timeout')
 * session.finish(reason)     reason is 'submit' or 'timeout'; writes the
 *                            finished record. Does not call onExpire.
 * session.dispose()          stops the timer; does not grade
 *
 * One localStorage key, skilltree.exam.v1:
 *   { version, sessionId, status:'running'|'finished', reason, config,
 *     questions, answers, flags, endsAt, result }
 * Grading uses the live session. Storage is a best-effort mirror: a failed
 * write does not change the score, and a finished session is not written
 * back as running. loadExam removes a corrupt value and does not write it
 * back. A running record past endsAt is finished as timeout and saved.
 * A leftover skilltree.exam.results.v1 is migrated into the one key when
 * the key is empty, and removed either way.
 * The lock key is storageKey + '.lock' ({ tabId, at }). A fresh lock from
 * another tab blocks start and resume. clearExam(config) removes that
 * storage key and its lock, and no other exam key.
 *
 * restore(config) is loadExam under the older return shape.
 *
 * sampleEvenly(pools, count, rng) -> [{ skillId, skillName, question, key }]
 *   pools: [{ skillId, skillName, questions: [...] }]. Empty pools are
 *   dropped, so a coming-soon skill with no questions adds nothing.
 *   When every pool has enough questions, per-skill counts differ by at
 *   most 1. When count is smaller than the number of pools, pools are
 *   chosen with an even stride (not only the first skills). rng defaults
 *   to Math.random and should return a number in [0, 1).
 * planEvenly(entries, count) -> { rows, total }
 *   entries: [{ skillId, skillName, questionCount }] or pools with questions.
 *   The per-skill take counts match sampleEvenly, using lengths only, so a
 *   caller can fetch the banks that receive a question. Row order matches
 *   the input. take is 0 when the stride skips that skill.
 *
 * itemAnswered(item) -> boolean
 *   Order questions count only after the learner moves a step. The current
 *   arrangement is still what submit grades.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'skilltree.exam.v1';
  var LEGACY_RESULTS_KEY = 'skilltree.exam.results.v1';
  var LOCK_MESSAGE = 'This exam is open in another tab. Close it there to continue here.';
  var LOCK_STALE_MS = 3000;
  var active = null;
  var liveTimers = 0;
  var heartbeats = {};
  var ownedLock = {};
  var tabId = 'tab-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  function lockKey(key) {
    return key + '.lock';
  }

  function readLock(key) {
    var storeKey = lockKey(key);
    try {
      var raw = localStorage.getItem(storeKey);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data.tabId !== 'string' || !Number.isFinite(data.at)) {
        removeKey(storeKey);
        return null;
      }
      return data;
    } catch (e) {
      removeKey(storeKey);
      return null;
    }
  }

  function writeLock(key) {
    var record = { tabId: tabId, at: Date.now() };
    try { localStorage.setItem(lockKey(key), JSON.stringify(record)); }
    catch (e) { return; }
    ownedLock[key] = record;
  }

  // A newer timestamp wins. Equal timestamps break the tie by tab id, and the greater id wins.
  function newerLock(candidate, holder) {
    if (!candidate) return false;
    if (!holder) return true;
    var a = Number(candidate.at);
    var b = Number(holder.at);
    if (a !== b) return a > b;
    return String(candidate.tabId) > String(holder.tabId);
  }

  function foreignTakeover(key) {
    var stored = readLock(key);
    if (!stored || stored.tabId === tabId) return false;
    if (Date.now() - stored.at >= LOCK_STALE_MS) return false;
    return newerLock(stored, ownedLock[key]);
  }

  function holdLock(key) {
    if (foreignTakeover(key)) return false;
    writeLock(key);
    if (!heartbeats[key]) {
      heartbeats[key] = setInterval(function () {
        if (!active || active.storageKey !== key || active.status !== 'running') {
          releaseLock(key);
          return;
        }
        if (foreignTakeover(key)) {
          releaseLock(key);
          return;
        }
        writeLock(key);
      }, 1000);
    }
    return true;
  }

  function releaseLock(key) {
    if (heartbeats[key]) {
      clearInterval(heartbeats[key]);
      delete heartbeats[key];
    }
    delete ownedLock[key];
    var lock = readLock(key);
    if (!lock || lock.tabId === tabId) removeKey(lockKey(key));
  }

  function clockOf(config) {
    return config && typeof config.now === 'function' ? config.now : function () { return Date.now(); };
  }

  function storageKey(config) {
    var key = config && config.storageKey;
    return typeof key === 'string' && key ? key : STORAGE_KEY;
  }

  function skillTags(list) {
    if (!Array.isArray(list) || !list.length) return null;
    var tags = [];
    list.forEach(function (skill) {
      if (!skill || skill.skillId == null || skill.skillId === '') return;
      var id = String(skill.skillId);
      tags.push({ skillId: id, skillName: skill.skillName == null ? id : String(skill.skillName) });
    });
    return tags.length ? tags : null;
  }

  function copyItem(item) {
    item = item || {};
    var copy = {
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
      touched: !!item.touched,
      correct: item.correct == null ? undefined : !!item.correct
    };
    var tags = skillTags(item.skills);
    if (tags) copy.skills = tags;
    return copy;
  }

  function sessionHasCode(session) {
    if (!session || !Array.isArray(session.items)) return false;
    return session.items.some(function (item) { return item && item.q && item.q.type === 'code'; });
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
    if (type === 'code') {
      var starter = item.q.starter_code == null ? '' : String(item.q.starter_code);
      return String(item.text == null ? starter : item.text) !== starter;
    }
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
    if (type === 'numeric' || type === 'symbolic' || type === 'code') return true;
    return false;
  }

  function joinItem(question, answer, flagged) {
    var item = copyItem(question);
    answer = answer && typeof answer === 'object' ? answer : {};
    if (Object.prototype.hasOwnProperty.call(answer, 'chosen')) item.chosen = answer.chosen;
    if (Array.isArray(answer.picks)) item.picks = answer.picks.slice();
    if (answer.text != null) item.text = String(answer.text);
    if (Object.prototype.hasOwnProperty.call(answer, 'reason')) item.reason = answer.reason;
    if (Array.isArray(answer.perm)) item.perm = answer.perm.slice();
    item.touched = !!answer.touched;
    item.flagged = !!flagged;
    return item;
  }

  function splitItem(item) {
    var copy = copyItem(item);
    var question = {
      key: copy.key,
      skillId: copy.skillId,
      skillName: copy.skillName,
      q: copy.q,
      perm: copy.perm,
      opts: copy.opts,
      ci: copy.ci,
      reasonPerm: copy.reasonPerm
    };
    if (copy.skills) question.skills = copy.skills;
    return {
      question: question,
      answer: {
        chosen: copy.chosen,
        picks: copy.picks,
        text: copy.text,
        reason: copy.reason,
        perm: copy.perm,
        touched: copy.touched
      },
      flagged: copy.flagged
    };
  }

  function validateSave(data, now) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'corrupt';
    if (data.version !== 1) return 'stale';
    if (typeof data.sessionId !== 'string' || !data.sessionId) return 'corrupt';
    if (data.status !== 'running' && data.status !== 'finished') return 'corrupt';
    if (data.reason != null && data.reason !== 'submit' && data.reason !== 'timeout') return 'corrupt';
    if (data.status === 'running' && data.reason != null) return 'corrupt';
    if (data.status === 'finished' && data.reason !== 'submit' && data.reason !== 'timeout') return 'corrupt';
    var config = data.config;
    if (!config || typeof config !== 'object' || Array.isArray(config)) return 'corrupt';
    if (typeof config.title !== 'string' || !config.title) return 'corrupt';
    if (!Number.isFinite(config.startedAt) || !Number.isFinite(config.timeLimitMs) || config.timeLimitMs <= 0) return 'corrupt';
    if (!Number.isFinite(data.endsAt) || data.endsAt < config.startedAt) return 'stale';
    if (config.startedAt > now + 5 * 60 * 1000) return 'stale';
    if (!Array.isArray(data.questions) || !data.questions.length || data.questions.length > 500) return 'corrupt';
    if (!Array.isArray(data.answers) || data.answers.length !== data.questions.length) return 'corrupt';
    if (!Array.isArray(data.flags) || data.flags.length !== data.questions.length) return 'corrupt';
    if (!Number.isInteger(config.index) || config.index < 0 || config.index >= data.questions.length) return 'corrupt';
    for (var i = 0; i < data.questions.length; i++) {
      if (!itemRenderable(joinItem(data.questions[i], data.answers[i], data.flags[i]))) return 'corrupt';
    }
    if (data.status === 'finished') {
      var result = data.result;
      if (!result || typeof result !== 'object' || Array.isArray(result)) return 'corrupt';
      if (!Number.isFinite(result.correct) || !Number.isFinite(result.total)) return 'corrupt';
      if (result.reason !== data.reason) return 'corrupt';
      if (!Array.isArray(result.corrects) || result.corrects.length !== data.questions.length) return 'corrupt';
      if (result.missedSkills != null && !Array.isArray(result.missedSkills)) return 'corrupt';
    }
    return '';
  }

  function recordFromSession(session) {
    var questions = [];
    var answers = [];
    var flags = [];
    session.items.forEach(function (item) {
      var parts = splitItem(item);
      questions.push(parts.question);
      answers.push(parts.answer);
      flags.push(parts.flagged);
    });
    var reason = session.status === 'finished' && session.result
      ? (session.result.reason === 'timeout' ? 'timeout' : 'submit')
      : null;
    var result = null;
    if (session.status === 'finished' && session.result) {
      result = {
        correct: session.result.correct,
        total: session.result.total,
        score: session.result.score,
        timeUsedMs: session.result.timeUsedMs,
        timeLimitMs: session.result.timeLimitMs,
        reason: reason,
        missedSkills: session.result.missedSkills || [],
        corrects: session.items.map(function (item) { return !!item.correct; })
      };
    }
    return {
      version: 1,
      sessionId: session.id,
      status: session.status === 'finished' ? 'finished' : 'running',
      reason: reason,
      config: {
        title: session.title,
        source: session.source,
        timeLimitMs: session.timeLimitMs,
        startedAt: session.startedAt,
        index: session.index
      },
      questions: questions,
      answers: answers,
      flags: flags,
      endsAt: session.endsAt,
      result: result,
      resultsSeen: session.resultsSeen === true
    };
  }

  function skillRowsOf(item) {
    if (item && Array.isArray(item.skills) && item.skills.length) return item.skills;
    if (!item || item.skillId == null || item.skillId === '') return [];
    return [{ skillId: item.skillId, skillName: item.skillName }];
  }

  function missedSkills(items) {
    var map = new Map();
    items.forEach(function (item) {
      skillRowsOf(item).forEach(function (skill) {
        var id = skill && skill.skillId != null ? String(skill.skillId) : '';
        if (!id) return;
        var row = map.get(id);
        if (!row) {
          row = { skillId: id, skillName: skill.skillName || id, missed: 0, total: 0 };
          map.set(id, row);
        }
        row.total += 1;
        if (!item.correct) row.missed += 1;
      });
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
      _handle: null,
      _finishing: false
    };
    var limit = Number(config && config.timeLimitMs);
    session.timeLimitMs = Number.isFinite(limit) && limit > 0 ? limit : session.items.length * 90 * 1000;

    bindSessionClock(session);
    bindSessionAnswers(session);
    bindSessionFinish(session);
    return session;
  }

  /** Attach the countdown, save, and dispose methods to one exam session. */
  function bindSessionClock(session) {
    session.remainingMs = function () {
      if (!session.endsAt) return session.timeLimitMs;
      return Math.max(0, session.endsAt - session.clock());
    };
    session.toJSON = function () {
      return recordFromSession(session);
    };
    session.persist = function () {
      if (session.status !== 'running' && session.status !== 'finished') return false;
      return saveExam(session);
    };
    session.clearSave = function () {
      clearExam({ storageKey: session.storageKey });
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
      session.status = 'disposed';
      session.stopTimer();
      if (active === session) active = null;
    };
    session.tick = function () {
      if (session.status !== 'running') return session.status;
      if (session.remainingMs() > 0) {
        if (session.onTick) session.onTick(session.remainingMs());
        return 'running';
      }
      session.stopTimer();
      if (session !== active || session.status !== 'running') return session.status;
      if (session.onExpire) session.onExpire();
      else session.finish('timeout');
      return session.status;
    };
    session.start = function () {
      if (session.status === 'disposed') return null;
      if (!holdLock(session.storageKey)) return null;
      var now = session.clock();
      session.startedAt = now;
      session.endsAt = now + session.timeLimitMs;
      session.status = 'running';
      session.result = null;
      session.persist();
      session.arm();
      return session;
    };
  }

  /** Attach answer, flag, and navigation methods to one exam session. */
  function bindSessionAnswers(session) {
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
  }

  /** Attach submit, timeout grading, and finished-record adoption. */
  function bindSessionFinish(session) {
    session.adoptFinished = function (record) {
      if (session.status === 'finished' || session.status === 'disposed') return session.result;
      session.stopTimer();
      session.status = 'finished';
      var result = record && record.result;
      if (result) {
        var corrects = Array.isArray(result.corrects) ? result.corrects : [];
        session.items.forEach(function (item, i) { item.correct = !!corrects[i]; });
        session.result = {
          correct: result.correct,
          total: result.total,
          score: result.score,
          timeUsedMs: result.timeUsedMs,
          timeLimitMs: result.timeLimitMs,
          reason: record.reason === 'timeout' ? 'timeout' : 'submit',
          missedSkills: result.missedSkills || [],
          items: session.items
        };
      }
      if (record && record.resultsSeen === true) session.resultsSeen = true;
      releaseLock(session.storageKey);
      return session.result;
    };
    session.finish = function (reason) {
      if (session.status === 'finished' || session.status === 'disposed') return session.result;
      if (session._finishing) return session.result;
      session._finishing = true;
      session.stopTimer();
      var now = session.clock();
      var elapsed = Math.max(0, now - (session.startedAt || now));
      if (elapsed > session.timeLimitMs) elapsed = session.timeLimitMs;
      session.items.forEach(function (item) {
        var correct = false;
        try { correct = !!session.grade(item); } catch (e) { correct = false; }
        item.correct = correct;
      });
      var correctN = session.items.filter(function (item) { return item.correct; }).length;
      var why = reason === 'timeout' ? 'timeout' : 'submit';
      session.result = {
        correct: correctN,
        total: session.items.length,
        score: session.items.length ? correctN / session.items.length : 0,
        timeUsedMs: elapsed,
        timeLimitMs: session.timeLimitMs,
        reason: why,
        items: session.items,
        missedSkills: missedSkills(session.items)
      };
      session.status = 'finished';
      saveExam(session);
      releaseLock(session.storageKey);
      session._finishing = false;
      return session.result;
    };
    session.submit = function (reason) { return session.finish(reason); };
  }

  function create(items, config) {
    if (!Array.isArray(items) || !items.length) throw new Error('exam has no questions');
    if (active) active.dispose();
    var session = makeSession(items, config || {});
    active = session;
    return session;
  }

  function sessionFromRecord(record, config) {
    var items = record.questions.map(function (question, i) {
      return joinItem(question, record.answers[i], record.flags[i]);
    });
    var session = makeSession(items, config);
    session.id = record.sessionId;
    session.title = record.config.title;
    session.source = record.config.source || null;
    session.startedAt = record.config.startedAt;
    session.endsAt = record.endsAt;
    session.index = record.config.index;
    session.timeLimitMs = record.config.timeLimitMs;
    if (record.status === 'finished' && record.result) {
      record.result.corrects.forEach(function (correct, i) {
        if (session.items[i]) session.items[i].correct = !!correct;
      });
      session.status = 'finished';
      session.result = {
        correct: record.result.correct,
        total: record.result.total,
        score: record.result.score,
        timeUsedMs: record.result.timeUsedMs,
        timeLimitMs: record.result.timeLimitMs,
        reason: record.reason,
        missedSkills: record.result.missedSkills || [],
        items: session.items
      };
    } else {
      session.status = 'running';
      session.result = null;
    }
    session.resultsSeen = record.resultsSeen === true;
    return session;
  }

  function fromLegacyProgress(data) {
    if (!data || data.v !== 1 || typeof data.id !== 'string' || !Array.isArray(data.items) || !data.items.length) return null;
    var questions = [];
    var answers = [];
    var flags = [];
    for (var i = 0; i < data.items.length; i++) {
      var parts = splitItem(data.items[i]);
      questions.push(parts.question);
      answers.push(parts.answer);
      flags.push(parts.flagged);
    }
    var startedAt = Number(data.startedAt);
    var endsAt = Number(data.endsAt);
    return {
      version: 1,
      sessionId: data.id,
      status: 'running',
      reason: null,
      config: {
        title: typeof data.title === 'string' && data.title ? data.title : 'Exam',
        source: data.source || null,
        timeLimitMs: endsAt - startedAt,
        startedAt: startedAt,
        index: data.index
      },
      questions: questions,
      answers: answers,
      flags: flags,
      endsAt: endsAt,
      result: null
    };
  }

  function fromLegacyResults(data) {
    if (!data || data.v !== 1 || typeof data.id !== 'string' || !data.result || !Array.isArray(data.items)) return null;
    var reason = data.result.reason === 'timeout' ? 'timeout' : (data.result.reason === 'submit' ? 'submit' : null);
    if (!reason) return null;
    var progress = fromLegacyProgress({
      v: 1,
      id: data.id,
      title: data.title,
      source: data.source,
      startedAt: 0,
      endsAt: 1,
      index: 0,
      items: data.items
    });
    if (!progress) return null;
    var limit = Number(data.result.timeLimitMs);
    if (!Number.isFinite(limit) || limit <= 0) limit = 60000;
    var used = Number(data.result.timeUsedMs);
    if (!Number.isFinite(used) || used < 0) used = 0;
    var startedAt = Date.now() - limit;
    progress.status = 'finished';
    progress.reason = reason;
    progress.config.timeLimitMs = limit;
    progress.config.startedAt = startedAt;
    progress.endsAt = startedAt + (used || limit);
    progress.result = {
      correct: Number(data.result.correct) || 0,
      total: Number(data.result.total) || data.items.length,
      score: Number(data.result.score) || 0,
      timeUsedMs: used || 0,
      timeLimitMs: limit,
      reason: reason,
      missedSkills: Array.isArray(data.result.missedSkills) ? data.result.missedSkills : [],
      corrects: data.items.map(function (item) { return !!(item && item.correct); })
    };
    return progress;
  }

  function absorbLegacyResults() {
    var got = readRaw(LEGACY_RESULTS_KEY);
    if (got.error || got.raw == null || got.raw === '') {
      removeKey(LEGACY_RESULTS_KEY);
      return null;
    }
    removeKey(LEGACY_RESULTS_KEY);
    try {
      var record = fromLegacyResults(JSON.parse(got.raw));
      return record ? { record: record } : { discarded: true };
    } catch (e) {
      return { discarded: true };
    }
  }

  function saveExam(session) {
    if (!session || (session.status !== 'running' && session.status !== 'finished')) return false;
    var key = session.storageKey || STORAGE_KEY;
    try {
      var existing = null;
      try { existing = JSON.parse(localStorage.getItem(key) || 'null'); }
      catch (e) { existing = null; }
      if (existing && existing.sessionId && session.id && existing.sessionId !== session.id && session !== active) return false;
      if (existing && existing.status === 'finished' && (existing.reason === 'submit' || existing.reason === 'timeout') && existing.sessionId === session.id && session.status === 'running') return false;
      localStorage.setItem(key, JSON.stringify(recordFromSession(session)));
      return true;
    } catch (e) { return false; }
  }

  function clearExam(config) {
    var key = storageKey(config);
    if (active && active.storageKey === key) active.dispose();
    if (heartbeats[key]) {
      clearInterval(heartbeats[key]);
      delete heartbeats[key];
    }
    removeKey(key);
    removeKey(lockKey(key));
    delete ownedLock[key];
    if (key === STORAGE_KEY) removeKey(LEGACY_RESULTS_KEY);
  }

  function loadExam(config) {
    config = config || {};
    var key = storageKey(config);
    var now = clockOf(config)();
    var legacy = absorbLegacyResults();
    var got = readRaw(key);
    if (got.error) return { ok: false, discarded: true, reason: 'unreadable', session: null, expired: false };
    var data = null;
    var migrated = false;
    if (got.raw == null || got.raw === '') {
      if (legacy && legacy.record) {
        data = legacy.record;
        migrated = true;
      } else if (legacy && legacy.discarded) {
        return { ok: false, discarded: true, reason: 'corrupt', session: null, expired: false };
      } else if (active && active.storageKey === key && (active.status === 'running' || active.status === 'finished')) {
        if (active.status === 'running' && active.remainingMs() <= 0) {
          if (!sessionHasCode(active)) active.finish('timeout');
          return { ok: true, discarded: false, reason: '', session: active, expired: true };
        }
        return { ok: true, discarded: false, reason: '', session: active, expired: false };
      } else {
        return { ok: false, discarded: false, reason: 'empty', session: null, expired: false };
      }
    } else {
      try { data = JSON.parse(got.raw); }
      catch (e) {
        removeKey(key);
        return { ok: false, discarded: true, reason: 'corrupt', session: null, expired: false };
      }
      if (data && data.v === 1 && data.version == null) {
        data = fromLegacyProgress(data);
        migrated = true;
        if (!data) {
          removeKey(key);
          return { ok: false, discarded: true, reason: 'corrupt', session: null, expired: false };
        }
      }
    }
    var problem = validateSave(data, now);
    if (problem) {
      removeKey(key);
      return { ok: false, discarded: true, reason: problem, session: null, expired: false };
    }
    if (active && active.storageKey === key && (active.status === 'running' || active.status === 'finished')) {
      if (active.id === data.sessionId && data.status === 'finished' && active.status === 'running' && typeof active.adoptFinished === 'function') {
        active.adoptFinished(data);
      } else if (active.id === data.sessionId && active.status === 'running' && active.remainingMs() <= 0) {
        if (!sessionHasCode(active)) active.finish('timeout');
        return { ok: true, discarded: false, reason: '', session: active, expired: true };
      }
      return { ok: true, discarded: false, reason: '', session: active, expired: false };
    }
    if (data.status === 'running' && data.endsAt > now && foreignTakeover(key)) {
      return { ok: false, discarded: false, reason: 'locked', session: null, expired: false };
    }
    if (active && active.storageKey === key) active.dispose();
    var session = sessionFromRecord(data, config);
    active = session;
    var expired = false;
    if (session.status === 'running' && session.remainingMs() <= 0) {
      if (!sessionHasCode(session)) session.finish('timeout');
      expired = true;
    } else if (session.status === 'running') {
      if (!holdLock(key)) {
        session.dispose();
        active = null;
        return { ok: false, discarded: false, reason: 'locked', session: null, expired: false };
      }
      if (migrated) session.persist();
      session.arm();
    } else if (migrated) {
      session.persist();
    }
    return { ok: true, discarded: false, reason: '', session: session, expired: expired };
  }

  function restore(config) {
    var loaded = loadExam(config);
    if (!loaded.session) {
      return { ok: false, discarded: !!loaded.discarded, reason: loaded.reason, session: null, resumed: false, expired: false };
    }
    return {
      ok: true,
      discarded: false,
      resumed: loaded.session.status === 'running',
      expired: !!loaded.expired,
      reason: '',
      session: loaded.session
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

  function entryCount(entry) {
    if (!entry) return 0;
    if (Array.isArray(entry.questions)) return entry.questions.length;
    var n = Number(entry.questionCount);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function allocateEvenly(lengths, count) {
    var n = lengths.length;
    var want = Math.max(0, Math.round(Number(count) || 0));
    var take = lengths.map(function () { return 0; });
    if (!n || !want) return take;
    var available = 0;
    for (var a = 0; a < n; a++) available += lengths[a];
    var left = Math.min(want, available);
    if (left <= n) {
      for (var s = 0; s < left; s++) {
        var index = Math.floor(s * n / left);
        if (take[index] < lengths[index]) take[index] += 1;
      }
    } else {
      var base = Math.floor(left / n);
      var rem = left % n;
      for (var i = 0; i < n; i++) take[i] = Math.min(base + (i < rem ? 1 : 0), lengths[i]);
    }
    var short = left;
    for (var t = 0; t < n; t++) short -= take[t];
    var guard = 0;
    while (short > 0 && guard < n * left + n) {
      guard += 1;
      var moved = false;
      for (var k = 0; k < n && short > 0; k++) {
        if (take[k] < lengths[k]) {
          take[k] += 1;
          short -= 1;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return take;
  }

  function planEvenly(entries, count) {
    var usable = [];
    (entries || []).forEach(function (entry) {
      var n = entryCount(entry);
      if (!entry || n <= 0 || entry.skillId == null || entry.skillId === '') return;
      usable.push({
        skillId: String(entry.skillId),
        skillName: entry.skillName || String(entry.skillId),
        questionCount: n
      });
    });
    var take = allocateEvenly(usable.map(function (row) { return row.questionCount; }), count);
    var total = 0;
    var rows = usable.map(function (row, i) {
      total += take[i];
      return { skillId: row.skillId, skillName: row.skillName, questionCount: row.questionCount, take: take[i] };
    });
    return { rows: rows, total: total };
  }

  function sampleEvenly(pools, count, rng) {
    rng = typeof rng === 'function' ? rng : Math.random;
    var usable = (pools || []).filter(function (pool) {
      return pool && Array.isArray(pool.questions) && pool.questions.length;
    });
    if (!usable.length || Math.max(0, Math.round(Number(count) || 0)) === 0) return [];
    var bags = usable.map(function (pool) { return shuffleWith(pool.questions, rng); });
    var take = allocateEvenly(bags.map(function (bag) { return bag.length; }), count);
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

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', function () {
      Object.keys(heartbeats).forEach(releaseLock);
    });
    window.addEventListener('storage', function (e) {
      if (!e || typeof e.key !== 'string') return;
      var key = e.key.slice(-5) === '.lock' ? e.key.slice(0, -5) : e.key;
      var cb = root.SkillgroveExam && root.SkillgroveExam.onRemote;
      if (typeof cb !== 'function') return;
      if (e.key.slice(-5) === '.lock') {
        if (foreignTakeover(key)) {
          cb({ locked: true, key: key });
          return;
        }
        var stored = readLock(key);
        if (stored && stored.tabId !== tabId && ownedLock[key] && active && active.storageKey === key && active.status === 'running') writeLock(key);
        return;
      }
      var finished = null;
      try {
        var data = e.newValue ? JSON.parse(e.newValue) : null;
        if (data && data.status === 'finished' && (data.reason === 'submit' || data.reason === 'timeout')) finished = data;
      } catch (err) { finished = null; }
      if (finished) cb({ finished: finished, key: key });
    });
  }

  root.SkillgroveExam = {
    STORAGE_KEY: STORAGE_KEY,
    LEGACY_RESULTS_KEY: LEGACY_RESULTS_KEY,
    LOCK_MESSAGE: LOCK_MESSAGE,
    create: create,
    restore: restore,
    loadExam: loadExam,
    saveExam: saveExam,
    clearExam: clearExam,
    lockHeldByOther: function (config) { return foreignTakeover(storageKey(config)); },
    releaseLock: function (config) { releaseLock(storageKey(config)); },
    sampleEvenly: sampleEvenly,
    planEvenly: planEvenly,
    itemAnswered: itemAnswered,
    timerCount: function () { return liveTimers; },
    validateSave: validateSave
  };
})(typeof window !== 'undefined' ? window : globalThis);
