const mockGetCompletedDeals = jest.fn();

jest.mock('../api-util/completedDeals', () => ({
  getCompletedDeals: (...args) => mockGetCompletedDeals(...args),
}));
jest.mock('../api-util/sdk', () => ({ handleError: jest.fn() }));

const ref = (type, uuid) => ({ data: { id: { uuid }, type } });

const LONG_TEXT = 'Пришёл вовремя, всё сделал аккуратно и быстро';

const review = (id, { type = 'ofCustomer', state = 'public', content = LONG_TEXT, createdAt }) => ({
  id: { uuid: id },
  type: 'review',
  attributes: { type, state, rating: 5, content, createdAt },
  relationships: { author: ref('user', 'client-1') },
});

const deal = (id, reviewIds) => ({
  id: { uuid: id },
  type: 'transaction',
  relationships: {
    listing: ref('listing', 'task-1'),
    reviews: { data: reviewIds.map(reviewId => ({ id: { uuid: reviewId }, type: 'review' })) },
  },
});

const included = reviews => [
  { id: { uuid: 'task-1' }, type: 'listing', attributes: { title: 'Покрасить стены' } },
  { id: { uuid: 'client-1' }, type: 'user', attributes: { profile: { displayName: 'Omar K' } } },
  ...reviews,
];

const call = async () => {
  const res = {};
  res.set = jest.fn(() => res);
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  await require('./landing-reviews')({}, res);
  await new Promise(resolve => setImmediate(resolve));
  return res.json.mock.calls[0][0];
};

describe('GET /api/landing-reviews', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env.INTEGRATION_API_CLIENT_ID = 'client-id';
    process.env.INTEGRATION_API_CLIENT_SECRET = 'client-secret';
  });

  afterAll(() => {
    delete process.env.INTEGRATION_API_CLIENT_ID;
    delete process.env.INTEGRATION_API_CLIENT_SECRET;
  });

  it('shows published reviews of specialists from the completed deals, newest first', async () => {
    const reviews = [
      review('old', { createdAt: '2026-10-01T10:00:00Z' }),
      review('new', { createdAt: '2026-11-01T10:00:00Z' }),
      review('of-client', { type: 'ofProvider', createdAt: '2026-11-02T10:00:00Z' }),
      review('hidden', { state: 'pending', createdAt: '2026-11-03T10:00:00Z' }),
      review('short', { content: 'Всё ок', createdAt: '2026-11-04T10:00:00Z' }),
    ];
    mockGetCompletedDeals.mockResolvedValue({
      transactions: [deal('t1', ['old', 'of-client']), deal('t2', ['new', 'hidden', 'short'])],
      included: included(reviews),
    });

    const { reviews: shown } = await call();

    expect(shown.map(item => item.id)).toEqual(['new', 'old']);
    expect(shown[0]).toMatchObject({ authorName: 'Omar K', taskTitle: 'Покрасить стены' });
  });
});
