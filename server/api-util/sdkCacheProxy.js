/**
 * Keeps Sharetribe's hosted assets in memory between requests, after
 * sdkCacheProxy.js in Sharetribe's web-template.
 *
 * Every server render reads the app-wide config and translations by the
 * 'latest' alias, and every Asset Delivery API request is billed. A change in
 * Console reaches the site once the cached copy expires, so the alias TTL
 * stays short; an asset read by version never changes and keeps for a day.
 * Assets are the same for every visitor, which is what makes sharing them safe.
 */

// The variable names are the ones the web-template reads; 0 turns caching off.
const seconds = (value, fallback) => (value ? parseInt(value, 10) : fallback);
const TTL_BY_ALIAS_MS = seconds(process.env.TTL, 5 * 60) * 1000;
const TTL_BY_VERSION_MS = seconds(process.env.TTL_ASSETS_BY_VERSION, 24 * 60 * 60) * 1000;

const TTL_BY_METHOD = {
  assetByAlias: TTL_BY_ALIAS_MS,
  assetsByAlias: TTL_BY_ALIAS_MS,
  assetByVersion: TTL_BY_VERSION_MS,
  assetsByVersion: TTL_BY_VERSION_MS,
};

const MAX_ENTRIES = 100;

const entries = new Map(); // key -> { json, expiresAt }

const remember = (key, response, ttlMs) => {
  entries.delete(key);
  entries.set(key, { json: JSON.stringify(response), expiresAt: Date.now() + ttlMs });
  // Map keeps insertion order, so the first key is the oldest.
  while (entries.size > MAX_ENTRIES) {
    entries.delete(entries.keys().next().value);
  }
};

const cachedCall = (method, call, ttlMs) => (...args) => {
  const key = `${method}:${JSON.stringify(args[0] || {})}`;
  const entry = entries.get(key);
  if (entry && Date.now() < entry.expiresAt) {
    // A copy each time, so no reader can change what the next one gets.
    return Promise.resolve(JSON.parse(entry.json));
  }
  return call(...args).then(response => {
    if (response?.status === 200) {
      remember(key, response, ttlMs);
    }
    return response;
  });
};

/**
 * @param {Object} sdk a Marketplace SDK instance
 * @returns {Object} the same SDK, with the asset endpoints read through the cache
 */
const getSDKProxy = sdk =>
  new Proxy(sdk, {
    get(target, property) {
      const value = target[property];
      const ttlMs = TTL_BY_METHOD[property];
      if (typeof value !== 'function' || !ttlMs) {
        return value;
      }
      return cachedCall(property, value.bind(target), ttlMs);
    },
  });

const clearAssetCache = () => entries.clear();

module.exports = { getSDKProxy, clearAssetCache };
