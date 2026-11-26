const { getSDKProxy, clearAssetCache } = require('./sdkCacheProxy');

const assetResponse = (status, n) => ({
  status,
  data: { data: [{ type: 'jsonAsset', attributes: { data: { n } } }], meta: { version: 'v1' } },
});

const fakeSdk = (status = 200) => {
  let n = 0;
  return {
    assetsByAlias: jest.fn(async () => assetResponse(status, ++n)),
    assetByVersion: jest.fn(async () => assetResponse(status, ++n)),
    listings: { query: jest.fn(async () => ({ status: 200 })) },
    currentUser: { show: jest.fn() },
  };
};

const valueOf = response => response.data.data[0].attributes.data.n;

const APP_ASSETS = {
  paths: ['/content/translations.json', '/design/branding.json'],
  alias: 'latest',
};

let now;

beforeEach(() => {
  clearAssetCache();
  now = Date.parse('2026-11-26T12:00:00Z');
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('getSDKProxy', () => {
  it('reads assets by alias once for every request within five minutes', async () => {
    const firstSdk = fakeSdk();
    const secondSdk = fakeSdk();

    const first = await getSDKProxy(firstSdk).assetsByAlias(APP_ASSETS);
    now += 4 * 60 * 1000;
    const second = await getSDKProxy(secondSdk).assetsByAlias(APP_ASSETS);

    expect(valueOf(first)).toBe(1);
    expect(valueOf(second)).toBe(1);
    expect(firstSdk.assetsByAlias).toHaveBeenCalledTimes(1);
    expect(secondSdk.assetsByAlias).not.toHaveBeenCalled();
  });

  it('asks again once the copy is five minutes old', async () => {
    const sdk = getSDKProxy(fakeSdk());

    await sdk.assetsByAlias(APP_ASSETS);
    now += 5 * 60 * 1000 + 1;
    const fresh = await sdk.assetsByAlias(APP_ASSETS);

    expect(valueOf(fresh)).toBe(2);
  });

  it('keeps an asset read by version for a day', async () => {
    const raw = fakeSdk();
    const sdk = getSDKProxy(raw);
    const args = { path: '/content/pages/landing-page.json', version: 'v1' };

    await sdk.assetByVersion(args);
    now += 23 * 60 * 60 * 1000;
    await sdk.assetByVersion(args);

    expect(raw.assetByVersion).toHaveBeenCalledTimes(1);
  });

  it('gives every reader its own copy', async () => {
    const sdk = getSDKProxy(fakeSdk());

    const first = await sdk.assetsByAlias(APP_ASSETS);
    first.data.data[0].attributes.data.n = 99;
    const second = await sdk.assetsByAlias(APP_ASSETS);

    expect(valueOf(second)).toBe(1);
  });

  it('keeps different assets apart', async () => {
    const raw = fakeSdk();
    const sdk = getSDKProxy(raw);

    await sdk.assetsByAlias(APP_ASSETS);
    await sdk.assetsByAlias({ paths: ['transactions/commission.json'], alias: 'latest' });

    expect(raw.assetsByAlias).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failed answer', async () => {
    const raw = fakeSdk(404);
    const sdk = getSDKProxy(raw);

    await sdk.assetsByAlias(APP_ASSETS);
    await sdk.assetsByAlias(APP_ASSETS);

    expect(raw.assetsByAlias).toHaveBeenCalledTimes(2);
  });

  it('passes every other call straight through', async () => {
    const raw = fakeSdk();
    const sdk = getSDKProxy(raw);

    await sdk.listings.query({ perPage: 1 });

    expect(sdk.listings).toBe(raw.listings);
    expect(sdk.currentUser.show).toBe(raw.currentUser.show);
    expect(raw.listings.query).toHaveBeenCalledWith({ perPage: 1 });
  });
});
