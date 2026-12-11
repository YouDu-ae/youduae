const mockUsersQuery = jest.fn();
const mockFetchReputation = jest.fn();

jest.mock('sharetribe-flex-integration-sdk', () => ({
  createInstance: () => ({ users: { query: (...args) => mockUsersQuery(...args) } }),
}));

jest.mock('../api-util/reputation', () => ({
  ...jest.requireActual('../api-util/reputation'),
  fetchReputation: (...args) => mockFetchReputation(...args),
}));

const user = (id, serviceCategories, isVerified = false, aiConsent) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    createdAt: '2026-10-01T10:00:00Z',
    profile: {
      displayName: id,
      publicData: { serviceCategories },
      privateData: aiConsent === undefined ? {} : { aiRecommendationsConsent: { granted: aiConsent } },
      metadata: { isVerified },
    },
  },
  relationships: {},
});

const call = async (handler, category) => {
  const res = {};
  res.set = jest.fn(() => res);
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  handler({ query: { category } }, res);
  await new Promise(resolve => setImmediate(resolve));
  return res.json.mock.calls[0][0];
};

describe('GET /api/search-executors', () => {
  let handler;

  beforeEach(() => {
    jest.resetModules();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    process.env.INTEGRATION_API_CLIENT_ID = 'client-id';
    process.env.INTEGRATION_API_CLIENT_SECRET = 'client-secret';
    handler = require('./search-executors');
    mockUsersQuery.mockReset().mockResolvedValue({
      data: {
        data: [
          user('anna', ['repair']),
          user('li', ['repair', 'cleaning'], true),
          user('omar', []),
        ],
        included: [],
        meta: { totalPages: 1 },
      },
    });
    mockFetchReputation.mockReset().mockImplementation(async userId => ({
      reviews:
        userId === 'anna' ? { count: 3, averageRating: 4.7 } : { count: 0, averageRating: 0 },
      completedCount: userId === 'anna' ? 5 : 0,
    }));
  });

  afterEach(() => {
    console.log.mockRestore();
  });

  it('lists the specialists of the category with their reputation', async () => {
    const { data } = await call(handler, 'repair');

    expect(data.map(executor => executor.id)).toEqual(['li', 'anna']);
    expect(data[1]).toMatchObject({
      reviews: { count: 3, averageRating: 4.7 },
      completedTasks: 5,
    });
    expect(mockFetchReputation).toHaveBeenCalledWith('anna', 'specialist');
  });

  it('leaves out banned and deleted accounts', async () => {
    const banned = user('ban', ['repair']);
    banned.attributes.banned = true;
    const deleted = user('gone', ['repair']);
    deleted.attributes.deleted = true;
    mockUsersQuery.mockResolvedValue({
      data: { data: [user('anna', ['repair']), banned, deleted], included: [], meta: { totalPages: 1 } },
    });

    const { data } = await call(handler, 'repair');

    expect(data.map(executor => executor.id)).toEqual(['anna']);
  });

  it('gives the ChatGPT plugin only the specialists who agreed to AI recommendations', async () => {
    mockUsersQuery.mockResolvedValue({
      data: {
        data: [
          user('anna', ['repair'], false, true),
          user('li', ['repair'], true),
          user('omar', ['repair'], false, false),
          user('sara', ['repair'], true, true),
        ],
        included: [],
        meta: { totalPages: 1 },
      },
    });

    const fromSite = await call(handler, 'repair');
    const forPlugin = await handler.getRecommendableExecutors('repair');

    expect(fromSite.data.map(executor => executor.id)).toEqual(['li', 'sara', 'anna', 'omar']);
    expect(forPlugin.data.map(executor => executor.id)).toEqual(['sara', 'anna']);
    expect(forPlugin.meta.totalCount).toBe(2);
    expect(forPlugin.data[0]).not.toHaveProperty('privateData');
    expect(mockUsersQuery).toHaveBeenCalledTimes(1);
  });

  it('reads the users once for every category', async () => {
    await call(handler, 'repair');
    const { data } = await call(handler, 'cleaning');

    expect(data.map(executor => executor.id)).toEqual(['li']);
    expect(mockUsersQuery).toHaveBeenCalledTimes(1);
  });
});
