/**
 * The usual price range for a kind of task — see api-util/priceHints.js.
 *
 * A null hint is a normal answer, not an error: the category does not have
 * enough offers yet, and the wizard then says nothing about the price.
 */
const { getPriceHint } = require('../api-util/priceHints');

const CACHE_MAX_AGE_S = 30 * 60;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const validId = value => (typeof value === 'string' && ID_PATTERN.test(value) ? value : null);

module.exports = (req, res) => {
  const category = validId(req.query.category);
  if (!category) {
    return res.status(400).json({ error: 'category is required' });
  }

  return getPriceHint({ category, subcategory: validId(req.query.subcategory) })
    .then(hint => {
      res.set('Cache-Control', `public, max-age=${CACHE_MAX_AGE_S}`);
      res.status(200).json({ hint });
    })
    .catch(error => {
      console.error('❌ Price hint failed:', error?.message);
      res.status(500).json({ error: 'Query failed' });
    });
};
