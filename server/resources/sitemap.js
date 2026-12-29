const { Readable } = require('stream');
const { SitemapIndexStream, SitemapStream, streamToPromise } = require('sitemap');
const log = require('../log.js');
const { getRootURL } = require('../api-util/rootURL.js');
const sdkUtils = require('../api-util/sdk.js');
const {
  getSpecialistsSummary,
  hasIntegrationCredentials,
} = require('../api-util/specialistsSummary.js');
const { CATEGORY_LABELS } = require('../api-util/notifyListingPublished.js');
const { isSitemapTask, withLanguages, servicePaths } = require('../api-util/sitemapEntries.js');

const isSitemapDisabled = process.env.SITEMAP_DISABLED === 'true';
const dev = process.env.REACT_APP_ENV === 'development';

///////////////////////////////////////////////////////////////////////////////
// This file generates sitemaps.                                             //
// 1. The robotsTxt.js adds link to the sitemap-index.xml                    //
// 2. sitemap-index.xml links to 5 different sub sitemaps:                   //
//   a. sitemap-default.xml                                                  //
//     - Contains links to public built-in pages of the client app.          //
//     - It also shows landing-page, terms-of-service and privacy-policy     //
//       pages as they have fixed paths unlike other CMS pages.              //
//   b. sitemap-recent-listings.xml                                          //
//     - This returns max 10 000 recent listings                             //
//   c. sitemap-recent-pages.xml                                             //
//     - This contains Pages, which are shown from path /p/:pageId           //
//     - Does not contain landing-page, terms-of-service and privacy-policy  //
//   d. sitemap-specialists.xml                                              //
//     - Category pages that have specialists, and specialists' profiles     //
//   e. sitemap-blog.xml                                                     //
//     - Published blog articles                                             //
//                                                                           //
// Note: There's simple memory cache in use (ttl = 1 day).                   //
//       These middlewares also add cache control headers, but googlebot     //
//       does not respect those.                                             //
//       Other tags than <loc> are omitted:                                  //
//       - Google ignores <priority> and <changefreq> values.                //
//       - Google uses the <lastmod> value only if it's consistently and     //
//         verifiably accurate. This is hard to detect reliably on API level //
//         as data entity might have changed, but page UI is not.            //
///////////////////////////////////////////////////////////////////////////////

// The default sitemap (/sitemap-default.xml) contains public built-in pages.
// If you create new pages that are accessible by unauthenticated user,
// you can add them here.
//
// Note 1: The value of these key-value pairs should be:
//         { url: '/path/to/the/page' }
//
// Note 2: landing page (/), /terms-of-service, and /privacy-policy are fixed routes on this client app
//       even though the content comes from hosted assets
//
// Note 3: You can add relevant searches here
//         E.g. searchHats: { url: '/s?pub_category=hats' },
//
// Note 4: /login and /signup are left out: they are noindex, and the sitemap
//         should list only pages meant for search results.
const defaultPublicPaths = {
  landingPage: { url: '/' },
  termsOfService: { url: '/terms-of-service' },
  privacyPolicy: { url: '/privacy-policy' },
  search: { url: '/s' },
  baraholkaDubai: { url: '/baraholka-dubai' },
  cooperation: { url: '/cooperation' },
  blog: { url: '/blog' },
  help: { url: '/help' },
};

// These pages also have an English version under /en
const TRANSLATED_DEFAULT_PATHS = ['/', '/cooperation', '/help'];

// listings.query accepts at most this many ids at once
const LISTING_IDS_PER_QUERY = 100;

const emptySitemap = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"></urlset>`;

// Time-to-live (ttl) is set to one day aka 86400 seconds
const ttl = 86400; // seconds

