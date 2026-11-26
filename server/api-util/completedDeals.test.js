const mockQuery = jest.fn();

jest.mock('sharetribe-flex-integration-sdk', () => ({
  createInstance: () => ({ transactions: { query: (...args) => mockQuery(...args) } }),
}));

const deal = id => ({ id: { uuid: id }, type: 'transaction', attributes: {} });

const pageOf = (ids, { totalPages = 1 } = {}) => ({
  data: { data: ids.map(deal), included: [], meta: { totalPages, totalItems: ids.length } },
});

const idsOf = deals => deals.transactions.map(tx => tx.id.uuid);

let getCompletedDeals;
let markCompletedDealsChanged;
let now;

beforeEach(() => {
  jest.resetModules();
  ({ getCompletedDeals, markCompletedDealsChanged } = require('./completedDeals'));
  mockQuery.mockReset();
  process.env.INTEGRATION_API_CLIENT_ID = 'client-id';
  process.env.INTEGRATION_API_CLIENT_SECRET = 'client-secret';
  now = Date.parse('2026-11-26T12:00:00Z');
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.INTEGRATION_API_CLIENT_ID;
  delete process.env.INTEGRATION_API_CLIENT_SECRET;
});

// Lets a reload started in the background finish.
const settle = () => new Promise(resolve => setImmediate(resolve));

describe('getCompletedDeals', () => {
  it('reads the completed deals with what every reader needs, once', async () => {
    mockQuery.mockResolvedValue(pageOf(['a', 'b']));

    const first = await getCompletedDeals();
    const second = await getCompletedDeals();

    expect(idsOf(first)).toEqual(['a', 'b']);
    expect(second).toBe(first);
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        lastTransitions: expect.arrayContaining(['transition/complete']),
        include: expect.arrayContaining(['customer', 'provider', 'reviews', 'listing']),
      })
    );
  });

  it('keeps one copy of a deal that came back on two pages', async () => {
    mockQuery
      .mockResolvedValueOnce(pageOf(['a', 'b'], { totalPages: 2 }))
      .mockResolvedValueOnce(pageOf(['b', 'c'], { totalPages: 2 }));

    expect(idsOf(await getCompletedDeals())).toEqual(['a', 'b', 'c']);
  });

  it('serves the previous list while a fresh one loads after a deal changes', async () => {
    mockQuery.mockResolvedValueOnce(pageOf(['a'])).mockResolvedValueOnce(pageOf(['a', 'b']));
    await getCompletedDeals();

    markCompletedDealsChanged();
    expect(idsOf(await getCompletedDeals())).toEqual(['a']);
    await settle();

    expect(idsOf(await getCompletedDeals())).toEqual(['a', 'b']);
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it('reads again after half an hour', async () => {
    mockQuery.mockResolvedValueOnce(pageOf(['a'])).mockResolvedValueOnce(pageOf(['a', 'b']));
    await getCompletedDeals();

    now += 29 * 60 * 1000;
    await getCompletedDeals();
    expect(mockQuery).toHaveBeenCalledTimes(1);

    now += 2 * 60 * 1000;
    await getCompletedDeals();
    await settle();
    expect(idsOf(await getCompletedDeals())).toEqual(['a', 'b']);
  });

  it('keeps the previous list when a reload fails and waits a minute before trying again', async () => {
    mockQuery
      .mockResolvedValueOnce(pageOf(['a']))
      .mockRejectedValueOnce(new Error('Sharetribe down'))
      .mockResolvedValueOnce(pageOf(['a', 'b']));
    await getCompletedDeals();

    markCompletedDealsChanged();
    await getCompletedDeals();
    await settle();
    expect(idsOf(await getCompletedDeals())).toEqual(['a']);
    expect(mockQuery).toHaveBeenCalledTimes(2);

    now += 61 * 1000;
    await getCompletedDeals();
    await settle();
    expect(idsOf(await getCompletedDeals())).toEqual(['a', 'b']);
  });

  it('fails the first read without Integration API credentials', async () => {
    delete process.env.INTEGRATION_API_CLIENT_SECRET;

    await expect(getCompletedDeals()).rejects.toThrow('Integration API credentials not configured');
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
