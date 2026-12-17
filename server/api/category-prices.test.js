const mockGetPriceHintWithBasis = jest.fn();

jest.mock('../api-util/priceHints', () => ({
  getPriceHintWithBasis: (...args) => mockGetPriceHintWithBasis(...args),
}));
jest.mock('../api-util/notifyListingPublished', () => ({
  CATEGORY_LABELS: { repairs_main: 'Ремонт и строительство', Help_home: 'Уборка' },
}));

const categoryPrices = require('./category-prices');

const hint = basis => ({
  low: 500,
  high: 2100,
  recommended: 500,
  median: 1000,
  basis,
  currency: 'AED',
  offers: 83,
  tasks: 19,
  specialists: 19,
});

const call = async query => {
  const res = {};
  res.set = jest.fn(() => res);
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  categoryPrices({ query }, res);
  await new Promise(resolve => setImmediate(resolve));
  return res;
};

describe('GET /api/category-prices', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    process.env.DATABASE_URL = 'postgres://test';
    mockGetPriceHintWithBasis.mockReset();
  });

  afterAll(() => {
    process.env.DATABASE_URL = originalDatabaseUrl;
  });

  it('returns the range of a service from its own offers', async () => {
    mockGetPriceHintWithBasis.mockResolvedValue(hint('subcategory'));
    const res = await call({ category: 'repairs_main', subcategory: 'hvac' });
    expect(mockGetPriceHintWithBasis).toHaveBeenCalledWith({
      category: 'repairs_main',
      subcategory: 'hvac',
    });
    expect(res.json).toHaveBeenCalledWith({
      price: { low: 500, high: 2100, median: 1000, offers: 83, tasks: 19 },
    });
  });

  it('does not put category prices on a service page', async () => {
    mockGetPriceHintWithBasis.mockResolvedValue(hint('category'));
    const res = await call({ category: 'Help_home', subcategory: 'Cleaning' });
    expect(res.json).toHaveBeenCalledWith({ price: null });
  });

  it('returns the category range for a category page', async () => {
    mockGetPriceHintWithBasis.mockResolvedValue(hint('category'));
    const res = await call({ category: 'repairs_main' });
    expect(res.json.mock.calls[0][0].price).toMatchObject({ low: 500, high: 2100 });
  });

  it('stays silent without enough offers, a database or a known category', async () => {
    mockGetPriceHintWithBasis.mockResolvedValue(null);
    expect((await call({ category: 'repairs_main' })).json).toHaveBeenCalledWith({ price: null });

    const unknown = await call({ category: 'nope' });
    expect(unknown.status).toHaveBeenCalledWith(400);

    delete process.env.DATABASE_URL;
    const local = await call({ category: 'repairs_main' });
    expect(local.json).toHaveBeenCalledWith({ price: null });
  });
});
