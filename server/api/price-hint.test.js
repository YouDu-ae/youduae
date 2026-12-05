const mockGetPriceHint = jest.fn();
jest.mock('../api-util/priceHints', () => ({
  getPriceHint: (...args) => mockGetPriceHint(...args),
}));

const priceHint = require('./price-hint');

const call = async query => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.set = jest.fn(() => res);
  await priceHint({ query }, res);
  return res;
};

describe('GET /api/price-hint', () => {
  beforeEach(() => {
    mockGetPriceHint.mockReset();
  });

  it('answers with the hint for the category and subcategory', async () => {
    const hint = { low: 500, high: 1100, recommended: 500 };
    mockGetPriceHint.mockResolvedValue(hint);

    const res = await call({ category: 'Help_home', subcategory: 'Deep_clean' });

    expect(mockGetPriceHint).toHaveBeenCalledWith({ category: 'Help_home', subcategory: 'Deep_clean' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ hint });
    expect(res.set).toHaveBeenCalledWith('Cache-Control', expect.stringContaining('max-age'));
  });

  it('treats a missing hint as a normal answer', async () => {
    mockGetPriceHint.mockResolvedValue(null);
    const res = await call({ category: 'Photo' });

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ hint: null });
  });

  it('ignores a malformed subcategory and asks by category', async () => {
    mockGetPriceHint.mockResolvedValue(null);
    await call({ category: 'Help_home', subcategory: "x' OR 1=1" });

    expect(mockGetPriceHint).toHaveBeenCalledWith({ category: 'Help_home', subcategory: null });
  });

  it('needs a category', async () => {
    const res = await call({});

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockGetPriceHint).not.toHaveBeenCalled();
  });

  it('reports a failed query without details', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockGetPriceHint.mockRejectedValue(new Error('connection refused'));

    const res = await call({ category: 'Help_home' });

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Query failed' });
    console.error.mockRestore();
  });
});
