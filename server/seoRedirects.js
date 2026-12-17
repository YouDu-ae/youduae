/**
 * Permanent redirects that leave each public page with a single address, the one
 * used by the sitemap and rel="canonical":
 *
 * - /l/{slug}/{uuid} → /l/{uuid}
 * - a trailing slash is dropped: /category/repairs_main/ → /category/repairs_main
 * - a category typed in another letter case goes to its registered id, also on
 *   English and service pages: /en/category/beauty_health → /en/category/Beauty_health
 * - the first page of a list has no page number: /s?page=1 → /s
 *
 * All of these are combined into one redirect, so no chain of hops appears.
 */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LISTING_WITH_SLUG = new RegExp(`^/l/[^/]+/(${UUID})$`, 'i');
const CATEGORY = /^(\/en)?\/category\/([^/]+)(\/[^/]+)?$/;

// Served outside the page renderer, these keep their own URL rules
const SKIPPED_PREFIXES = ['/api/', '/static/', '/.well-known/', '/mcp'];

/**
 * @param {String} url path with an optional query string, as in req.originalUrl
 * @param {Array<String>} categoryIds ids of the category pages
 * @returns {String|null} the address to redirect to, or null when the URL is already the canonical one
 */
const seoRedirectTarget = (url, categoryIds = []) => {
  const queryStart = url.indexOf('?');
  const pathname = queryStart === -1 ? url : url.slice(0, queryStart);
  const query = queryStart === -1 ? '' : url.slice(queryStart + 1);

  // "//host" or a backslash would make the Location header point to another site
  const isUnsafe =
    !pathname.startsWith('/') || pathname.startsWith('//') || pathname.includes('\\');
  if (isUnsafe || SKIPPED_PREFIXES.some(prefix => pathname.startsWith(prefix))) {
    return null;
  }

  let path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  const listing = path.match(LISTING_WITH_SLUG);
  if (listing) {
    path = `/l/${listing[1]}`;
  }

  const category = path.match(CATEGORY);
  if (category) {
    const [, languagePrefix = '', requested, servicePath = ''] = category;
    const registered = categoryIds.find(id => id.toLowerCase() === requested.toLowerCase());
    if (registered) {
      path = `${languagePrefix}/category/${registered}${servicePath}`;
    }
  }

  const pairs = query.split('&').filter(pair => pair && pair !== 'page=1');
  const target = pairs.length > 0 ? `${path}?${pairs.join('&')}` : path;
  return target === url ? null : target;
};

const createSeoRedirects = categoryIds => (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }
  const target = seoRedirectTarget(req.originalUrl, categoryIds);
  return target ? res.redirect(301, target) : next();
};

module.exports = { seoRedirectTarget, createSeoRedirects };
