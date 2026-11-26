const mockGetCompletedDeals = jest.fn();

jest.mock('../api-util/completedDeals', () => ({
  getCompletedDeals: (...args) => mockGetCompletedDeals(...args),
}));

const ref = (type, uuid) => ({ data: { id: { uuid }, type } });

const deal = (id, { specialist, client, price }) => ({
  id: { uuid: id },
  type: 'transaction',
  attributes: {
    lastTransition: 'transition/complete',
    lastTransitionedAt: '2026-11-20T10:00:00Z',
    protectedData: { offer: { price, currency: 'AED' } },
  },
  relationships: {
    customer: ref('user', specialist),
    provider: ref('user', client),
    listing: ref('listing', `task-${id}`),
  },
});

const task = id => ({
  id: { uuid: `task-${id}` },
  type: 'listing',
  attributes: { title: `Task ${id}`, publicData: { category: 'repair' } },
});

const call = async userId => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  require('./user-completed-transactions')({ query: { userId } }, res);
  await new Promise(resolve => setImmediate(resolve));
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
};

describe('GET /api/user-completed-transactions', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    process.env.INTEGRATION_API_CLIENT_ID = 'client-id';
    process.env.INTEGRATION_API_CLIENT_SECRET = 'client-secret';
    mockGetCompletedDeals.mockResolvedValue({
      transactions: [
        deal('a', { specialist: 'anna', client: 'omar', price: 800 }),
        deal('b', { specialist: 'li', client: 'anna', price: 300 }),
        deal('c', { specialist: 'li', client: 'omar', price: 500 }),
      ],
      included: [task('a'), task('b'), task('c')],
    });
  });

  afterEach(() => {
    console.log.mockRestore();
  });

  it("lists the user's completed deals on both sides", async () => {
    const { status, body } = await call('anna');

    expect(status).toBe(200);
    expect(body.total).toBe(2);
    expect(body.completedWorks).toEqual([
      expect.objectContaining({ transactionId: 'a', listingTitle: 'Task a', price: 800 }),
      expect.objectContaining({ transactionId: 'b', listingTitle: 'Task b', category: 'repair' }),
    ]);
  });

  it('rejects a request without a user', async () => {
    const { status } = await call(undefined);
    expect(status).toBe(400);
  });
});