// This creates simple (proxied) memory cache
const createCacheProxy = ttl => {
  const cache = {};
  return new Proxy(cache, {
    // Get data for the property together with timestamp
    get(target, property, receiver) {
      const cachedData = target[property];
      if (!!cachedData) {
        // Check if the cached data has expired
        if (Date.now() - cachedData.timestamp < ttl * 1000) {
          return cachedData;
        }
      }
      return { data: null, timestamp: cachedData?.timestamp || Date.now() };
    },
    // Set given value as data to property accompanied with timestamp
    set(target, property, value, receiver) {
      target[property] = { data: value, timestamp: Date.now() };
    },
  });
};

const cache = createCacheProxy(ttl);

/////////////////////////////////////////////
// Handlers for /sitemap-* prefixed routes //
/////////////////////////////////////////////

/**
 * This sitemap-index.xml links to 5 different sub sitemaps:
 * - sitemap-default.xml
 * - sitemap-recent-listings.xml
 * - sitemap-recent-pages.xml
 * - sitemap-specialists.xml
 * - sitemap-blog.xml
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Boolean} isPrivateMarketplace is private marketplace mode set
 */
const sitemapIndex = (req, res, rootUrl, isPrivateMarketplace) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapIndex;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  try {
    const smiStream = new SitemapIndexStream({ level: 'warn' });

    // Sitemap-index will contain the following sitemaps:
    const sitemaps = isPrivateMarketplace
      ? ['/sitemap-default.xml', '/sitemap-recent-pages.xml', '/sitemap-blog.xml']
      : [
          '/sitemap-default.xml',
          '/sitemap-recent-listings.xml',
          '/sitemap-recent-pages.xml',
          '/sitemap-specialists.xml',
          '/sitemap-blog.xml',
        ];

    // Add sitemaps to the index
    sitemaps.forEach(sitemapPath => {
      smiStream.write({ url: `${rootUrl}${sitemapPath}` });
    });

    streamToPromise(smiStream).then(sm => (cache.sitemapIndex = sm));

    smiStream.pipe(res).on('error', e => {
      throw e;
    });

    // Since we manually add content to the stream, we need to close it.
    smiStream.end();
  } catch (e) {
    log.error(e, 'sitemap-index-render-failed');
    res.status(500).end();
  }
};

/**
 * The default sitemap contains links to public built-in pages of the client app.
 * It also shows landing-page, terms-of-service, and privacy-policy pages
 * as they have fixed paths unlike other CMS pages.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Boolean} isPrivateMarketplace is private marketplace mode set
 */
const sitemapDefault = (req, res, rootUrl, isPrivateMarketplace) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapDefault;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  try {
    const smStream = new SitemapStream({ hostname: rootUrl });

    // Pass default public paths to SitemapStream.
    // These are defined in the beginning of the page
    const { search, ...restOfPaths } = defaultPublicPaths;
    const publicPaths = isPrivateMarketplace ? restOfPaths : defaultPublicPaths;

    const paths = Object.values(publicPaths).flatMap(entry =>
      TRANSLATED_DEFAULT_PATHS.includes(entry.url) ? withLanguages(entry.url) : [entry]
    );
    Readable.from(paths).pipe(smStream);

    // Save to in-memory cache
    streamToPromise(smStream).then(sm => (cache.sitemapDefault = sm));

    // Write the stream to the response
    smStream.pipe(res).on('error', e => {
      throw e;
    });
  } catch (e) {
    log.error(e, 'sitemap-default-render-failed');
    res.status(500).end();
  }
};

/**
 * This recent listings sitemap returns max 10 000 listings.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Object} sdk
 */
