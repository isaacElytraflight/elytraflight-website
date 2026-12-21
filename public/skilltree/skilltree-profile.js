/* Skill Tree — Profile editor, public profile, and leaderboard.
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


/* ====================== profile ====================== */
const PROFILE_KEY = 'skilltree.profile.v1';
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]{1,30}[a-z0-9])$/;
const RESERVED_USERNAMES = { admin: 1, api: 1, me: 1, null: 1, profile: 1, profiles: 1, settings: 1, skilltree: 1, undefined: 1 };

function sanitizeUsername(raw) {
  return String(raw == null ? '' : raw).trim().toLowerCase().replace(/[\u0000-\u001f\u007f]/g, '');
}
function usernameError(name) {
  if (!name) return 'Choose a username.';
  if (!USERNAME_RE.test(name)) return 'Use 3–32 letters, numbers, underscores, or hyphens. Start and end with a letter or number.';
  if (RESERVED_USERNAMES[name]) return 'That username is reserved.';
  return '';
}
function sanitizeBio(raw) {
  let s = String(raw == null ? '' : raw).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\r\n?/g, '\n').trim();
  return s.length > 500 ? s.slice(0, 500) : s;
}
function skillsCompleted() {
  const map = app.progress && app.progress.skills;
  if (!map || typeof map !== 'object') return 0;
  let n = 0;
  for (const id in map) {
    const tier = map[id] && map[id].tier;
    if (typeof tier === 'number' && tier >= 4) n += 1;
  }
  return n;
}
function refreshProfileStats() {
  const el = app.$('profileSkills');
  if (el) el.textContent = String(skillsCompleted());
}
function formatJoinDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}
function currentUser() {
  const auth = window.SkillgroveAuth;
  return auth && auth.getUser ? auth.getUser() : null;
}
function profileStorageKey() {
  const user = currentUser();
  return user && user.id ? PROFILE_KEY + '.' + user.id : PROFILE_KEY;
}
let profileOmitPublic = false;
let profileLoadBlocked = false;
function explicitPublic(value) {
  return value === true;
}

function allowProfileVisibility(on) {
  profileOmitPublic = !on;
  const box = app.$('profilePublic');
  if (box) box.disabled = !on;
}

function profilePublicFromForm() {
  const box = app.$('profilePublic');
  return !!(box && box.checked);
}

