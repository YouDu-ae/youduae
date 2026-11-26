/**
 * Single place where a user's public reputation is derived.
 *
 * ROLE MAPPING. YouDu inverts the usual Sharetribe vocabulary: the client who
 * posts a task owns the listing and is therefore the Sharetribe *provider*,
 * while the specialist who does the work is the Sharetribe *customer*. Getting
 * this backwards silently mixes up whose reviews are counted, so the exported
 * constants below should be used instead of raw strings.
 */

const { COMPLETED_OR_BEYOND } = require('./assignmentState');
const { getCompletedDeals } = require('./completedDeals');

// Which side of a transaction the user is being rated on.
const ROLE = {
  SPECIALIST: 'specialist', // Sharetribe customer — performs the work
  CLIENT: 'client', // Sharetribe provider — posts the task
};

// `ofCustomer` reviews are written by providers about the customer, so on YouDu
// they are the reviews a specialist earns. `ofProvider` reviews run the other
// way and belong to the client who posted the task.
const REVIEW_TYPE_BY_ROLE = {
  [ROLE.SPECIALIST]: 'ofCustomer',
  [ROLE.CLIENT]: 'ofProvider',
};

const ROLE_BY_REVIEW_TYPE = {
  ofCustomer: ROLE.SPECIALIST,
  ofProvider: ROLE.CLIENT,
};

// Transitions that mean the work was finished. Defined once in assignmentState
// so that reputation, platform statistics and the completion endpoint cannot
// drift apart on what "done" means.
const COMPLETED_TRANSITIONS = COMPLETED_OR_BEYOND;

/** Maps an incoming `role` query parameter onto a ROLE, defaulting to specialist. */
const parseRole = value => (value === ROLE.CLIENT ? ROLE.CLIENT : ROLE.SPECIALIST);

/**
 * Reads the verification flag from a user profile.
 *
 * Only the operator can set it, in `metadata` (see VERIFICATION_GUIDE.md):
 * `publicData` is written by the users themselves. The nested
 * `{ isVerified: true }` form comes from an early manual edit in Console. The
 * website reads the flag the same way (isVerifiedUser in src/util/userHelpers).
 */
const resolveIsVerified = profile => {
  const value = profile?.metadata?.isVerified;
  return value === true || value?.isVerified === true;
};

/**
 * Finished deals and public ratings of every user, per role, in one pass over
 * the completed deals.
 *
 * A review only ever exists on a completed deal, so the list holds all of them.
 * Each review counts for the side it was written about: without that, praise
 * earned as a client would inflate someone's standing as a specialist.
 */
const buildReputationIndex = ({ transactions, included }) => {
  const reviews = new Map(
    included.filter(item => item.type === 'review').map(item => [item.id.uuid, item])
  );
  const index = { [ROLE.SPECIALIST]: new Map(), [ROLE.CLIENT]: new Map() };
  const statsOf = (role, userId) => {
    if (!index[role].has(userId)) {
      index[role].set(userId, { completed: 0, ratingSum: 0, ratingCount: 0 });
    }
    return index[role].get(userId);
  };

  transactions.forEach(tx => {
    const parties = {
      [ROLE.SPECIALIST]: tx.relationships?.customer?.data?.id?.uuid,
      [ROLE.CLIENT]: tx.relationships?.provider?.data?.id?.uuid,
    };
    Object.entries(parties).forEach(([role, userId]) => {
      if (userId) statsOf(role, userId).completed += 1;
    });

    (tx.relationships?.reviews?.data || []).forEach(ref => {
      const { type, state, rating } = reviews.get(ref.id.uuid)?.attributes || {};
      const role = ROLE_BY_REVIEW_TYPE[type];
      if (!role || !parties[role] || state !== 'public' || !rating) return;
      const stats = statsOf(role, parties[role]);
      stats.ratingSum += rating;
      stats.ratingCount += 1;
    });
  });

  return index;
};

const indexes = new WeakMap();

const reputationIndexOf = deals => {
  if (!indexes.has(deals)) {
    indexes.set(deals, buildReputationIndex(deals));
  }
  return indexes.get(deals);
};

/**
 * Average rating, review count and finished tasks for one user in one role.
 *
 * @returns {Promise<{reviews: {count: number, averageRating: number}, completedCount: number}>}
 */
const fetchReputation = async (userId, role) => {
  const parsedRole = parseRole(role);

  try {
    const stats = reputationIndexOf(await getCompletedDeals())[parsedRole].get(userId);
    const count = stats?.ratingCount || 0;
    return {
      reviews: {
        count,
        averageRating: count > 0 ? Math.round((stats.ratingSum / count) * 10) / 10 : 0,
      },
      completedCount: stats?.completed || 0,
    };
  } catch (err) {
    console.error(`❌ Reputation lookup failed for ${userId} (${parsedRole}):`, err.message);
    return { reviews: { count: 0, averageRating: 0 }, completedCount: 0 };
  }
};

module.exports = {
  ROLE,
  REVIEW_TYPE_BY_ROLE,
  COMPLETED_TRANSITIONS,
  parseRole,
  resolveIsVerified,
  fetchReputation,
};