const sitemapListings = (req, res, rootUrl, sdk) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapRecentListings;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  sdk.sitemapData
    .queryListings()
    .then(response => {
      // The sitemap data has ids only; dates and task statuses come from listings.query
      const allIds = (response.data.data || []).map(l => l.id?.uuid).filter(Boolean);
      const batches = [];
      for (let i = 0; i < allIds.length; i += LISTING_IDS_PER_QUERY) {
        batches.push(allIds.slice(i, i + LISTING_IDS_PER_QUERY));
      }
      return Promise.all(
        batches.map(ids =>
          sdk.listings.query({
            ids,
            perPage: LISTING_IDS_PER_QUERY,
            'fields.listing': ['createdAt', 'publicData'],
          })
        )
      ).then(responses => responses.flatMap(res => res.data.data || []));
    })
    .then(listings => {
      const now = Date.now();
      // Use canonical URL: https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls
      const ids = listings
        .filter(listing => isSitemapTask(listing.attributes, now))
        .map(listing => `l/${listing.id.uuid}`);

      // If there's no listings, let's just return empty sitemap
      const hasListingIds = ids.length > 0;
      if (!hasListingIds) {
        res.send(
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"></urlset>`
        );
        return;
      }

      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(ids).pipe(smStream);

      // Save to in-memory cache
      streamToPromise(smStream).then(sm => (cache.sitemapRecentListings = sm));

      // Write the stream to the response
      smStream.pipe(res).on('error', e => {
        throw e;
      });
    })
    .catch(e => {
      // Private marketplace mode might throw
      if (e.status === 403) {
        res.send(
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"></urlset>`
        );
      }
      log.error(e, 'sitemap-recent-listings-render-failed');
      res.status(500).end();
    });
};

/**
 * The recent pages sitemap contains Pages, which are shown from path /p/:pageId
 * However, it does not contain landing-page, terms-of-service and privacy-policy
 * as those pages have hard-coded paths too: '/', '/terms-of-service', adn '/privacy-policy'.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Object} sdk
 */
const sitemapPages = (req, res, rootUrl, sdk) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapRecentPages;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  const pathPrefix = '/content/pages/';
  sdk.sitemapData
    .queryAssets({ pathPrefix })
    .then(response => {
      const assets = response.data.data || [];

      // If there's no Pages, let's just return empty sitemap
      const hasAssets = assets.length > 0;
      if (!hasAssets) {
        res.send(
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"></urlset>`
        );
        return;
      }

      // Pick those asset paths that CMSPage component renders
      const cmsPagePaths = assets.reduce((picked, asset) => {
        const assetFileName = asset.attributes?.assetPath?.slice(pathPrefix.length);
        const assetName = assetFileName.split('.')[0];
        const permanentPaths = ['landing-page', 'terms-of-service', 'privacy-policy'];
        if (permanentPaths.includes(assetName)) {
          return picked;
        }
        // /p/about is the translated About page, the other pages are in Russian only
        const entries = assetName === 'about' ? withLanguages('/p/about') : [`p/${assetName}`];
        return [...picked, ...entries];
      }, []);

      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(cmsPagePaths).pipe(smStream);

      // Save to in-memory cache
      streamToPromise(smStream).then(sm => (cache.sitemapRecentPages = sm));

      // stream write the response
      smStream.pipe(res).on('error', e => {
        throw e;
      });
    })
    .catch(e => {
      log.error(e, 'sitemap-recent-pages-render-failed');
      res.status(500).end();
    });
};

/**
 * Categories that have at least one specialist, and the specialists' profiles.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 */
const sitemapSpecialists = (req, res, rootUrl) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapSpecialists;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  if (!hasIntegrationCredentials()) {
    res.send(emptySitemap);
    return;
  }

  getSpecialistsSummary()
    .then(({ categories, profileIds }) => {
      // Profiles can still hold category ids the site no longer has a page for
      const categoryIds = Object.keys(categories).filter(categoryId => CATEGORY_LABELS[categoryId]);
      const categoryPaths = categoryIds.flatMap(categoryId =>
        withLanguages(`/category/${encodeURIComponent(categoryId)}`)
      );
      const serviceEntries = servicePaths(categoryIds).flatMap(withLanguages);
      const profilePaths = profileIds.map(id => `u/${id}`);
      const paths = [...categoryPaths, ...serviceEntries, ...profilePaths];

      if (paths.length === 0) {
        res.send(emptySitemap);
        return;
      }

      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(paths).pipe(smStream);

      // Save to in-memory cache
      streamToPromise(smStream).then(sm => (cache.sitemapSpecialists = sm));

      // Write the stream to the response
      smStream.pipe(res).on('error', e => {
        throw e;
      });
    })
    .catch(e => {
      log.error(e, 'sitemap-specialists-render-failed');
      res.status(500).end();
    });
};

