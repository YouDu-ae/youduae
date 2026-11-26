const { handleError, serialize } = require('../api-util/sdk');
const { parseRole, fetchReputation } = require('../api-util/reputation');

/**
 * Public reputation for one user: average rating, review count and how many
 * tasks they completed.
 *
 * `role` selects which side of the marketplace to report on — `specialist`
 * (default) for someone doing the work, `client` for someone posting tasks. A
 * user active on both sides has separate standings, and mixing them is wrong in
 * both directions.
 *
 * Only published reviews and completed transaction counts are exposed, so the
 * response is the same for every caller. OfferList asks for one of these per
 * offer; they all come from the shared list of completed deals.
 */
module.exports = (req, res) => {
  const { userId } = req.query;
  const role = parseRole(req.query.role);

  if (!userId) {
    return res.status(400).json({ error: 'userId is required' }).end();
  }

  fetchReputation(userId, role)
    .then(({ reviews, completedCount }) => {
      const data = {
        userId,
        role,
        reviewCount: reviews.count,
        averageRating: reviews.averageRating,
        completedCount,
      };
      res
        .status(200)
        .set('Content-Type', 'application/transit+json')
        .send(serialize({ status: 200, statusText: 'OK', data }))
        .end();
    })
    .catch(e => {
      console.error('❌ user-reviews-stats error:', e?.status, e?.statusText || e?.message);
      handleError(res, e);
    });
};
