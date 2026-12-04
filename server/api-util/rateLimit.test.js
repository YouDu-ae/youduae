const { writeLimiter } = require('./rateLimit');

const response = () => {
  const res = { headers: {}, statusCode: 200 };
  res.setHeader = (name, value) => {
    res.headers[name.toLowerCase()] = value;
  };
  res.getHeader = name => res.headers[name.toLowerCase()];
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.json = () => res;
  res.send = () => res;
  res.end = () => res;
  return res;
};

const call = async req => {
  const res = response();
  const next = jest.fn();
  await writeLimiter(req, res, next);
  return { passed: next.mock.calls.length === 1, status: res.statusCode };
};

describe('rate limits', () => {
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('does not count the server calling itself during rendering', async () => {
    const own = { method: 'POST', baseUrl: '/api', path: '/x', headers: {}, socket: { remoteAddress: '127.0.0.1' } };
    for (let i = 0; i < 70; i++) {
      expect((await call(own)).passed).toBe(true);
    }
  });

  it('counts each visitor behind Cloudflare separately', async () => {
    const visitor = address => ({
      method: 'POST',
      baseUrl: '/api',
      path: '/y',
      headers: { 'x-forwarded-for': `${address}, 172.70.1.2`, 'cf-connecting-ip': address },
      socket: { remoteAddress: '10.1.2.3' },
    });
    for (let i = 0; i < 60; i++) {
      expect((await call(visitor('203.0.113.7'))).passed).toBe(true);
    }
    expect(await call(visitor('203.0.113.7'))).toEqual({ passed: false, status: 429 });
    expect((await call(visitor('203.0.113.8'))).passed).toBe(true);
  });
});
