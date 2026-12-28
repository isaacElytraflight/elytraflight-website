/**
 * Professor Ginkgo sapling builder.
 * A remote chat provider is used only when the page sets
 * `window.BLISS_GARDEN_CHAT_URL`. The live Skill Tree has no public
 * ChatGPT HTTP route (tutor calls a Supabase RPC), so the preview always
 * ships a deterministic catalog matcher that works offline and without a key.
 */

import { skillIdsUnderBox, uniqueKnownSkills } from './garden-catalog.js';

const STOP = {
  a: 1, an: 1, the: 1, and: 1, or: 1, of: 1, to: 1, for: 1, in: 1, on: 1,
  my: 1, i: 1, me: 1, want: 1, learn: 1, learning: 1, study: 1, studying: 1,
  class: 1, course: 1, path: 1, career: 1, with: 1, about: 1
};

/**
 * Split a learner sentence into lowercase tokens worth matching.
 * @param {string} text
 * @returns {string[]}
 */
export function queryTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+\- ]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok && !STOP[tok] && tok.length > 1);
}

/**
 * Score how well a haystack matches the query tokens.
 * @param {string} haystack
 * @param {string[]} tokens
 * @returns {number}
 */
export function tokenScore(haystack, tokens) {
  const hay = String(haystack || '').toLowerCase();
  let score = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (hay.indexOf(tokens[i]) !== -1) score += tokens[i].length > 4 ? 3 : 2;
  }
  return score;
}

/**
 * Deterministic sapling proposal from the real skill graph.
 * Matches course, textbook, and chapter titles first, then skill names.
 * @param {string} query
 * @param {object} catalog
 * @returns {{ title: string, skillIds: string[], reply: string, provider: string }}
 */
export function matchCatalogSapling(query, catalog) {
  const tokens = queryTokens(query);
  const boxes = catalog.boxes || [];
  let bestBox = null;
  let bestScore = 0;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    const label = [box.title, box.tab_title, box.id].join(' ');
    const score = tokenScore(label, tokens);
    if (score > bestScore) {
      bestScore = score;
      bestBox = box;
    }
  }

  const skillHits = [];
  const skills = catalog.skills || [];
  for (let i = 0; i < skills.length; i++) {
    const skill = skills[i];
    const score = tokenScore((skill.name || '') + ' ' + skill.id, tokens);
    if (score > 0) skillHits.push({ id: skill.id, score: score });
  }
  skillHits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  let skillIds = [];
  let title = 'Custom sapling';
  if (bestBox && bestScore > 0) {
    title = bestBox.title || bestBox.id;
    skillIds = uniqueKnownSkills(skillIdsUnderBox(bestBox, catalog.boxById), catalog.skillById);
  }
  for (let i = 0; i < skillHits.length && skillIds.length < 12; i++) {
    if (skillIds.indexOf(skillHits[i].id) === -1) skillIds.push(skillHits[i].id);
  }
  if (!skillIds.length) {
    const fallback = [];
    for (let i = 0; i < boxes.length && fallback.length < 8; i++) {
      const ids = skillIdsUnderBox(boxes[i], catalog.boxById);
      for (let j = 0; j < ids.length && fallback.length < 8; j++) fallback.push(ids[j]);
    }
    skillIds = uniqueKnownSkills(fallback, catalog.skillById);
    title = tokens.length ? 'Exploratory sapling' : 'Starter sapling';
  }
  if (!skillIds.length) {
    return {
      title: '',
      skillIds: [],
      reply: 'The skill catalog is unavailable, so I cannot shape a sapling yet.',
      provider: 'catalog'
    };
  }
  skillIds = skillIds.slice(0, 12);
  const reply = skillIds.length
    ? 'I matched that path to ' + skillIds.length + ' real skills and titled the sapling "' + title + '". Plant it in an open bed when you are ready.'
    : 'I could not find skills for that path yet. Try a course name such as a class title from the tree.';
  return {
    title: title,
    skillIds: skillIds,
    reply: reply,
    provider: 'catalog'
  };
}

/**
 * Ask an optional remote chat endpoint, then keep only catalog skill ids.
 * @param {string} query
 * @param {object} catalog
 * @param {string} url
 * @returns {Promise<object | null>}
 */
export async function proposeFromRemote(query, catalog, url) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: query })
  });
  if (!res.ok) return null;
  const body = await res.json();
  if (!body || typeof body !== 'object') return null;
  const skillIds = uniqueKnownSkills(body.skillIds, catalog.skillById).slice(0, 12);
  if (!skillIds.length) return null;
  const title = typeof body.title === 'string' && body.title.trim()
    ? body.title.trim().slice(0, 80)
    : 'Custom sapling';
  const reply = typeof body.reply === 'string' && body.reply.trim()
    ? body.reply.trim()
    : 'Here is a focused sapling from that conversation.';
  return { title: title, skillIds: skillIds, reply: reply, provider: 'remote' };
}

/**
 * Build a sapling proposal. Tries the remote provider when a URL is set,
 * then falls back to catalog matching so the greenhouse flow always finishes.
 * @param {string} query
 * @param {object} catalog
 * @returns {Promise<object>}
 */
export async function proposeSapling(query, catalog) {
  const url = typeof window !== 'undefined' ? window.BLISS_GARDEN_CHAT_URL : '';
  if (url) {
    try {
      const remote = await proposeFromRemote(query, catalog, url);
      if (remote) return remote;
    } catch (e) {
      /* Network or parse failure falls through to the catalog matcher. */
    }
  }
  return matchCatalogSapling(query, catalog);
}