function readStoredProfile(key) {
  const blank = { username: '', bio: '', isPublic: false };
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (!raw || typeof raw !== 'object') return blank;
    const username = sanitizeUsername(raw.username);
    return {
      username: usernameError(username) ? '' : username,
      bio: sanitizeBio(raw.bio),
      isPublic: explicitPublic(raw.isPublic)
    };
  } catch (e) {
    return blank;
  }
}
function profileHasDraft(profile) {
  return !!(profile && (profile.username || profile.bio));
}
function readLocalProfile() {
  return readStoredProfile(profileStorageKey());
}
function currentFormDraft() {
  const username = sanitizeUsername(app.$('profileUsername') && app.$('profileUsername').value);
  return {
    username: usernameError(username) ? '' : username,
    bio: sanitizeBio(app.$('profileBio') && app.$('profileBio').value),
    isPublic: profilePublicFromForm()
  };
}
function writeLocalProfile(profile) {
  if (!app.storageOK) return;
  try {
    localStorage.setItem(profileStorageKey(), JSON.stringify({
      v: 1,
      username: profile.username,
      bio: profile.bio,
      isPublic: explicitPublic(profile.isPublic)
    }));
  } catch (e) { }
}
function publicProfileHref(username) {
  return '/profile/' + encodeURIComponent(username);
}
function profileStandalone() {
  const path = location.pathname || '/';
  return /\/profile\/?$/.test(path) || /\/profile\/[^/]+\/?$/.test(path);
}
function cleanProfileUrl() {
  if (!profileStandalone()) return;
  const params = new URLSearchParams(location.search);
  if (!params.has('focus') && !params.has('skill')) return;
  params.delete('focus');
  params.delete('skill');
  const rest = params.toString();
  const next = location.pathname + (rest ? '?' + rest : '') + location.hash;
  const nowUrl = location.pathname + location.search + location.hash;
  if (next !== nowUrl) history.replaceState(history.state, '', next);
}
function ownProfilePath() {
  return '/profile/me';
}
function syncProfileLink() {
  const link = app.$('btnProfile');
  if (link) link.setAttribute('href', ownProfilePath());
}
let accountNudgeGen = 0, accountNudgeUser = null, accountProfile = 'unknown';
function accountAuthResolved() {
  const auth = window.SkillgroveAuth;
  return !!(auth && auth.authResolved && auth.authResolved());
}
function syncAccountNudge() {
  const resolved = accountAuthResolved();
  const user = resolved ? currentUser() : null;
  const signIn = app.$('btnSignIn');
  const profileBtn = app.$('btnProfile');
  if (signIn) signIn.classList.toggle('ready', !!(resolved && !user));
  if (profileBtn) profileBtn.classList.toggle('ready', !!(user && accountNudgeUser === user.id && accountProfile === 'no'));
}
function accountProfileCreated(row) {
  const username = sanitizeUsername(row && row.username);
  return !!username && !usernameError(username);
}
async function refreshAccountNudge() {
  const gen = ++accountNudgeGen;
  const user = accountAuthResolved() ? currentUser() : null;
  const userId = user && user.id || '';
  if (!userId) {
    accountNudgeUser = null;
    accountProfile = 'unknown';
    syncAccountNudge();
    return;
  }
  if (accountNudgeUser !== userId) {
    accountNudgeUser = userId;
    accountProfile = 'unknown';
    syncAccountNudge();
  }
  const result = await fetchOwnProfile(userId);
  if (gen !== accountNudgeGen) return;
  const now = currentUser();
  if (!accountAuthResolved() || !now || now.id !== userId) return;
  if (result && result.ok) {
    accountProfile = accountProfileCreated(result.row) ? 'yes' : 'no';
    syncAccountNudge();
  }
}
function markAccountProfileCreated() {
  const user = currentUser();
  if (!user || !user.id) return;
  accountNudgeGen++;
  accountNudgeUser = user.id;
  accountProfile = 'yes';
  syncAccountNudge();
}
async function usernameClaimsEditor(name) {
  const clean = sanitizeUsername(name);
  if (!clean || usernameError(clean)) return false;
  const user = currentUser();
  if (user && isUuid(user.id)) {
    const own = await fetchOwnProfile(user.id);
    if (own.ok && own.row) {
      const published = sanitizeUsername(own.row.username);
      if (published && !usernameError(published)) return published === clean;
    } else if (!own.missing && !(own.ok && !own.row)) {
      return false;
    }
  }
  if (readLocalProfile().username !== clean) return false;
  const looked = await lookupProfile(clean);
  if (looked.missing) return true;
  return !!(looked.ok && looked.profile && looked.profile.status === 'missing');
}
async function publishProfileUrl(username) {
  if (!profileStandalone()) return;
  const gen = app.profileRouteGen;
  const name = sanitizeUsername(username);
  if (!name || usernameError(name)) return;
  if (!(await usernameClaimsEditor(name))) return;
  if (gen !== app.profileRouteGen || !profileStandalone()) return;
  const next = publicProfileHref(name);
  if (location.pathname === next && !new URLSearchParams(location.search).has('focus') && !new URLSearchParams(location.search).has('skill')) return;
  history.replaceState(history.state, '', next);
}
function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}
function readRouteProfile() {
  const path = location.pathname || '/';
  const match = path.match(/\/profile\/([^/]+)\/?$/);
  if (match) {
    const seg = safeDecode(match[1]);
    if (seg && seg.toLowerCase() !== 'index.html') return seg;
  }
  if (/\/profile\/?$/.test(path)) {
    const q = new URLSearchParams(location.search).get('u');
    if (q) return q;
  }
  return null;
}
function isUuid(s) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));
}
function profileSchemaMissing(status, body) {
  const code = String((body && body.code) || '');
  const message = String((body && body.message) || '').toLowerCase();
  return status === 404 || code === 'PGRST202' || code === 'PGRST205' || code === 'PGRST204' || code === '42P01' || code === '42883'
    || message.includes('schema cache') || message.includes('does not exist') || message.includes('could not find');
}
function profileNameTaken(status, body) {
  const code = String((body && body.code) || '');
  const message = String((body && body.message) || '').toLowerCase();
  return status === 409 || code === '23505' || message.includes('duplicate key') || message.includes('unique constraint');
}
async function profileRequest(path, options) {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  if (!cfg || !cfg.url || !cfg.anonKey) return { ok: false, missing: true };
  let token = cfg.anonKey;
  try {
    const sb = window.SkillgroveAuth && window.SkillgroveAuth.client && window.SkillgroveAuth.client();
    if (sb) {
      const session = await sb.auth.getSession();
      const access = session && session.data && session.data.session && session.data.session.access_token;
      if (access) token = access;
    }
  } catch (e) { }
  const headers = {
    apikey: cfg.anonKey,
    Authorization: 'Bearer ' + token,
    Accept: 'application/json'
  };
  if (options && options.headers) {
    for (const key in options.headers) headers[key] = options.headers[key];
  }
  let res;
  try {
    res = await fetch(String(cfg.url).replace(/\/$/, '') + path, {
      method: (options && options.method) || 'GET',
      headers,
      body: options && options.body
    });
  } catch (e) {
    return { ok: false, network: true };
  }
  const text = await res.text();
  let body = null;
  if (text) { try { body = JSON.parse(text); } catch (e) { body = null; } }
  if (profileSchemaMissing(res.status, body || {})) return { ok: false, missing: true, status: res.status, body };
  return { ok: res.ok, status: res.status, body };
}
function syncEffortAttempt(skillId, level, best) {
  const user = currentUser();
  if (!user || !isUuid(user.id) || !app.progress.bestAttempts) return;
  profileRequest('/rest/v1/effort_best_attempts?on_conflict=user_id,skill_id,level', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ user_id: user.id, skill_id: skillId, level: level, best_correct: best })
  }).catch(() => {});
}

