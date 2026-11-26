const { getCompletedDeals } = require('../api-util/completedDeals');

module.exports = (req, res) => {
  const { userId } = req.query;

  if (!userId) {
    res.status(400).json({ error: 'Missing userId parameter' });
    return;
  }

  if (!process.env.INTEGRATION_API_CLIENT_ID || !process.env.INTEGRATION_API_CLIENT_SECRET) {
    console.error('❌ Integration API credentials missing');
    res.status(500).json({ error: 'Integration API not configured' });
    return;
  }

  // The user can appear on either side of a deal, so both roles are listed.
  getCompletedDeals()
    .then(({ transactions, included }) => {
      const partyOf = (tx, role) => tx.relationships?.[role]?.data?.id?.uuid;
      const asCustomer = transactions.filter(tx => partyOf(tx, 'customer') === userId);
      const asProvider = transactions.filter(tx => partyOf(tx, 'provider') === userId);
      const filteredTransactions = [...asCustomer, ...asProvider];

      const completedWorks = filteredTransactions.map(tx => {
        const listingRef = tx.relationships?.listing?.data;
        const listing = listingRef
          ? included.find(item => item.id.uuid === listingRef.id.uuid && item.type === 'listing')
          : null;

        // Extract price from protectedData (for inquiry process)
        const protectedData = tx.attributes.protectedData || {};
        const offerPrice = protectedData.offer?.price;
        const offerCurrency = protectedData.offer?.currency || 'AED';

        return {
          transactionId: tx.id.uuid,
          listingId: listing?.id?.uuid,
          listingTitle: listing?.attributes?.title || 'Unnamed task',
          category: listing?.attributes?.publicData?.category,
          completedAt: tx.attributes.lastTransitionedAt || tx.attributes.createdAt,
          state: tx.attributes.lastTransition,
          price: offerPrice,
          currency: offerCurrency,
        };
      });

      console.log(
        `✅ Completed transactions for ${userId}: ${completedWorks.length} (as specialist ${asCustomer.length}, as client ${asProvider.length})`
      );

      res.status(200).json({
        completedWorks,
        total: completedWorks.length,
      });
    })
    .catch(err => {
      const status = err?.status || err?.statusCode;
      const data = err?.data || err?.response?.data;
      const apiErrors = data?.errors || data;

      console.error('❌ Query error:', {
        message: err?.message,
        status,
        apiErrors,
      });

      res.status(500).json({
        error: 'Query failed',
        details: err?.message,
        status,
        apiErrors,
      });
    });
};
