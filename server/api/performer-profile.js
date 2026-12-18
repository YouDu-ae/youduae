/**
 * Saves a specialist's categories, «О себе» and portfolio: the part of the
 * profile the catalog of specialists reads (search-executors).
 *
 * A specialist keeps at least one of the site's categories, so the catalog can
 * find him and YouDu Pro can open its main tabs. Sharetribe accepts any public
 * data, so the categories are checked here against the same 14 ids the site
 * offers. Portfolio photos must be Sharetribe images: moderation approves them
 * by that address (api-util/portfolio).
 *
 * Body: { serviceCategories: string[], bio?: string, portfolio?: [{ imageId, imageUrl }] }
 */

const { getSdk, handleError } = require('../api-util/sdk');
const { hasBearerToken, userSdkFromBearer } = require('../api-util/mobileSdk');
const { CATEGORY_LABELS } = require('../api-util/notifyListingPublished');

const CATEGORY_IDS = new Set(Object.keys(CATEGORY_LABELS));
// Sharetribe's limit for profile.bio
const MAX_BIO_LENGTH = 5000;
// The site's PortfolioUploader allows as many
const MAX_PORTFOLIO_PHOTOS = 5;
const IMAGE_URL_PREFIX = 'https://sharetribe.imgix.net/';

const invalid = (error, message) => ({ error, message });

/** The fields to save, or { error, message } for the first one that is wrong. */
const readProfile = body => {
  const { serviceCategories, bio, portfolio } = body || {};

  const categories = Array.isArray(serviceCategories)
    ? [...new Set(serviceCategories.filter(id => typeof id === 'string' && CATEGORY_IDS.has(id)))]
    : [];
  if (categories.length === 0) {
    return invalid('category_required', 'Выберите хотя бы одну категорию');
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
    return res.status(200).json({ serviceCategories: profile.publicData.serviceCategories });
  } catch (e) {
    return handleError(res, e);
  }
};

module.exports.readProfile = readProfile;
