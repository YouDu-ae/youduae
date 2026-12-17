/**
 * The usual price of a category or of one service in it, published on the
 * category and service pages: what specialists asked for in their offers over
 * the last year, under the thresholds of priceHints.
 *
 * A service page shows only its own offers. Falling back to the whole category
 * would put, say, nanny and moving prices on a cleaning page.
 */
const { CATEGORY_LABELS } = require('../api-util/notifyListingPublished');
const { getPriceHintWithBasis } = require('../api-util/priceHints');

const CACHE_MAX_AGE_S = 60 * 60;

module.exports = (req, res) => {
  const category = String(req.query.category || '');
  const subcategory = req.query.subcategory ? String(req.query.subcategory) : null;

  if (!CATEGORY_LABELS[category]) {
    return res.status(400).json({ error: 'Unknown category' });
  }
  // Offer prices come from the database, which local development does not have
  if (!process.env.DATABASE_URL) {
    return res.json({ price: null });
  }

  return getPriceHintWithBasis({ category, subcategory })
    .then(hint => {
      const expectedBasis = subcategory ? 'subcategory' : 'category';
      const price =
        hint && hint.basis === expectedBasis
          ? {
              low: hint.low,
              high: hint.high,
              median: hint.median,
              offers: hint.offers,
              tasks: hint.tasks,
            }
          : null;
      res.set('Cache-Control', `public, max-age=${CACHE_MAX_AGE_S}`);
      res.json({ price });
    })
    .catch(error => {
      console.error('❌ Category prices failed:', error.message);
      res.json({ price: null });
    });
};
