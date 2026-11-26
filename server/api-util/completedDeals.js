/**
 * Every completed deal on the marketplace, with its task, both parties and
 * reviews, read once and shared.
 *
 * Ratings, review counts and finished-task counts used to cost two Sharetribe
 * queries per specialist on every card, profile and offer, and the landing and
 * wizard statistics each scanned the deals on their own. Sharetribe bills
 * every request since December 2026, so they all read this list instead.
 *
 * The list keeps for half an hour, and the event poller marks it out of date as
 * soon as a deal is completed or reviewed. An out-of-date list is still served
 * while the next one loads, so only the first read after a restart waits.
 */

const sharetribeIntegrationSdk = require('sharetribe-flex-integration-sdk');
const { queryAllPages } = require('./paginate');
const { COMPLETED_OR_BEYOND } = require('./assignmentState');

const MAX_AGE_MS = 30 * 60 * 1000;

// A failed reload is not retried on every request while Sharetribe is down.
const RETRY_AFTER_MS = 60 * 1000;

// Pages are read one at a time; this covers 5 000 deals.
const MAX_PAGES = 50;

// What the readers need between them: the parties and reviews for reputation,
// the task's title, place and category for the statistics, the specialist's
// avatar and the review's author for the task of the month and the landing.
// Sharetribe returns only the relationships asked for: without `customer`,
// ratings and the area statistics would find no specialist on any deal.
const QUERY = {
  lastTransitions: COMPLETED_OR_BEYOND,
  include: [
    'listing',
    'customer',
    'customer.profileImage',
    'provider',
    'reviews',
    'reviews.author',
  ],
  'fields.listing': ['title', 'geolocation', 'publicData'],
  'fields.image': ['variants.square-small'],
};

let integrationSdk = null;

const getIntegrationSdk = () => {
  const clientId = process.env.INTEGRATION_API_CLIENT_ID;
  const clientSecret = process.env.INTEGRATION_API_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('Integration API credentials not configured');
  }
  if (!integrationSdk) {
    integrationSdk = sharetribeIntegrationSdk.createInstance({ clientId, clientSecret });
  }
  return integrationSdk;
};

const loadDeals = async () => {
  const sdk = getIntegrationSdk();
  const { items, included } = await queryAllPages(
    ({ page, perPage }) => sdk.transactions.query({ ...QUERY, page, perPage }),
    { maxPages: MAX_PAGES }
  );

  // A deal completed while the pages are read shifts the rest by one, so the
  // same deal can come back on two pages.
  const transactions = [...new Map(items.map(tx => [tx.id.uuid, tx])).values()];

  console.log(`📦 [Completed deals] ${transactions.length} loaded`);
  return { transactions, included };
};

let changes = 0;
let current = null; // { deals, loadedAt, changes }
let loading = null;
let retryAt = 0;

const reload = () => {
  if (!loading) {
    const seen = changes;
    loading = loadDeals()
      .then(deals => {
        current = { deals, loadedAt: Date.now(), changes: seen };
        return deals;
      })
      .catch(error => {
        retryAt = Date.now() + RETRY_AFTER_MS;
        throw error;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
};

const isOutdated = () => current.changes !== changes || Date.now() - current.loadedAt > MAX_AGE_MS;

/**
 * @returns {Promise<{transactions: Array, included: Array}>} completed deals,
 *   newest first, with listing, customer (and profile image), provider,
 *   reviews and review authors in `included`.
 */
const getCompletedDeals = () => {
  if (!current) {
    return reload();
  }
  if (isOutdated() && Date.now() >= retryAt) {
    reload().catch(error =>
      console.warn('⚠️ [Completed deals] reload failed, serving the previous list:', error.message)
    );
  }
  return Promise.resolve(current.deals);
};

/** Called by the event poller when a deal is completed or reviewed. */
const markCompletedDealsChanged = () => {
  changes += 1;
};

module.exports = { getCompletedDeals, markCompletedDealsChanged };
