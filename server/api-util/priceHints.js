/**
 * What specialists usually ask for a kind of task: the price hint in the task
 * wizard, on the author's task page, and the reminder about tasks priced below it.
 *
 * Built from specialists' offers, not from budgets. A budget is what an author
 * hoped to pay; an offer is what somebody was ready to do the job for.
 *
 * THRESHOLD. A range is published only from at least ten offers on five tasks
 * by three different specialists. Below that one specialist's pricing or one
 * unusual task would set the "usual" price, so the hint stays silent instead.
 * A subcategory without enough offers of its own falls back to its category.
 *
 * The recommended price is the lower quartile of offers: three specialists in
 * four ask at least that much, so a budget below it is one most of them pass
 * over. It stays a recommendation; the author may keep a lower price.
 */
const db = require('../db');

const MIN_OFFERS = 10;
const MIN_TASKS = 5;
const MIN_SPECIALISTS = 3;

// The query takes about 100 ms and offers accumulate over days.
const CACHE_TTL_MS = 60 * 60 * 1000;

/** 487 → 500, 1 075 → 1 100: a hint reads as advice, not as a computed figure. */
const niceRound = value => {
  const step = value < 100 ? 10 : value < 1000 ? 50 : value < 10000 ? 100 : 500;
  return Math.max(step, Math.round(value / step) * step);
};

const isPublishable = row =>
  !!row && row.offers >= MIN_OFFERS && row.tasks >= MIN_TASKS && row.specialists >= MIN_SPECIALISTS;

const hintOf = (row, basis) => {
  const low = niceRound(row.p25);
  const high = Math.max(low, niceRound(row.p75));
  return {
    low,
    high,
    recommended: low,
    median: Math.min(high, Math.max(low, niceRound(row.p50))),
    basis,
    currency: 'AED',
  };
};

/**
 * @param {Array} rows from db.getOfferPriceStats
 * @param {{ category: string, subcategory?: string|null }} task
 * @returns {{ low: number, high: number, recommended: number, median: number,
 *   basis: 'subcategory'|'category', currency: 'AED' }|null}
 */
const hintFromStats = (rows, { category, subcategory }) => {
  if (!category) return null;

  const own = subcategory
    ? rows.find(
        row =>
          row.level === 'subcategory' && row.category === category && row.subcategory === subcategory
      )
    : null;
  if (isPublishable(own)) return hintOf(own, 'subcategory');

  const parent = rows.find(row => row.level === 'category' && row.category === category);
  return isPublishable(parent) ? hintOf(parent, 'category') : null;
};

let cached = null;
let loading = null;

const loadStats = () => {
  if (!loading) {
    loading = db
      .getOfferPriceStats()
      .then(rows => {
        cached = { rows, loadedAt: Date.now() };
        return rows;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
};

const currentStats = () => {
  if (!cached) return loadStats();
  if (Date.now() - cached.loadedAt >= CACHE_TTL_MS) {
    // Old numbers are still good numbers: answer with them, refresh behind.
    loadStats().catch(error => console.error('❌ Price stats refresh failed:', error.message));
  }
  return Promise.resolve(cached.rows);
};

const getPriceHint = async task => hintFromStats(await currentStats(), task);

/** The hint together with the offers, tasks and specialists it rests on. */
const getPriceHintWithBasis = async task => {
  const rows = await currentStats();
  const hint = hintFromStats(rows, task);
  if (!hint) return null;

  const row = rows.find(
    candidate =>
      candidate.level === hint.basis &&
      candidate.category === task.category &&
      (hint.basis === 'category' || candidate.subcategory === task.subcategory)
  );
  return { ...hint, offers: row.offers, tasks: row.tasks, specialists: row.specialists };
};

const resetPriceHintCache = () => {
  cached = null;
  loading = null;
};

/** "500–1 100 AED", or "около 500 AED" when the range collapses to one price. */
const formatAed = amount => `${Number(amount).toLocaleString('ru-RU')} AED`;
const formatRange = ({ low, high }) =>
  low === high
    ? `около ${formatAed(low)}`
    : `${Number(low).toLocaleString('ru-RU')}–${formatAed(high)}`;

module.exports = {
  getPriceHint,
  getPriceHintWithBasis,
  hintFromStats,
  niceRound,
  formatAed,
  formatRange,
  resetPriceHintCache,
  MIN_OFFERS,
  MIN_TASKS,
  MIN_SPECIALISTS,
};