async function syncLocalEffort() {
  const user = currentUser();
  if (!user || !isUuid(user.id) || !app.progress.bestAttempts) return;
  const rows = [];
  Object.keys(app.progress.bestAttempts).forEach(skill => {
    const levels = app.progress.bestAttempts[skill] || {};
    Object.keys(levels).forEach(level => {
      rows.push({ user_id: user.id, skill_id: skill, level: Number(level), best_correct: levels[level] });
    });
  });
  if (!rows.length) return;
  await profileRequest('/rest/v1/effort_best_attempts?on_conflict=user_id,skill_id,level', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(rows)
  });
}

async function fetchLeaderboard() {
  const result = await profileRequest('/rest/v1/rpc/public_leaderboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_limit: 5 })
  });
  if (!result.ok) return { ok: false, missing: !!result.missing, network: !!result.network };
  return { ok: true, rows: Array.isArray(result.body) ? result.body : [] };
}
async function fetchOwnProfile(userId) {
  if (!isUuid(userId)) return { ok: false };
  const result = await profileRequest('/rest/v1/profiles?user_id=eq.' + encodeURIComponent(userId) + '&select=username,bio,is_public,created_at', { method: 'GET' });
  if (!result.ok) return { ok: false, missing: !!result.missing, network: !!result.network };
  const rows = Array.isArray(result.body) ? result.body : [];
  return { ok: true, row: rows[0] || null };
}
async function upsertProfile(row) {
  const result = await profileRequest('/rest/v1/profiles?on_conflict=user_id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row)
  });
  if (result.missing) return { ok: false, missing: true };
  if (result.network) return { ok: false, network: true };
  if (profileNameTaken(result.status, result.body)) return { ok: false, taken: true };
  if (!result.ok) return { ok: false };
  const returned = Array.isArray(result.body) ? result.body[0] : result.body;
  return { ok: true, row: returned && typeof returned === 'object' ? returned : null };
}
async function lookupProfile(username) {
  const result = await profileRequest('/rest/v1/rpc/profile_lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_username: username })
  });
  if (result.missing) return { ok: false, missing: true };
  if (result.network) return { ok: false, network: true };
  if (!result.ok || !result.body || typeof result.body !== 'object' || Array.isArray(result.body)) return { ok: false };
  return { ok: true, profile: result.body };
}
function setProfileNote(text) {
  const el = app.$('profileNote');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
function setUsernameError(text) {
  const el = app.$('profileUsernameError');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
let agentCodeRaw = '';
let agentCodeUser = '';
let agentCodeBusy = false;
function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function randomLoginCode() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return 'ginkgo_' + bytesToBase64Url(bytes);
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bytes = new Uint8Array(buf);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}
function showAgentCode(raw) {
  const once = app.$('agentCodeOnce');
  const value = app.$('agentCodeValue');
  if (value) value.textContent = raw || '';
  if (once) once.hidden = !raw;
}
function setAgentCodeStatus(text) {
  const el = app.$('agentCodeStatus');
  if (el) el.textContent = text || '';
}
async function loadAgentCode() {
  const create = app.$('agentCodeCreate');
  const revoke = app.$('agentCodeRevoke');
  const user = currentUser();
  const userId = user && isUuid(user.id) ? user.id : '';
  if (agentCodeUser !== userId) {
    agentCodeRaw = '';
    agentCodeUser = userId;
    showAgentCode('');
  }
  if (!userId) {
    if (create) create.hidden = true;
    if (revoke) revoke.hidden = true;
    setAgentCodeStatus('Sign in to create a login code.');
    return;
  }
  if (create) create.hidden = false;
  const result = await profileRequest(
    '/rest/v1/tutor_agent_code?user_id=eq.' + encodeURIComponent(userId) + '&revoked_at=is.null&select=id,created_at',
    { method: 'GET' }
  );
  if (result.missing) {
    if (revoke) revoke.hidden = true;
    setAgentCodeStatus("Login codes aren't on the server yet.");
    return;
  }
  if (!result.ok) {
    if (revoke) revoke.hidden = !agentCodeRaw;
    setAgentCodeStatus("Couldn't check the login code. Try again.");
    return;
  }
  const rows = Array.isArray(result.body) ? result.body : [];
  const active = rows.length > 0 || !!agentCodeRaw;
  if (revoke) revoke.hidden = !active;
  if (agentCodeRaw) setAgentCodeStatus('This login code is active.');
  else if (rows.length) setAgentCodeStatus('A login code is active. It was shown once, when you created it.');
  else setAgentCodeStatus('No login code yet.');
}
async function createAgentCode() {
  if (agentCodeBusy) return;
  const user = currentUser();
  if (!user || !isUuid(user.id)) {
    setAgentCodeStatus('Sign in to create a login code.');
    return;
  }
  const raw = randomLoginCode();
  let codeHash = '';
  try { codeHash = await sha256Hex(raw); } catch (e) { codeHash = ''; }
  if (!/^[0-9a-f]{64}$/.test(codeHash)) {
    setAgentCodeStatus('The login code was not saved. Nothing was shared.');
    return;
  }
  agentCodeBusy = true;
  const btn = app.$('agentCodeCreate');
  if (btn) btn.disabled = true;
  try {
    const result = await profileRequest('/rest/v1/tutor_agent_code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: user.id, code_hash: codeHash })
    });
    if (!result.ok) {
      showAgentCode('');
      agentCodeRaw = '';
      setAgentCodeStatus(result.missing
        ? "Login codes aren't on the server yet."
        : 'The login code was not saved. Nothing was shared.');
      return;
    }
    agentCodeUser = user.id;
    agentCodeRaw = raw;
    showAgentCode(raw);
    const revoke = app.$('agentCodeRevoke');
    if (revoke) revoke.hidden = false;
    setAgentCodeStatus('This login code is active.');
  } finally {
    agentCodeBusy = false;
    if (btn) btn.disabled = false;
  }
}
async function revokeAgentCode() {
  if (agentCodeBusy) return;
  const user = currentUser();
  if (!user || !isUuid(user.id)) return;
  agentCodeBusy = true;
  const btn = app.$('agentCodeRevoke');
  if (btn) btn.disabled = true;
  try {
    const result = await profileRequest(
      '/rest/v1/tutor_agent_code?user_id=eq.' + encodeURIComponent(user.id) + '&revoked_at=is.null',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ revoked_at: new Date().toISOString() })
      }
    );
    if (!result.ok) {
      setAgentCodeStatus('The login code was not revoked. It can still be used.');
      return;
    }
    agentCodeRaw = '';
    showAgentCode('');
    if (btn) btn.hidden = true;
    setAgentCodeStatus('Revoked. That agent can no longer read your progress and learning goals.');
  } finally {
    agentCodeBusy = false;
    if (btn) btn.disabled = false;
  }
}
function syncProfileAuthChrome() {
  const user = currentUser();
  const signedOut = app.$('profileSignedOut');
  const signedIn = app.$('profileSignedIn');
  const btn = app.$('profileSignIn');
  if (signedOut) signedOut.hidden = !!user;
  if (signedIn) signedIn.hidden = !user;
  if (btn) btn.hidden = !!user;
}
async function fillProfileForm(profile, joined) {
  const username = app.$('profileUsername');
  const bio = app.$('profileBio');
  const pub = app.$('profilePublic');
  if (username) username.value = profile.username || '';
  if (bio) bio.value = profile.bio || '';
  if (pub) pub.checked = explicitPublic(profile.isPublic);
  const joinedEl = app.$('profileJoined');
  if (joinedEl) joinedEl.textContent = formatJoinDate(joined);
  refreshProfileStats();
  setUsernameError('');
  await publishProfileUrl(profile.username);
}
async function loadOwnProfile() {
  const gen = ++app.profileLoadGen;
  const btn = app.$('profileSave');
  if (btn) btn.disabled = true;
  try {
    const user = currentUser();
    syncProfileAuthChrome();
    if (!user) {
      profileLoadBlocked = false;
      allowProfileVisibility(true);
      await fillProfileForm(readLocalProfile(), null);
      setProfileNote('');
      return;
    }
    allowProfileVisibility(false);
    const result = await fetchOwnProfile(user.id);
    if (gen !== app.profileLoadGen) return;
    if (result.ok && result.row) {
      profileLoadBlocked = false;
      allowProfileVisibility(true);
      const profile = {
        username: sanitizeUsername(result.row.username),
        bio: sanitizeBio(result.row.bio),
        isPublic: explicitPublic(result.row.is_public)
      };
      if (usernameError(profile.username)) profile.username = '';
      writeLocalProfile(profile);
      await fillProfileForm(profile, result.row.created_at || user.created_at || null);
      setProfileNote('');
      return;
    }
    if (result.ok || result.missing) {
      profileLoadBlocked = false;
      allowProfileVisibility(true);
      const typed = currentFormDraft();
      const guest = readStoredProfile(PROFILE_KEY);
      const draft = profileHasDraft(typed) ? typed : guest;
      if (profileHasDraft(draft)) writeLocalProfile(draft);
      await fillProfileForm(profileHasDraft(draft) ? draft : readLocalProfile(), user.created_at || null);
      setProfileNote('');
      return;
    }
    profileLoadBlocked = true;
    allowProfileVisibility(false);
    setProfileNote("Couldn't load your profile from the server. Saving stays off so a public profile is not changed.");
  } finally {
    if (gen === app.profileLoadGen && btn && !profileLoadBlocked) btn.disabled = false;
    if (gen === app.profileLoadGen) await loadAgentCode();
  }
}
async function saveProfile() {
  const gen = ++app.profileLoadGen;
  const btn = app.$('profileSave');
  const username = sanitizeUsername(app.$('profileUsername') && app.$('profileUsername').value);
  const bio = sanitizeBio(app.$('profileBio') && app.$('profileBio').value);
  const isPublic = profilePublicFromForm();
  const err = usernameError(username);
  if (app.$('profileUsername')) app.$('profileUsername').value = username;
  if (app.$('profileBio')) app.$('profileBio').value = bio;
  if (err) { setUsernameError(err); setProfileNote(''); if (btn) btn.disabled = false; return; }
  setUsernameError('');
  const profile = { username, bio, isPublic };
  const user = currentUser();
  if (!user) {
    writeLocalProfile(profile);
    await publishProfileUrl(profile.username);
    setProfileNote('Saved on this device. Sign in to publish it.');
    app.toast('Profile saved on this device.');
    return;
  }
  if (!isUuid(user.id)) {
    setProfileNote('Saved on this device. Sign in again to publish it.');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    // A failed load does not know whether a row exists. Omitting is_public
    // would insert as public while the live default is still true, and
    // sending false would hide an existing public profile.
    if (profileOmitPublic) {
      setProfileNote("Couldn't load your profile from the server. Saving stays off so a public profile is not changed.");
      return;
    }
    const result = await upsertProfile({ user_id: user.id, username, bio, is_public: isPublic });
    if (gen !== app.profileLoadGen) return;
    if (result.missing) {
      writeLocalProfile(profile);
      setProfileNote("Profiles aren't on the server yet. This copy stays on this device.");
      app.toast('Profile saved on this device.');
      return;
    }
    if (result.network) {
      writeLocalProfile(profile);
      setProfileNote("Couldn't reach the server. This copy stays on this device.");
      return;
    }
    if (result.taken) {
      setUsernameError('That username is taken.');
      setProfileNote('');
      return;
    }
    if (!result.ok) {
      writeLocalProfile(profile);
      setProfileNote("Couldn't save to the server. This copy stays on this device.");
      return;
    }
    if (result.row && typeof result.row.is_public === 'boolean') profile.isPublic = result.row.is_public === true;
    profileLoadBlocked = false;
    writeLocalProfile(profile);
    markAccountProfileCreated();
    const joined = result.row && result.row.created_at ? result.row.created_at : (user.created_at || null);
    await fillProfileForm(profile, joined);
    allowProfileVisibility(true);
    setProfileNote(profile.isPublic ? 'Public profile saved.' : 'Private profile saved.');
    app.toast('Profile saved.');
    loadLeaderboard();
  } finally {
    if (gen === app.profileLoadGen && btn && !profileLoadBlocked) btn.disabled = false;
  }
}
function showProfileLayer(mode) {
  const page = app.$('profilePage');
  if (!page) return;
  page.hidden = false;
  if (!profileStandalone()) document.body.style.overflow = 'hidden';
  const editor = app.$('profileEditor');
  const view = app.$('profilePublicView');
  if (editor) editor.hidden = mode !== 'edit';
  if (view) view.hidden = mode !== 'public';
  const title = mode === 'edit' ? "Profile — Elytraflight's Skill Tree" : "Elytraflight's Skill Tree";
  if (profileStandalone() && mode === 'edit') document.title = title;
  app.syncTreeMount();
}
function clearPublicView() {
  const priv = app.$('profilePrivateOnly');
  const body = app.$('profilePublicBody');
  const missing = app.$('profileMissing');
  const title = app.$('profilePublicTitle');
  if (priv) priv.hidden = true;
  if (body) body.hidden = true;
  if (missing) { missing.hidden = true; missing.textContent = ''; }
  if (title) title.hidden = false;
  ['profilePublicName', 'profilePublicBio', 'profilePublicJoined', 'profilePublicSkills'].forEach(id => {
    const el = app.$(id);
    if (el) el.textContent = '';
  });
}
async function openProfileEditor(gen) {
  if (gen != null && gen !== app.profileRouteGen) return;
  const save = app.$('profileSave');
  if (save) save.disabled = true;
  showProfileLayer('edit');
  syncProfileAuthChrome();
  const user = currentUser();
  await fillProfileForm(readLocalProfile(), user && user.created_at);
  if (gen != null && gen !== app.profileRouteGen) return;
  await loadOwnProfile();
  if (gen != null && gen !== app.profileRouteGen) return;
  const box = app.$('profileUsername');
  if (box) box.focus();
}
let savedTreeTitle = '';
let profileClosing = false;

