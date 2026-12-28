/**
 * Preview-only garden plot state. Lives under its own localStorage key and
 * never writes `skilltree.progress.v1`.
 */

export const GARDEN_KEY = 'skilltree.garden.preview.v1';
export const PLOT_COUNT = 6;

/**
 * Empty plot list used when nothing is stored yet.
 * @returns {{ id: string, sapling: null }[]}
 */
export function emptyPlots() {
  const plots = [];
  for (let i = 0; i < PLOT_COUNT; i++) {
    plots.push({ id: 'plot-' + (i + 1), sapling: null });
  }
  return plots;
}

/**
 * Normalize one stored sapling, dropping unknown shapes.
 * @param {unknown} raw
 * @returns {object | null}
 */
export function normalizeSapling(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const skillIds = Array.isArray(raw.skillIds)
    ? raw.skillIds.filter((id) => typeof id === 'string' && id)
    : [];
  if (!title || !skillIds.length) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : 'sapling-' + Date.now(),
    title: title.slice(0, 80),
    skillIds: skillIds.slice(0, 16),
    plantedAt: Number.isFinite(Number(raw.plantedAt)) ? Number(raw.plantedAt) : Date.now()
  };
}

/**
 * Normalize a stored garden record into a full plot list.
 * @param {unknown} raw
 * @returns {{ version: number, plots: object[], selectedPlotId: string | null }}
 */
export function normalizeGarden(raw) {
  const plots = emptyPlots();
  const stored = raw && typeof raw === 'object' && Array.isArray(raw.plots) ? raw.plots : [];
  for (let i = 0; i < plots.length; i++) {
    const row = stored[i];
    if (!row || typeof row !== 'object') continue;
    plots[i].sapling = normalizeSapling(row.sapling);
  }
  let selected = raw && typeof raw.selectedPlotId === 'string' ? raw.selectedPlotId : null;
  if (selected && !plots.some((plot) => plot.id === selected)) selected = null;
  return { version: 1, plots: plots, selectedPlotId: selected };
}

/**
 * Read garden state. A missing or unreadable record yields empty plots.
 * @returns {{ version: number, plots: object[], selectedPlotId: string | null }}
 */
export function loadGardenState() {
  try {
    return normalizeGarden(JSON.parse(localStorage.getItem(GARDEN_KEY) || 'null'));
  } catch (e) {
    return normalizeGarden(null);
  }
}

/**
 * Persist garden state. A failed write keeps the in-memory record for this visit.
 * @param {object} state
 * @returns {boolean} true when localStorage accepted the write
 */
export function saveGardenState(state) {
  const clean = normalizeGarden(state);
  try {
    localStorage.setItem(GARDEN_KEY, JSON.stringify(clean));
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * First plot with no sapling, or null when the garden is full.
 * @param {object} state
 * @returns {object | null}
 */
export function firstEmptyPlot(state) {
  const plots = state && Array.isArray(state.plots) ? state.plots : [];
  for (let i = 0; i < plots.length; i++) {
    if (!plots[i].sapling) return plots[i];
  }
  return null;
}

/**
 * Plant a sapling into a plot, replacing whatever was there.
 * @param {object} state
 * @param {string} plotId
 * @param {object} sapling
 * @returns {object} next state
 */
export function plantSapling(state, plotId, sapling) {
  const next = normalizeGarden(state);
  const planted = normalizeSapling(sapling);
  for (let i = 0; i < next.plots.length; i++) {
    if (next.plots[i].id === plotId) {
      next.plots[i].sapling = planted;
      next.selectedPlotId = plotId;
      break;
    }
  }
  return next;
}
