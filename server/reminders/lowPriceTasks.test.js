const mockDb = {
  claimReminder: jest.fn(),
  releaseReminder: jest.fn(),
};
const mockPush = jest.fn();
const mockEmail = jest.fn();
const mockGetPriceHint = jest.fn();
const mockConfig = {
  lowPriceEnabled: true,
  lowPriceAfterHours: 3,
  lowPriceMaxAgeDays: 3,
  lowPricePush: false,
};
let mockSdk;

jest.mock('../db', () => mockDb);
jest.mock('../api/telegram-bot', () => ({}));
jest.mock('../api/send-notification', () => ({
  sendNotificationToUser: (...args) => mockPush(...args),
}));
jest.mock('../api-util/dealEmails', () => ({
  sendDealEmail: (...args) => mockEmail(...args),
}));
jest.mock('../api-util/priceHints', () => ({
  ...jest.requireActual('../api-util/priceHints'),
  getPriceHint: (...args) => mockGetPriceHint(...args),
}));
jest.mock('./context', () => ({
  ...jest.requireActual('./context'),
  config: mockConfig,
  createIntegrationSdk: () => mockSdk,
}));

const { runLowPriceTasks } = require('./lowPriceTasks');

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-06T08:00:00Z');
const AUTHOR = 'author-1';
const OTHER_AUTHOR = 'author-2';
const HOME_HINT = { low: 500, high: 1100, recommended: 500, median: 700, basis: 'category', currency: 'AED' };

const listing = (id, options = {}) => {
  const {
    price = 200,
    hoursAgo = 5,
    notifiedHoursAgo,
    category = 'Help_home',
    author = AUTHOR,
    hired = false,
  } = options;
  return {
    id: { uuid: id },
    type: 'listing',
    attributes: {
      title: `Задание ${id}`,
      state: 'published',
      createdAt: new Date(NOW - hoursAgo * HOUR).toISOString(),
      price: { amount: price * 100, currency: 'AED' },
      publicData: { categoryLevel1: category, ...(hired ? { hired: true } : {}) },
      metadata:
        notifiedHoursAgo == null
          ? {}
          : { telegramNotifiedAt: new Date(NOW - notifiedHoursAgo * HOUR).toISOString() },
    },
    relationships: { author: { data: { id: { uuid: author }, type: 'user' } } },
  };
};

const user = (id, attributes = {}) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    email: `${id}@example.com`,
    emailVerified: true,
    deleted: false,
    banned: false,
    profile: { firstName: 'Анна', displayName: 'Анна К' },
    ...attributes,
  },
});

const offerOn = listingId => ({
  id: { uuid: `tx-${listingId}` },
  type: 'transaction',
  relationships: { listing: { data: { id: { uuid: listingId } } } },
});

const sdkWith = ({ listings, users = [user(AUTHOR), user(OTHER_AUTHOR)], transactions = [] }) => ({
  listings: {
    query: jest.fn(async () => ({ data: { data: listings, included: users, meta: { totalPages: 1 } } })),
  },
  transactions: {
    query: jest.fn(async () => ({ data: { data: transactions, included: [], meta: { totalPages: 1 } } })),
  },
});

const run = () => runLowPriceTasks({ log: () => {} });