/** Keep relative asset URLs on /skilltree/ after the address becomes /profile/… */
function ensureTreeBase() {
  if (document.querySelector('base')) return;
  const base = document.createElement('base');
  base.href = new URL('.', location.href).href;
  const head = document.head || document.documentElement;
  head.insertBefore(base, head.firstChild);
}

/**
 * Show the standalone profile shell on the already-booted tree document.
 * The title is remembered so closing can put it back.
 */
function enterProfileShell() {
  if (!document.documentElement.classList.contains('profile-standalone')) savedTreeTitle = document.title;
  document.documentElement.classList.add('profile-standalone');
}

/**
 * Hide the profile shell and park nothing: the tree mount follows the hidden
 * page. Bumps the route generation so a late profile reply cannot reopen it.
 */
function leaveProfileShell() {
  profileClosing = false;
  app.profileRouteGen = (app.profileRouteGen || 0) + 1;
  const page = app.$('profilePage');
  if (page) page.hidden = true;
  const editor = app.$('profileEditor');
  const view = app.$('profilePublicView');
  if (editor) editor.hidden = true;
  if (view) view.hidden = true;
  document.documentElement.classList.remove('profile-standalone');
  document.body.style.overflow = '';
  if (savedTreeTitle) document.title = savedTreeTitle;
  app.syncTreeMount();
  const backFocus = app.$('btnProfile');
  if (backFocus && backFocus.isConnected) backFocus.focus();
}

