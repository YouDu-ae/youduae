const mockGetCompletedDeals = jest.fn();

jest.mock('../api-util/completedDeals', () => ({
  getCompletedDeals: (...args) => mockGetCompletedDeals(...args),
}));

const ref = (type, uuid) => ({ data: { id: { uuid }, type } });

const deal = (id, specialist, category) => ({
  deal: {
    id: { uuid: id },
    type: 'transaction',
    relationships: { customer: ref('user', specialist), listing: ref('listing', `task-${id}`) },
  },
  task: {
    id: { uuid: `task-${id}` },
    type: 'listing',
    attributes: { publicData: { categoryLevel1: category } },
  },
});

const dealsOf = items => ({
  transactions: items.map(item => item.deal),
  included: items.map(item => item.task),
});

const call = async category => {
  const res = {};
  res.set = jest.fn(() => res);
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  require('./area-stats')({ query: { category } }, res);
  await new Promise(resolve => setImmediate(resolve));
  return res.json.mock.calls[0][0];
};

describe('GET /api/area-stats', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env.INTEGRATION_API_CLIENT_ID = 'client-id';
    process.env.INTEGRATION_API_CLIENT_SECRET = 'client-secret';
    mockGetCompletedDeals.mockResolvedValue(
      dealsOf([
        deal('1', 'anna', 'repair'),
        deal('2', 'li', 'repair'),
        deal('3', 'omar', 'repair'),
        deal('4', 'anna', 'cleaning'),
        deal('5', 'anna', 'cleaning'),
        deal('6', 'anna', 'cleaning'),
      ])
    );
  });

  afterAll(() => {
    delete process.env.INTEGRATION_API_CLIENT_ID;
    delete process.env.INTEGRATION_API_CLIENT_SECRET;
  });

  it('counts completed orders of a category across the city', async () => {
    expect(await call('repair')).toEqual({ city: { orders: 3, specialists: 3 }, area: null });
  });

  it('stays silent when one specialist did all the orders', async () => {
    expect(await call('cleaning')).toEqual({ city: null, area: null });
  });
});
