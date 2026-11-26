const mockGetCompletedDeals = jest.fn();

jest.mock('./completedDeals', () => ({
  getCompletedDeals: (...args) => mockGetCompletedDeals(...args),
}));

const { resolveIsVerified, fetchReputation } = require('./reputation');

describe('resolveIsVerified', () => {
  it('trusts the flag only in metadata, which the operator writes', () => {
    expect(resolveIsVerified({ metadata: { isVerified: true } })).toBe(true);
    expect(resolveIsVerified({ publicData: { isVerified: true } })).toBe(false);
    expect(resolveIsVerified({ publicData: { isVerified: { isVerified: true } } })).toBe(false);
  });

  it('accepts the nested form from an early manual edit', () => {
    expect(resolveIsVerified({ metadata: { isVerified: { isVerified: true } } })).toBe(true);
  });

  it('treats anything else as not verified', () => {
    expect(resolveIsVerified({ metadata: { isVerified: 'true' } })).toBe(false);
    expect(resolveIsVerified({ metadata: { isVerified: false } })).toBe(false);
    expect(resolveIsVerified({})).toBe(false);
    expect(resolveIsVerified(undefined)).toBe(false);
  });
});

describe('fetchReputation', () => {
  const ref = (type, uuid) => ({ data: { id: { uuid }, type } });

  // In YouDu the specialist is the Sharetribe customer, the client the provider.
  const deal = (id, { specialist, client, reviews = [] }) => ({
    id: { uuid: id },
    type: 'transaction',
    relationships: {
      customer: ref('user', specialist),
      provider: ref('user', client),
      reviews: { data: reviews.map(review => ({ id: { uuid: review }, type: 'review' })) },
    },
  });

  const review = (id, type, rating, state = 'public') => ({
    id: { uuid: id },
    type: 'review',
    attributes: { type, rating, state },
  });

  const deals = (transactions, reviews = []) => ({ transactions, included: reviews });

  beforeEach(() => {
    mockGetCompletedDeals.mockReset();
  });

  it('counts finished deals and public ratings for the side each review was about', async () => {
    mockGetCompletedDeals.mockResolvedValue(
      deals(
        [
          deal('t1', { specialist: 'anna', client: 'omar', reviews: ['r1', 'r2'] }),
          deal('t2', { specialist: 'anna', client: 'li', reviews: ['r3', 'r4'] }),
          deal('t3', { specialist: 'li', client: 'anna', reviews: ['r5'] }),
        ],
        [
          review('r1', 'ofCustomer', 5),
          review('r2', 'ofProvider', 4),
          review('r3', 'ofCustomer', 4),
          review('r4', 'ofCustomer', 1, 'pending'),
          review('r5', 'ofProvider', 2),
        ]
      )
    );

    await expect(fetchReputation('anna', 'specialist')).resolves.toEqual({
      reviews: { count: 2, averageRating: 4.5 },
      completedCount: 2,
    });
    await expect(fetchReputation('anna', 'client')).resolves.toEqual({
      reviews: { count: 1, averageRating: 2 },
      completedCount: 1,
    });
    await expect(fetchReputation('omar', 'client')).resolves.toEqual({
      reviews: { count: 1, averageRating: 4 },
      completedCount: 1,
    });
  });

  it('rounds the average to one decimal and reads the specialist side by default', async () => {
    mockGetCompletedDeals.mockResolvedValue(
      deals(
        [
          deal('t1', { specialist: 'anna', client: 'omar', reviews: ['r1'] }),
          deal('t2', { specialist: 'anna', client: 'omar', reviews: ['r2'] }),
          deal('t3', { specialist: 'anna', client: 'omar', reviews: ['r3'] }),
        ],
        [
          review('r1', 'ofCustomer', 5),
          review('r2', 'ofCustomer', 4),
          review('r3', 'ofCustomer', 4),
        ]
      )
    );

    await expect(fetchReputation('anna')).resolves.toEqual({
      reviews: { count: 3, averageRating: 4.3 },
      completedCount: 3,
    });
  });

  it('gives zeros to someone without completed deals', async () => {
    mockGetCompletedDeals.mockResolvedValue(deals([]));

    await expect(fetchReputation('newcomer', 'specialist')).resolves.toEqual({
      reviews: { count: 0, averageRating: 0 },
      completedCount: 0,
    });
  });

  it('gives zeros rather than failing the page when the deals cannot be read', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockGetCompletedDeals.mockRejectedValue(new Error('Sharetribe down'));

    await expect(fetchReputation('anna', 'specialist')).resolves.toEqual({
      reviews: { count: 0, averageRating: 0 },
      completedCount: 0,
    });
    console.error.mockRestore();
  });
});
