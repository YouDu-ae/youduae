/**
 * Browsers attach the Sharetribe session cookie to requests that other sites
 * send to youdu.ae, so the cookie alone does not show that a request came from
 * our pages. A state-changing API request that relies on the cookie must come
 * from the site's own origin. The apps authenticate with a Bearer token, which
 * a page on another site cannot attach, and server-to-server callers such as
 * the Telegram webhooks send no Origin at all.
 */

const { hasBearerToken } = require('./mobileSdk');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Sign in with Apple posts its form from appleid.apple.com.
const CROSS_SITE_PATHS = new Set(['/auth/apple/callback']);

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const parseUrl = value => {
  try {
    return new URL(value);
  } catch (e) {
    return null;
  }
};

const isSiteOrigin = (req, origin) => {
  const url = parseUrl(origin);
  if (!url) return false;
  const root = parseUrl(process.env.REACT_APP_MARKETPLACE_ROOT_URL);
  return (
    url.host === req.get('host') ||
    (root !== null && url.origin === root.origin) ||
    (process.env.NODE_ENV !== 'production' && LOCAL_ORIGIN.test(url.origin))
  );
};

const rejectCrossSiteRequests = (req, res, next) => {
  if (SAFE_METHODS.has(req.method) || hasBearerToken(req) || CROSS_SITE_PATHS.has(req.path)) {
    return next();
  }
  const origin = req.get('origin');
  const fromSite = origin ? isSiteOrigin(req, origin) : req.get('sec-fetch-site') !== 'cross-site';
  if (fromSite) {
    return next();
  }
  console.warn(
    `🚫 Cross-site ${req.method} ${req.baseUrl}${req.path} from ${origin || 'no Origin'}`
  );
  return res.status(403).json({ error: 'cross_site_request' });
};

module.exports = { rejectCrossSiteRequests };