/**
 * Export, import, and reset live on the profile page. Cold boot loads them
 * before the editor is shown so a click stays synchronous. The warm shell
 * does the same before it reveals the editor.
 * Result: a promise that settles when skilltree-io.js is loaded.
 */
function ensureProfileTools() {
  if (!window.SkillgroveLazy || typeof window.SkillgroveLazy.load !== 'function') return Promise.resolve();
  return window.SkillgroveLazy.load('io');
}

/**
 * Open the profile editor on this document when the tree already booted.
 * A cold /profile/… load still assigns, because that document never drew the tree.
 * Result: the routed-profile promise, or undefined when the browser navigates.
 */
function openProfileInPage(href) {
  const next = href || ownProfilePath();
  if (app.profileBootCold) {
    location.assign(next);
    return;
  }
  const gen = app.profileRouteGen || 0;
  return ensureProfileTools().then(() => {
    if (app.profileBootCold || (app.profileRouteGen || 0) !== gen) return;
    ensureTreeBase();
    const here = location.pathname + location.search + location.hash;
    if (here !== next) history.pushState({ skilltreeProfile: 1 }, '', next);
    enterProfileShell();
    return openRoutedProfile();
  }).catch(() => {
    if (!app.profileBootCold) location.assign(next);
  });
}

function closeProfilePage() {
  if (app.profileBootCold) {
    location.assign('/skilltree/');
    return;
  }
  if (!profileStandalone() || profileClosing) return;
  profileClosing = true;
  if (history.state && history.state.skilltreeProfile) {
    history.back();
    return;
  }
  ensureTreeBase();
  history.pushState({ skilltreeTree: 1 }, '', '/skilltree/');
  leaveProfileShell();
}