describe('runLowPriceTasks', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    mockConfig.lowPriceEnabled = true;
    mockConfig.lowPricePush = false;
    mockDb.claimReminder.mockReset().mockResolvedValue(true);
    mockDb.releaseReminder.mockReset().mockResolvedValue();
    mockPush.mockReset().mockResolvedValue({ success: true, sent: 1 });
    mockEmail.mockReset().mockResolvedValue(true);
    mockGetPriceHint
      .mockReset()
      .mockImplementation(async ({ category }) => (category === 'Help_home' ? HOME_HINT : null));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('e-mails the author of a silent task priced below what specialists ask', async () => {
    mockSdk = sdkWith({ listings: [listing('cheap')] });

    const result = await run();

    expect(mockSdk.listings.query).toHaveBeenCalledWith(
      expect.objectContaining({ states: ['published'], include: ['author'] })
    );
    expect(mockDb.claimReminder).toHaveBeenCalledWith(
      expect.objectContaining({ reminderType: 'low_price', subjectId: 'cheap', recipientUserId: AUTHOR })
    );
    expect(mockEmail).toHaveBeenCalledWith('price', `${AUTHOR}@example.com`, {
      recipientName: 'Анна',
      listingTitle: 'Задание cheap',
      price: '200 AED',
      range: '500–1\u00a0100 AED',
      recommended: '500 AED',
      listingUrl: expect.stringContaining('/l/cheap'),
      emailVerified: true,
    });
    expect(mockPush).not.toHaveBeenCalled();
    expect(result).toMatchObject({ candidates: 1, sent: 1, byEmail: 1 });
  });

  it('leaves alone tasks that were answered, hired, priced well, too fresh or without a hint', async () => {
    mockSdk = sdkWith({
      listings: [
        listing('answered'),
        listing('hired', { hired: true }),
        listing('fair', { price: 500 }),
        listing('fresh', { hoursAgo: 2 }),
        // Written five hours ago but approved, and so announced, only an hour ago.
        listing('just-approved', { hoursAgo: 5, notifiedHoursAgo: 1 }),
        listing('photo', { category: 'Photo' }),
      ],
      transactions: [offerOn('answered')],
    });

    const result = await run();

    expect(mockDb.claimReminder).not.toHaveBeenCalled();
    expect(mockEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ candidates: 0, sent: 0 });
  });

  it('tells an author about one task per sweep, the oldest first', async () => {
    mockSdk = sdkWith({
      listings: [
        listing('newer', { hoursAgo: 4 }),
        listing('older', { hoursAgo: 20 }),
        listing('someone-else', { author: OTHER_AUTHOR }),
      ],
    });

    const result = await run();

    expect(mockDb.claimReminder.mock.calls.map(([claim]) => claim.subjectId)).toEqual([
      'older',
      'someone-else',
    ]);
    expect(result).toMatchObject({ candidates: 3, sent: 2 });
  });

  it('moves on to the next task of an author whose oldest one was already covered', async () => {
    mockDb.claimReminder.mockImplementation(async ({ subjectId }) => subjectId !== 'older');
    mockSdk = sdkWith({ listings: [listing('older', { hoursAgo: 20 }), listing('newer')] });

    const result = await run();

    expect(mockEmail).toHaveBeenCalledTimes(1);
    expect(mockEmail.mock.calls[0][2].listingTitle).toBe('Задание newer');
    expect(result).toMatchObject({ alreadySent: 1, sent: 1 });
  });

  it('pushes instead of e-mailing once the app can raise the price', async () => {
    mockConfig.lowPricePush = true;
    mockSdk = sdkWith({ listings: [listing('cheap')] });

    const result = await run();

    expect(mockPush).toHaveBeenCalledWith(
      AUTHOR,
      expect.objectContaining({ title: 'Откликов на «Задание cheap» пока нет' }),
      expect.objectContaining({ type: 'price_hint', listingId: 'cheap' })
    );
    expect(mockEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ sent: 1, byPush: 1 });
  });

  it('falls back to e-mail when the author has no phone to push to', async () => {
    mockConfig.lowPricePush = true;
    mockPush.mockResolvedValue({ success: false, reason: 'No device tokens' });
    mockSdk = sdkWith({ listings: [listing('cheap')] });

    const result = await run();

    expect(mockEmail).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ sent: 1, byEmail: 1 });
  });

  it('gives the claim back when there is nowhere to send or sending fails', async () => {
    mockSdk = sdkWith({
      listings: [listing('no-email'), listing('broken', { author: OTHER_AUTHOR })],
      users: [user(AUTHOR, { email: null }), user(OTHER_AUTHOR)],
    });
    mockEmail.mockRejectedValue(new Error('SendGrid is down'));

    const result = await run();

    expect(mockDb.releaseReminder.mock.calls.map(([claim]) => claim.subjectId).sort()).toEqual([
      'broken',
      'no-email',
    ]);
    expect(result).toMatchObject({ sent: 0, unreachable: 1, failed: 1 });
  });

  it('does nothing while switched off', async () => {
    mockConfig.lowPriceEnabled = false;
    mockSdk = sdkWith({ listings: [listing('cheap')] });

    const result = await run();

    expect(mockSdk.listings.query).not.toHaveBeenCalled();
    expect(mockEmail).not.toHaveBeenCalled();
    expect(result).toEqual({ skipped: 'disabled' });
  });

  it('claims and sends nothing on a dry run', async () => {
    mockSdk = sdkWith({ listings: [listing('cheap')] });

    const result = await runLowPriceTasks({ dryRun: true, log: () => {} });

    expect(mockDb.claimReminder).not.toHaveBeenCalled();
    expect(mockEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ candidates: 1, sent: 1 });
  });
});
