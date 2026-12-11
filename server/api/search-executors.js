const sharetribeIntegrationSdk = require('sharetribe-flex-integration-sdk');
const { createCache } = require('../api-util/cache');
const { queryAllPages } = require('../api-util/paginate');
const { ROLE, resolveIsVerified, fetchReputation } = require('../api-util/reputation');

const CACHE_TTL_MS = 5 * 60 * 1000;

const executorsCache = createCache({ ttlMs: CACHE_TTL_MS });

// Every category is cut from the same list of users, so it is read once for all.
const usersCache = createCache({ ttlMs: CACHE_TTL_MS, maxEntries: 1 });

let integrationSdkInstance = null;

const getIntegrationSdk = () => {
  if (!integrationSdkInstance) {
    integrationSdkInstance = sharetribeIntegrationSdk.createInstance({
      clientId: process.env.INTEGRATION_API_CLIENT_ID,
      clientSecret: process.env.INTEGRATION_API_CLIENT_SECRET,
    });
  }
  return integrationSdkInstance;
};

/**
 * Ranking order: verified with reviews, then verified only, then reviewed only,
 * then by rating, and finally newest first.
 */
const compareExecutors = (a, b) => {
  const aVerified = a.isVerified;
  const bVerified = b.isVerified;
  const aHasReviews = a.reviews.count > 0;
  const bHasReviews = b.reviews.count > 0;

  const aBoth = aVerified && aHasReviews;
  const bBoth = bVerified && bHasReviews;

  if (aBoth && !bBoth) return -1;
  if (!aBoth && bBoth) return 1;

  if (aBoth && bBoth) {
    if (b.reviews.averageRating !== a.reviews.averageRating) {
      return b.reviews.averageRating - a.reviews.averageRating;
    }
    if (b.reviews.count !== a.reviews.count) {
      return b.reviews.count - a.reviews.count;
    }
  }

  const aVerifiedOnly = aVerified && !aHasReviews;
  const bVerifiedOnly = bVerified && !bHasReviews;

  if (aVerifiedOnly && !bVerifiedOnly) return -1;
  if (!aVerifiedOnly && bVerifiedOnly) return 1;

  const aReviewsOnly = !aVerified && aHasReviews;
  const bReviewsOnly = !bVerified && bHasReviews;

  if (aReviewsOnly && !bReviewsOnly) return -1;
  if (!aReviewsOnly && bReviewsOnly) return 1;

  if (aReviewsOnly && bReviewsOnly) {
    if (b.reviews.averageRating !== a.reviews.averageRating) {
      return b.reviews.averageRating - a.reviews.averageRating;
    }
    if (b.reviews.count !== a.reviews.count) {
      return b.reviews.count - a.reviews.count;
    }
  }

  if (b.reviews.averageRating !== a.reviews.averageRating) {
    return b.reviews.averageRating - a.reviews.averageRating;
  }

  return new Date(b.createdAt) - new Date(a.createdAt);
};

const buildExecutor = async ({ user, included }) => {
  const profileImage = included.find(
    item =>
      item.type === 'image' &&
      item.id.uuid === user.relationships?.profileImage?.data?.id?.uuid
  );

  // Everyone listed here is rated as a specialist, which in Sharetribe terms is
  // the customer side of the transaction.
  const { reviews, completedCount: completedTasksCount } = await fetchReputation(
    user.id.uuid,
    ROLE.SPECIALIST
  );

  return {
    id: user.id.uuid,
    displayName: user.attributes.profile.displayName,
    abbreviatedName: user.attributes.profile.abbreviatedName,
    bio: user.attributes.profile.bio || '',
    publicData: user.attributes.profile.publicData || {},
    metadata: user.attributes.profile.metadata || {},
    isVerified: resolveIsVerified(user.attributes.profile),
    createdAt: user.attributes.createdAt,
    profileImage,
    reviews,
    completedTasks: completedTasksCount,
  };
};

const loadUsers = () =>
  queryAllPages(({ page, perPage }) =>
    getIntegrationSdk().users.query({ include: ['profileImage'], page, perPage })
  );

const fetchExecutors = async category => {
  const { items: users, included } = await usersCache.get('all', loadUsers);

  const filteredUsers = users.filter(user => {
    if (user.attributes?.banned || user.attributes?.deleted) return false;
    const serviceCategories = user.attributes?.profile?.publicData?.serviceCategories;
    return Array.isArray(serviceCategories) && serviceCategories.includes(category);
  });

  const executors = await Promise.all(filteredUsers.map(user => buildExecutor({ user, included })));

  const sortedExecutors = executors.sort(compareExecutors);

  console.log(
    `🔍 Executors for "${category}": ${sortedExecutors.length} of ${users.length} users (cache miss)`
  );

  return {
    data: sortedExecutors,
    meta: {
      totalCount: sortedExecutors.length,
      category,
    },
  };
};

/** Specialists of a category, best first, as the site's catalog shows them. */
const getExecutors = category => executorsCache.get(category, () => fetchExecutors(category));

// The privacy policy lets AI recommend a specialist only after a separate
// consent, kept in privateData (see src/util/aiRecommendationsConsent.js).
const hasAiRecommendationsConsent = user =>
  user.attributes?.profile?.privateData?.aiRecommendationsConsent?.granted === true;

/** The same list in the same order, limited to the specialists an AI may recommend. */
const getRecommendableExecutors = async category => {
  const { data, meta } = await getExecutors(category);
  const { items: users } = await usersCache.get('all', loadUsers);
  const consenting = new Set(users.filter(hasAiRecommendationsConsent).map(user => user.id.uuid));
  const recommendable = data.filter(executor => consenting.has(executor.id));
  return { data: recommendable, meta: { ...meta, totalCount: recommendable.length } };
};

module.exports = (req, res) => {
  const { category } = req.query;

  if (!category) {
    return res.status(400).json({ error: 'Category parameter is required' });
  }

  if (!process.env.INTEGRATION_API_CLIENT_ID || !process.env.INTEGRATION_API_CLIENT_SECRET) {
    return res.status(500).json({ error: 'Integration API credentials not configured' });
  }

  getExecutors(category)
    .then(payload => {
      res.set('Cache-Control', `public, max-age=${CACHE_TTL_MS / 1000}`);
      res.status(200).json(payload);
    })
    .catch(err => {
      const status = err?.status || err?.statusCode;
      const data = err?.data || err?.response?.data;

      console.error('❌ Executor search failed:', {
        message: err?.message,
        status,
        apiErrors: data?.errors || data,
      });

      res.status(500).json({
        error: 'Query failed',
        details: err?.message,
        status,
      });
    });
};

module.exports.getExecutors = getExecutors;
module.exports.getRecommendableExecutors = getRecommendableExecutors;