/**
 * Published blog articles.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 */
const sitemapBlog = (req, res, rootUrl) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapBlog;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  // Articles live in the database, which local development does not have
  if (!process.env.DATABASE_URL) {
    res.send(emptySitemap);
    return;
  }

  require('../db')
    .getArticles()
    .then(articles => {
      // lastmod tells crawlers to come back for an article that was rewritten
      const urls = articles.map(article => ({
        url: `blog/${encodeURIComponent(article.slug)}`,
        lastmod: article.updatedAt,
      }));

      if (urls.length === 0) {
        res.send(emptySitemap);
        return;
      }

      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(urls).pipe(smStream);

      // Save to in-memory cache
      streamToPromise(smStream).then(sm => (cache.sitemapBlog = sm));

      // Write the stream to the response
      smStream.pipe(res).on('error', e => {
        throw e;
      });
    })
    .catch(e => {
      log.error(e, 'sitemap-blog-render-failed');
      res.status(500).end();
    });
};

/**
 * Render different sitemap resources.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {function} next
 * @param {Object} sdk
 * @param {Boolean} isPrivateMarketplace
 */
const handleSitemaps = (req, res, next, sdk, isPrivateMarketplace) => {
  const resource = req.params.resource;
  const parts = resource.split('.');
  const sitemapResource = parts[0];
  // Resolve hostname inside the request
  const rootUrl = getRootURL();

  if (sitemapResource === 'index') {
    sitemapIndex(req, res, getRootURL({ useDevApiServerPort: true }), isPrivateMarketplace);
  } else if (sitemapResource === 'default') {
    sitemapDefault(req, res, rootUrl, isPrivateMarketplace);
  } else if (sitemapResource === 'recent-listings' && !isPrivateMarketplace) {
    sitemapListings(req, res, rootUrl, sdk);
  } else if (sitemapResource === 'recent-pages') {
    sitemapPages(req, res, rootUrl, sdk);
  } else if (sitemapResource === 'specialists' && !isPrivateMarketplace) {
    sitemapSpecialists(req, res, rootUrl);
  } else if (sitemapResource === 'blog') {
    sitemapBlog(req, res, rootUrl);
  } else {
    // If none of the resource-routes mapped, we pass this forward.
    next();
  }
};
/**
 * Route: "sitemap-:resource". resouce can point to index, default, recent-listings, recent-pages,
 * specialists, or blog.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {function} next
 */
module.exports = (req, res, next) => {
  // Making it a bit faster to react to DDOS attacks, since the generation is a bit resource intensive.
  // You might want to consider adding cron job and avoid sitemap generation on request time.
  if (isSitemapDisabled) {
    res.status(503).end();
    console.log('Sitemap functionality is disabled.');
    return;
  }

  const sdk = sdkUtils.getSdk(req, res);
  sdkUtils
    .fetchAccessControlAsset(sdk)
    .then(response => {
      const accessControlAsset = response.data.data[0];

      const { marketplace } =
        accessControlAsset?.type === 'jsonAsset' ? accessControlAsset.attributes.data : {};
      const isPrivateMarketplace = marketplace?.private === true;
      handleSitemaps(req, res, next, sdk, isPrivateMarketplace);
    })
    .catch(e => {
      const is404 = e.status === 404;
      if (is404) {
        // If access-control.json asset is not found, we default to "public" marketplace.
        handleSitemaps(req, res, next, sdk, false);

        if (dev) {
          // Log error
          console.log('sitemap-render-failed-no-asset-found');
        }
      } else {
        next();
      }
    });
};
