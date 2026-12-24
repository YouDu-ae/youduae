const mockTxQuery = jest.fn();

jest.mock('sharetribe-flex-integration-sdk', () => ({
  createInstance: () => ({
    transactions: {
      query: (...args) => mockTxQuery(...args),
    },
  }),
}));

const listingOfferCount = require('./listing-offer-count');

const LISTING_ID = 'cccccccc-0000-4000-8000-000000000003';
const ME = 'bbbbbbbb-0000-4000-8000-000000000002';
const OTHER = 'ffffffff-0000-4000-8000-000000000006';

const pending = (customerId, totalItems) => ({
  data: {
    meta: { totalItems },
    data: [
      {
        relationships: { customer: { data: { id: { uuid: customerId } } } },
      },
    ],
  },
});

const call = (query, authUserId = ME) => {
  const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
  return listingOfferCount({ authUserId, query }, res).then(() => res);
};

describe('listing-offer-count', () => {
  beforeEach(() => {
    process.env.INTEGRATION_API_CLIENT_ID = 'id';
    process.env.INTEGRATION_API_CLIENT_SECRET = 'secret';
    mockTxQuery.mockReset();
  });

  it('refuses a missing listing id', async () => {
    const res = await call({});
    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockTxQuery).not.toHaveBeenCalled();
  });

  it('returns only the counts, and leaves the caller out of the other count', async () => {
    mockTxQuery.mockResolvedValue(pending(ME, 3));
    const res = await call({ listingId: LISTING_ID });
    expect(mockTxQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        listingId: LISTING_ID,
        lastTransitions: ['transition/inquire'],
      })
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ offerCount: 3, otherOfferCount: 2 });
  });

  it('keeps the full count when the caller has not offered', async () => {
    mockTxQuery.mockResolvedValue(pending(OTHER, 2));
    const res = await call({ listingId: LISTING_ID });
    expect(res.json).toHaveBeenCalledWith({ offerCount: 2, otherOfferCount: 2 });
  });
});
