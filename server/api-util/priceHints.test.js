const mockDb = { getOfferPriceStats: jest.fn() };
jest.mock('../db', () => mockDb);

const {
  getPriceHint,
  getPriceHintWithBasis,
  hintFromStats,
  niceRound,
  formatRange,
  resetPriceHintCache,
} = require('./priceHints');

const row = (overrides = {}) => ({
  level: 'category',
  category: 'Help_home',
  subcategory: null,
  offers: 34,
  tasks: 8,
  specialists: 19,
  p25: 500,
  p50: 700,
  p75: 1075,
  ...overrides,
});

describe('niceRound', () => {
  it('rounds to a step that suits the size of the price', () => {
    expect(niceRound(43)).toBe(40);
    expect(niceRound(487)).toBe(500);
    expect(niceRound(1075)).toBe(1100);
    expect(niceRound(12300)).toBe(12500);
  });

  it('never rounds a price down to nothing', () => {
    expect(niceRound(3)).toBe(10);
  });
});

describe('hintFromStats', () => {
  it('gives the range of offers and recommends its lower end', () => {
    expect(hintFromStats([row()], { category: 'Help_home' })).toEqual({
      low: 500,
      high: 1100,
      recommended: 500,
      median: 700,
      basis: 'category',
      currency: 'AED',
    });
  });

  it('prefers the subcategory once it has enough offers of its own', () => {
    const rows = [
      row({ category: 'repairs_main', p25: 300, p50: 575, p75: 1600 }),
      row({ level: 'subcategory', category: 'repairs_main', subcategory: 'handyman', p25: 213, p50: 325, p75: 500 }),
    ];
    expect(hintFromStats(rows, { category: 'repairs_main', subcategory: 'handyman' })).toMatchObject({
      low: 200,
      high: 500,
      basis: 'subcategory',
    });
  });

  it('falls back to the category when the subcategory has too little data', () => {
    const rows = [
      row(),
      row({ level: 'subcategory', subcategory: 'Deep_clean', offers: 4, tasks: 2, p25: 900 }),
    ];
    expect(hintFromStats(rows, { category: 'Help_home', subcategory: 'Deep_clean' })).toMatchObject({
      low: 500,
      basis: 'category',
    });
  });

  it('stays silent below any of the thresholds', () => {
    expect(hintFromStats([row({ offers: 9 })], { category: 'Help_home' })).toBeNull();
    expect(hintFromStats([row({ tasks: 4 })], { category: 'Help_home' })).toBeNull();
    // One specialist's prices are an advert, not a market.
    expect(hintFromStats([row({ specialists: 2 })], { category: 'Help_home' })).toBeNull();
    expect(hintFromStats([row()], { category: 'Photo' })).toBeNull();
    expect(hintFromStats([row()], { category: '' })).toBeNull();
  });

  it('keeps a range that collapses to one price as a single figure', () => {
    const hint = hintFromStats([row({ p25: 1000, p50: 1000, p75: 1000 })], { category: 'Help_home' });
    expect(hint).toMatchObject({ low: 1000, high: 1000, recommended: 1000 });
    expect(formatRange(hint)).toBe('около 1\u00a0000 AED');
  });
});

describe('getPriceHint', () => {
  beforeEach(() => {
    resetPriceHintCache();
    mockDb.getOfferPriceStats.mockReset().mockResolvedValue([row()]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads the statistics once for many requests', async () => {
    await Promise.all([
      getPriceHint({ category: 'Help_home' }),
      getPriceHint({ category: 'Help_home' }),
    ]);
    await getPriceHint({ category: 'repairs_main' });

    expect(mockDb.getOfferPriceStats).toHaveBeenCalledTimes(1);
  });

  it('answers with old numbers while it refreshes them', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-05T10:00:00Z'));
    await getPriceHint({ category: 'Help_home' });

    mockDb.getOfferPriceStats.mockResolvedValue([row({ p25: 600 })]);
    now.mockReturnValue(Date.parse('2026-12-05T11:30:00Z'));

    await expect(getPriceHint({ category: 'Help_home' })).resolves.toMatchObject({ low: 500 });
    expect(mockDb.getOfferPriceStats).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    await expect(getPriceHint({ category: 'Help_home' })).resolves.toMatchObject({ low: 600 });
  });
});

describe('getPriceHintWithBasis', () => {
  const deepClean = row({
    level: 'subcategory',
    subcategory: 'Deep_clean',
    offers: 12,
    tasks: 5,
    specialists: 4,
    p25: 900,
    p50: 1000,
    p75: 1400,
  });

  beforeEach(() => {
    resetPriceHintCache();
    mockDb.getOfferPriceStats.mockReset().mockResolvedValue([row(), deepClean]);
  });

  it('names the offers, tasks and specialists behind the range', async () => {
    await expect(
      getPriceHintWithBasis({ category: 'Help_home', subcategory: 'Deep_clean' })
    ).resolves.toMatchObject({ basis: 'subcategory', low: 900, offers: 12, tasks: 5, specialists: 4 });
  });

  it('counts the whole category when it falls back to it', async () => {
    await expect(
      getPriceHintWithBasis({ category: 'Help_home', subcategory: 'Ironing' })
    ).resolves.toMatchObject({ basis: 'category', offers: 34, tasks: 8, specialists: 19 });
  });

  it('gives nothing without enough offers', async () => {
    mockDb.getOfferPriceStats.mockResolvedValue([row({ offers: 3 })]);

    await expect(getPriceHintWithBasis({ category: 'Help_home' })).resolves.toBeNull();
  });
});
