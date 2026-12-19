/**
 * Saves a specialist's categories, «О себе» and portfolio: the part of the
 * profile the catalog of specialists reads (search-executors).
 *
 * A specialist keeps at least one of the site's categories, so the catalog can
 * find him and YouDu Pro can open its main tabs. Sharetribe accepts any public
 * data, so the categories are checked here against the same ids the site
 * offers. Portfolio photos must be Sharetribe images: moderation approves them
 * by that address (api-util/portfolio).
 *
 * Body: { serviceCategories: string[], subcategories?: Record<string, string[]>, bio?, portfolio? }
 */

const { getSdk, handleError } = require('../api-util/sdk');
const { hasBearerToken, userSdkFromBearer } = require('../api-util/mobileSdk');
const { SERVICE_CATEGORIES } = require('../../src/config/serviceCategories');

const SPECIALIZATIONS = new Map(
  SERVICE_CATEGORIES.map(({ id, subcategories }) => [id, new Set(subcategories.map(sub => sub.id))])
);
// Sharetribe's limit for profile.bio
const MAX_BIO_LENGTH = 5000;
// The site's PortfolioUploader allows as many
const MAX_PORTFOLIO_PHOTOS = 5;
const IMAGE_URL_PREFIX = 'https://sharetribe.imgix.net/';

const invalid = (error, message) => ({ error, message });

/** The fields to save, or { error, message } for the first one that is wrong. */
const readProfile = body => {
  const { serviceCategories, subcategories, bio, portfolio } = body || {};

  const categories = Array.isArray(serviceCategories)
    ? [...new Set(serviceCategories.filter(id => SPECIALIZATIONS.has(id)))]
    : [];
  if (categories.length === 0) {
    return invalid('category_required', 'Выберите хотя бы одну категорию');
  }

  // The website's publicData.subcategories field is text. Omission by an older
  // app must not erase a selection; an explicit empty selection clears it.
  let serialized;
  if (subcategories !== undefined) {
    if (!subcategories || typeof subcategories !== 'object' || Array.isArray(subcategories)) {
      return invalid('invalid_subcategories', 'Проверьте выбранные подкатегории');
    }
    const selected = {};
    for (const [parent, ids] of Object.entries(subcategories)) {
      const allowed = SPECIALIZATIONS.get(parent);
      if (
        !categories.includes(parent) ||
        !allowed ||
        !Array.isArray(ids) ||
        ids.some(id => !allowed.has(id))
      ) {
        return invalid('invalid_subcategories', 'Подкатегория не соответствует выбранной категории');
      }
      if (ids.length) selected[parent] = [...new Set(ids)];
    }
    serialized = Object.keys(selected).length ? JSON.stringify(selected) : null;
  }

  if (bio !== undefined && (typeof bio !== 'string' || bio.length > MAX_BIO_LENGTH)) {
    return invalid('invalid_bio', `Текст «О себе» — не длиннее ${MAX_BIO_LENGTH} символов`);
  }

  let photos;
  if (portfolio !== undefined) {
    const valid =
      Array.isArray(portfolio) &&
      portfolio.length <= MAX_PORTFOLIO_PHOTOS &&
      portfolio.every(
        item =>
          !!item &&
          typeof item.imageUrl === 'string' &&
          item.imageUrl.startsWith(IMAGE_URL_PREFIX) &&
          (item.imageId === undefined || typeof item.imageId === 'string')
      );
    if (!valid) {
      return invalid(
        'invalid_portfolio',
        `В портфолио до ${MAX_PORTFOLIO_PHOTOS} загруженных фото`
      );
    }
    photos = portfolio.map(({ imageId, imageUrl, status }) => ({
      ...(imageId ? { imageId } : {}),
      imageUrl,
      ...(typeof status === 'string' ? { status } : {}),
    }));
  }

  return {
    profile: {
      ...(bio !== undefined ? { bio } : {}),
      publicData: {
        serviceCategories: categories,
        ...(serialized !== undefined ? { subcategories: serialized } : {}),
        ...(photos ? { portfolio: photos } : {}),
      },
    },
  };
};

module.exports = async (req, res) => {
  let sdk;
  let userType;
  try {
    sdk = hasBearerToken(req) ? userSdkFromBearer(req) : getSdk(req, res);
    const me = await sdk.currentUser.show();
    userType = me.data.data.attributes.profile.publicData?.userType;
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  // Task authors are not listed among specialists
  if (userType !== 'customer') {
    return res.status(403).json({ error: 'not_a_specialist' });
  }

  const { profile, error, message } = readProfile(req.body);
  if (error) {
    return res.status(400).json({ error, message });
  }

  try {
    await sdk.currentUser.updateProfile(profile);
    const { serviceCategories, subcategories } = profile.publicData;
    return res.status(200).json({
      serviceCategories,
      ...(subcategories !== undefined ? { subcategories } : {}),
    });
  } catch (e) {
    return handleError(res, e);
  }
};

module.exports.readProfile = readProfile;
