/**
 * API endpoint to fetch platform-wide statistics:
 * - Total completed tasks (transactions in 'complete' state)
 * - Total transaction value in AED
 */

const { handleError } = require('../api-util/sdk');
const { getCompletedDeals } = require('../api-util/completedDeals');
const { transactionValueAED } = require('../api-util/transactionValue');

const INTEGRATION_CLIENT_ID = process.env.INTEGRATION_API_CLIENT_ID;
const INTEGRATION_CLIENT_SECRET = process.env.INTEGRATION_API_CLIENT_SECRET;

// Marketing counters on a public page: minutes of staleness are harmless.
const CACHE_MAX_AGE_S = 15 * 60;

module.exports = (req, res) => {
  if (!INTEGRATION_CLIENT_ID || !INTEGRATION_CLIENT_SECRET) {
    console.error('❌ [Platform Stats] Integration API credentials are missing');
    return res.status(500).json({
      error: 'Integration API credentials not configured',
      data: {
        totalCompletedTasks: 0,
        totalSumAED: 0,
      },
    });
  }

  // The deals are read with the completed-transition filter, so the count
  // cannot drift from what the reputation figures report.
  getCompletedDeals()
    .then(({ transactions }) => {
      const totalSumAED = transactions.reduce((sum, tx) => sum + transactionValueAED(tx), 0);
      res.set('Cache-Control', `public, max-age=${CACHE_MAX_AGE_S}`);
      res.status(200).send({
        data: {
          totalCompletedTasks: transactions.length,
          totalSumAED,
        },
      });
    })
    .catch(e => {
      console.error('❌ [Platform Stats] Error:', e);
      handleError(res, e);
    });
};
