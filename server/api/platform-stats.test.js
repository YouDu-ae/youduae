const mockGetCompletedDeals = jest.fn();

jest.mock('../api-util/completedDeals', () => ({
  getCompletedDeals: (...args) => mockGetCompletedDeals(...args),
}));
jest.mock('../api-util/sdk', () => ({ handleError: jest.fn() }));

const call = async handler => {
  const res = {};
  res.set = jest.fn(() => res);
  res.status = jest.fn(() => res);
  res.send = jest.fn(() => res);
  res.json = jest.fn(() => res);
  await handler({}, res);
  await new Promise(resolve => setImmediate(resolve));
  return {
    status: res.status.mock.calls[0][0],
    body: (res.send.mock.calls[0] || res.json.mock.calls[0])[0],
  };
};

describe('GET /api/platform-stats', () => {
  beforeEach(() => {
    jest.resetModules();
    mockGetCompletedDeals.mockReset();
    process.env.INTEGRATION_API_CLIENT_ID = 'client-id';
    process.env.INTEGRATION_API_CLIENT_SECRET = 'client-secret';
  });

  afterAll(() => {
    delete process.env.INTEGRATION_API_CLIENT_ID;
    delete process.env.INTEGRATION_API_CLIENT_SECRET;
  });

  it('counts the completed deals and adds up their value in AED', async () => {
    mockGetCompletedDeals.mockResolvedValue({
      transactions: [
        { attributes: { protectedData: { offer: { price: 1500, currency: 'AED' } } } },
        { attributes: { payinTotal: { amount: 25000, currency: 'AED' } } },
      ],
      included: [],
    });

    const { status, body } = await call(require('./platform-stats'));

    expect(status).toBe(200);
    expect(body).toEqual({ data: { totalCompletedTasks: 2, totalSumAED: 1750 } });
  });

  it('answers 500 without Integration API credentials', async () => {
    delete process.env.INTEGRATION_API_CLIENT_SECRET;

    const { status } = await call(require('./platform-stats'));

    expect(status).toBe(500);
    expect(mockGetCompletedDeals).not.toHaveBeenCalled();
  });
});
