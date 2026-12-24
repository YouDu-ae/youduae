/**
 * How many specialists have a pending offer on a task.
 *
 * A specialist cannot see other people's transactions through the Marketplace
 * API, so the count comes from the Integration API. The answer is only the
 * number: no names, prices or comments.
 *
 * offerCount is every pending offer. otherOfferCount leaves out the caller's
 * own pending offer, which is what the task chat shows.
 */

const sharetribeIntegrationSdk = require('sharetribe-flex-integration-sdk');

const PENDING_TRANSITION = 'transition/inquire';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let integrationSdkInstance = null;

const getIntegrationSdk = (clientId, clientSecret) => {
  if (!integrationSdkInstance) {
    integrationSdkInstance = sharetribeIntegrationSdk.createInstance({ clientId, clientSecret });
  }
  return integrationSdkInstance;
};

const asUuid = idLike => {
  if (!idLike) return null;
  if (typeof idLike === 'string') return idLike;
  return idLike.uuid || null;
};

module.exports = async (req, res) => {
  const listingId = typeof req.query.listingId === 'string' ? req.query.listingId : '';
  if (!UUID.test(listingId)) {
    return res.status(400).json({ error: 'listingId is required' });
  }

  const clientId = process.env.INTEGRATION_API_CLIENT_ID;
  const clientSecret = process.env.INTEGRATION_API_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return res.status(500).json({ error: 'Integration API is not configured' });
  }

  try {
    const integrationSdk = getIntegrationSdk(clientId, clientSecret);
    const pendingResponse = await integrationSdk.transactions.query({
      listingId,
      lastTransitions: [PENDING_TRANSITION],
      include: ['customer'],
      perPage: 100,
    });

    const offerCount = pendingResponse.data.meta?.totalItems || 0;
    const ownPending = (pendingResponse.data.data || []).some(
      tx => asUuid(tx.relationships?.customer?.data?.id) === req.authUserId
    );
    const otherOfferCount = ownPending ? Math.max(0, offerCount - 1) : offerCount;

    return res.status(200).json({ offerCount, otherOfferCount });
  } catch (err) {
    console.error('listing-offer-count:', err.message);
    return res.status(500).json({ error: 'Failed to load offer count' });
  }
};