/** Back/forward follows the address. Unrelated history entries are ignored. */
function onProfilePop() {
  if (app.profileBootCold) return;
  const state = history.state || {};
  const ours = !!(state.skilltreeProfile || state.skilltreeTree);
  const shell = document.documentElement.classList.contains('profile-standalone');
  if (!ours && !shell && !profileStandalone()) return;
  if (profileStandalone()) {
    enterProfileShell();
    const gen = app.profileRouteGen || 0;
    ensureProfileTools().then(() => {
      if ((app.profileRouteGen || 0) !== gen || !profileStandalone()) return;
      openRoutedProfile();
    }).catch(() => {
      if (profileStandalone()) location.assign(location.pathname + location.search + location.hash);
    });
    return;
  }
  if (shell || ours) leaveProfileShell();
}

function bindProfileNavigation() {
  if (bindProfileNavigation.done) return;
  bindProfileNavigation.done = true;
  const back = app.$('profileBack');
  if (back) back.addEventListener('click', e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (app.profileBootCold) return;
    e.preventDefault();
    closeProfilePage();
  });
  window.addEventListener('popstate', onProfilePop);
}
async function openPublicProfile(username, gen) {
  if (gen != null && gen !== app.profileRouteGen) return;
  showProfileLayer('public');
  clearPublicView();
  const clean = sanitizeUsername(username);
  const missing = app.$('profileMissing');
  if (usernameError(clean)) {
    if (missing) { missing.hidden = false; missing.textContent = 'No profile with that username.'; }
    return;
  }
  const result = await lookupProfile(clean);
  if (gen != null && gen !== app.profileRouteGen) return;
  if (result.missing) {
    if (missing) { missing.hidden = false; missing.textContent = "Profiles aren't available yet."; }
    return;
  }
  if (result.network || !result.ok || !result.profile || result.profile.status === 'missing') {
    if (missing) { missing.hidden = false; missing.textContent = result.network ? "Couldn't open that profile. Please try again." : 'No profile with that username.'; }
    return;
  }
  if (result.profile.status === 'private') {
    const title = app.$('profilePublicTitle');
    const priv = app.$('profilePrivateOnly');
    if (title) title.hidden = true;
    if (priv) priv.hidden = false;
    return;
  }
  if (result.profile.status !== 'public') {
    if (missing) { missing.hidden = false; missing.textContent = 'No profile with that username.'; }
    return;
  }
  const name = sanitizeUsername(result.profile.username) || clean;
  const nameEl = app.$('profilePublicName');
  const bioEl = app.$('profilePublicBio');
  const joinedEl = app.$('profilePublicJoined');
  const skillsEl = app.$('profilePublicSkills');
  const body = app.$('profilePublicBody');
  if (nameEl) nameEl.textContent = name;
  if (profileStandalone()) document.title = name + " — Elytraflight's Skill Tree";
  if (bioEl) bioEl.textContent = sanitizeBio(result.profile.bio);
  if (joinedEl) joinedEl.textContent = formatJoinDate(result.profile.joined_at);
  if (skillsEl) skillsEl.textContent = String(Math.max(0, Math.round(Number(result.profile.skills_completed) || 0)));
  if (body) body.hidden = false;
}
function bindLeaderboardDismiss() {
  if (bindLeaderboardDismiss.done) return;
  bindLeaderboardDismiss.done = true;
  document.addEventListener('click', e => {
    if (!app.leaderboardOpen) return;
    if (e.target && e.target.closest && e.target.closest('#lbDock')) return;
    closeLeaderboard(false);
  });
}
function closeLeaderboard(restoreFocus) {
  const was = app.leaderboardOpen;
  app.leaderboardOpen = false;
  const board = app.$('todoBoard');
  const btn = app.$('lbToggle');
  if (board) board.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  if (restoreFocus && was && btn) btn.focus();
}
function focusLeaderboard() {
  const board = app.$('todoBoard');
  if (!board) return;
  const link = board.querySelector('a');
  if (link) { link.focus(); return; }
  board.tabIndex = -1;
  board.focus();
}
function openLeaderboard(fromKeyboard) {
  app.leaderboardOpen = true;
  if (app.scopePanelOpen) {
    app.scopePanelOpen = false;
    app.syncScopePicker();
  }
  const board = app.$('todoBoard');
  const btn = app.$('lbToggle');
  if (board) board.hidden = false;
  if (btn) btn.setAttribute('aria-expanded', 'true');
  if (fromKeyboard) focusLeaderboard();
}
function leaderboardUsesEffort(rows) {
  return Array.isArray(rows) && rows.some(row => row && row.effort_points != null && row.effort_points !== '');
}

