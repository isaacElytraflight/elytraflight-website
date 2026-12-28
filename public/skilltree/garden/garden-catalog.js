/**
 * Load the Skill Tree catalog and read learner progress without writing it.
 * Garden pages fetch the same hashed manifest files as the live tree.
 */

const PROGRESS_KEY = 'skilltree.progress.v1';
const CATALOG_BASE = '/skilltree/';

/**
 * Clamp a stored skill tier into the live 0..4 range.
 * @param {unknown} value
 * @returns {number}
 */
export function clampTier(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(4, Math.round(n)));
}

/**
 * Read `skilltree.progress.v1` and return a skills map. Never writes storage.
 * @returns {{ skills: Record<string, { tier: number }>, raw: object | null }}
 */
export function readLearnerProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
    if (!raw || typeof raw !== 'object' || !raw.skills || typeof raw.skills !== 'object') {
      return { skills: {}, raw: null };
    }
    const skills = {};
    for (const id of Object.keys(raw.skills)) {
      const row = raw.skills[id];
      skills[id] = { tier: clampTier(row && row.tier) };
    }
    return { skills: skills, raw: raw };
  } catch (e) {
    return { skills: {}, raw: null };
  }
}

/**
 * Collect every skill id listed on a box or nested under its children.
 * @param {object} box
 * @param {Record<string, object>} boxById
 * @param {Set<string>} [seen]
 * @returns {string[]}
 */
export function skillIdsUnderBox(box, boxById, seen) {
  const visited = seen || new Set();
  if (!box || visited.has(box.id)) return [];
  visited.add(box.id);
  const ids = [];
  const listed = Array.isArray(box.skills) ? box.skills : [];
  for (let i = 0; i < listed.length; i++) ids.push(listed[i]);
  const children = Array.isArray(box.children) ? box.children : [];
  for (let i = 0; i < children.length; i++) {
    const child = boxById[children[i]];
    const nested = skillIdsUnderBox(child, boxById, visited);
    for (let j = 0; j < nested.length; j++) ids.push(nested[j]);
  }
  return ids;
}

/**
 * Build lookup maps from the served skills and collections payloads.
 * @param {object} skillsPayload
 * @param {object} collectionsPayload
 * @returns {object}
 */
export function indexCatalog(skillsPayload, collectionsPayload) {
  const skillList = Array.isArray(skillsPayload && skillsPayload.skills)
    ? skillsPayload.skills
    : [];
  const boxes = Array.isArray(collectionsPayload && collectionsPayload.boxes)
    ? collectionsPayload.boxes
    : [];
  const skillById = {};
  for (let i = 0; i < skillList.length; i++) {
    const skill = skillList[i];
    if (skill && skill.id) skillById[skill.id] = skill;
  }
  const boxById = {};
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (box && box.id) boxById[box.id] = box;
  }
  return {
    skills: skillList,
    boxes: boxes,
    skillById: skillById,
    boxById: boxById
  };
}

/**
 * Fetch manifest.json, then the hashed skills and collections files.
 * @returns {Promise<object>}
 */
export async function loadCatalog() {
  const manifestRes = await fetch(CATALOG_BASE + 'manifest.json', { cache: 'no-cache' });
  if (!manifestRes.ok) throw new Error('manifest ' + manifestRes.status);
  const manifest = await manifestRes.json();
  const skillsFile = manifest && manifest.skills && manifest.skills.file;
  const collectionsFile = manifest && manifest.collections && manifest.collections.file;
  if (!skillsFile || !collectionsFile) throw new Error('manifest missing catalog files');
  const pair = await Promise.all([
    fetch(CATALOG_BASE + skillsFile, { cache: 'no-cache' }),
    fetch(CATALOG_BASE + collectionsFile, { cache: 'no-cache' })
  ]);
  if (!pair[0].ok) throw new Error('skills ' + pair[0].status);
  if (!pair[1].ok) throw new Error('collections ' + pair[1].status);
  const skillsPayload = await pair[0].json();
  const collectionsPayload = await pair[1].json();
  return indexCatalog(skillsPayload, collectionsPayload);
}

/**
 * Mastery summary for a focused skill list, using live progress tiers.
 * Growth stage is 0..4 from the mean tier so a sapling can gain height as
 * the learner actually masters those skills.
 * @param {string[]} skillIds
 * @param {Record<string, { tier: number }>} progressSkills
 * @param {Record<string, object>} skillById
 * @returns {object}
 */
export function masteryBreakdown(skillIds, progressSkills, skillById) {
  const ids = Array.isArray(skillIds) ? skillIds : [];
  const rows = [];
  let tierSum = 0;
  let mastered = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const skill = skillById[id];
    const tier = progressSkills[id] ? clampTier(progressSkills[id].tier) : 0;
    tierSum += tier;
    if (tier >= 4) mastered += 1;
    rows.push({
      id: id,
      name: skill && skill.name ? skill.name : id,
      tier: tier
    });
  }
  const count = rows.length;
  const mean = count ? tierSum / count : 0;
  const stage = count ? Math.max(0, Math.min(4, Math.round(mean))) : 0;
  return {
    count: count,
    mastered: mastered,
    meanTier: mean,
    stage: stage,
    rows: rows
  };
}

/**
 * Starter saplings drawn from the first course and textbook boxes that
 * actually list skills. Used to fill empty preview plots on first visit.
 * @param {object} catalog
 * @returns {{ title: string, skillIds: string[], source: string }[]}
 */
export function starterSaplings(catalog) {
  const starters = [];
  const boxes = catalog.boxes || [];
  for (let i = 0; i < boxes.length && starters.length < 2; i++) {
    const box = boxes[i];
    if (!box || (box.kind !== 'course' && box.kind !== 'textbook')) continue;
    const ids = uniqueKnownSkills(skillIdsUnderBox(box, catalog.boxById), catalog.skillById).slice(0, 10);
    if (!ids.length) continue;
    starters.push({
      title: box.title || box.id,
      skillIds: ids,
      source: box.id
    });
  }
  return starters;
}

/**
 * Keep skill ids that exist in the catalog, preserving order and dropping repeats.
 * @param {string[]} ids
 * @param {Record<string, object>} skillById
 * @returns {string[]}
 */
export function uniqueKnownSkills(ids, skillById) {
  const out = [];
  const seen = new Set();
  const list = Array.isArray(ids) ? ids : [];
  for (let i = 0; i < list.length; i++) {
    const id = list[i];
    if (!id || seen.has(id) || !skillById[id]) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