function renderLeaderboard() {
  bindLeaderboardDismiss();
  const anchor = app.$('appHeader');
  if (!anchor || !anchor.parentNode) return;
  let host = app.$('lbDock');
  if (!app.leaderboardRows) {
    app.leaderboardOpen = false;
    if (host) host.remove();
    return;
  }
  const open = app.leaderboardOpen;
  const effort = leaderboardUsesEffort(app.leaderboardRows);
  const label = effort ? 'Leaderboard (Effort points)' : 'Leaderboard';
  if (!host) {
    host = app.el('div', { id: 'lbDock', class: 'lb-dock' });
    anchor.parentNode.insertBefore(host, anchor.nextSibling);
  }
  const toggle = app.el('button', {
    type: 'button',
    id: 'lbToggle',
    class: 'lb-toggle',
    'aria-expanded': open ? 'true' : 'false',
    'aria-controls': 'todoBoard',
    'aria-haspopup': 'true',
    'aria-label': label,
    onclick: e => {
      e.stopPropagation();
      if (app.leaderboardOpen) closeLeaderboard(false);
      else openLeaderboard(e.detail === 0);
    }
  }, label);
  const board = app.el('section', {
    class: 'todo-board',
    id: 'todoBoard',
    'aria-label': label,
    hidden: !open
  });
  const title = app.el('div', { class: 'todo-board-title lb-title-row', id: 'todoBoardTitle' });
  title.append(app.el('span', { text: label }));
  if (effort) {
    const tip = app.el('p', {
      class: 'lb-tip',
      id: 'lbTip',
      role: 'tooltip',
      text: 'Each correct answer is worth 1 plus the length of the longest chain of mastered prerequisites below that skill. Only the best attempt at each level of a skill counts. Placement checks earn nothing. Mastering a prerequisite later raises points from earlier quizzes.'
    });
    const info = app.el('button', {
      type: 'button',
      class: 'lb-info',
      id: 'lbInfo',
      'aria-label': 'How effort points work',
      'aria-describedby': 'lbTip'
    }, 'i');
    const showTip = on => { tip.classList.toggle('show', !!on); };
    info.addEventListener('focus', () => showTip(true));
    info.addEventListener('blur', () => showTip(false));
    info.addEventListener('mouseenter', () => showTip(true));
    info.addEventListener('mouseleave', () => showTip(false));
    title.append(info);
    board.append(title, tip);
  } else board.append(title);
  const list = app.el('ol', { class: 'todo-board-list' });
  app.leaderboardRows.slice(0, 5).forEach((row, i) => {
    const name = sanitizeUsername(row && row.username);
    if (usernameError(name)) return;
    const score = Math.max(0, Math.round(Number(effort ? row.effort_points : row.skills_completed) || 0));
    const link = app.el('a', { class: 'todo-board-link', href: publicProfileHref(name) });
    link.append(
      app.el('span', { class: 'todo-board-rank', text: String(i + 1) }),
      app.el('span', { class: 'todo-board-name', text: name }),
      app.el('span', { class: 'todo-board-score', text: String(score) })
    );
    link.setAttribute('aria-label', name + ', ' + score + (effort ? ' effort points' : ' skills completed'));
    list.append(app.el('li', {}, link));
  });
  if (!list.childNodes.length) board.append(app.el('p', { class: 'todo-board-empty', text: 'No public profiles yet.' }));
  else board.append(list);
  host.replaceChildren(app.el('div', { class: 'lb-pop' }, toggle, board));
}
async function loadLeaderboard() {
  const result = await fetchLeaderboard();
  app.leaderboardReady = true;
  if (!result.ok) {
    app.leaderboardRows = null;
    renderLeaderboard();
    return;
  }
  app.leaderboardRows = result.rows.slice(0, 5);
  renderLeaderboard();
}
function routeProfileName() {
  const path = location.pathname || '/';
  const match = path.match(/\/profile\/([^/]+)\/?$/);
  if (!match) return null;
  const seg = safeDecode(match[1]);
  if (!seg || seg.toLowerCase() === 'index.html') return null;
  return seg;
}
async function openRoutedProfile() {
  if (!profileStandalone()) return null;
  const gen = ++app.profileRouteGen;
  app.profileRouteInflight++;
  const run = (async () => {
    try {
      cleanProfileUrl();
      const segment = routeProfileName();
      let mode = 'edit';
      let publicName = null;
      if (segment) {
        const name = sanitizeUsername(segment);
        if (name === 'me') mode = 'edit';
        else if (name && !usernameError(name) && await usernameClaimsEditor(name)) mode = 'edit';
        else { mode = 'public'; publicName = segment; }
      } else {
        publicName = readRouteProfile();
        mode = publicName ? 'public' : 'edit';
      }
      if (gen !== app.profileRouteGen) return null;
      if (mode === 'edit') return await openProfileEditor(gen);
      return await openPublicProfile(publicName, gen);
    } finally {
      app.profileRouteInflight--;
    }
  })();
  app.latestProfileRoute = run;
  return run;
}

bindProfileNavigation();

app.cleanProfileUrl = cleanProfileUrl;
app.closeLeaderboard = closeLeaderboard;
app.closeProfilePage = closeProfilePage;
app.openProfileInPage = openProfileInPage;
app.createAgentCode = createAgentCode;
app.loadLeaderboard = loadLeaderboard;
app.loadOwnProfile = loadOwnProfile;
app.openRoutedProfile = openRoutedProfile;
app.ownProfilePath = ownProfilePath;
app.profileStandalone = profileStandalone;
app.publicProfileHref = publicProfileHref;
app.refreshAccountNudge = refreshAccountNudge;
app.refreshProfileStats = refreshProfileStats;
app.revokeAgentCode = revokeAgentCode;
app.saveProfile = saveProfile;
app.skillsCompleted = skillsCompleted;
app.syncEffortAttempt = syncEffortAttempt;
app.syncLocalEffort = syncLocalEffort;
app.syncProfileLink = syncProfileLink;
});
