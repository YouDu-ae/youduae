jest.mock('./mobileSdk', () => ({
  hasBearerToken: req => (req.headers.authorization || '').startsWith('Bearer '),
}));

const { rejectCrossSiteRequests } = require('./crossSiteRequests');

const SITE = 'https://youdu.ae';
const OTHER_SITE = 'https://evil.example';

const check = ({ method = 'POST', path = '/moderation/blocks', headers = {} } = {}) => {
  const lower = Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])
  );
  const req = { method, path, baseUrl: '/api', headers: lower, get: name => lower[name] };
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  const next = jest.fn();
  rejectCrossSiteRequests(req, res, next);
  return next.mock.calls.length === 1 ? 'passed' : res.status.mock.calls[0][0];
};

const env = { ...process.env };

beforeEach(() => {
  process.env.REACT_APP_MARKETPLACE_ROOT_URL = SITE;
  process.env.NODE_ENV = 'production';
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...env };
  console.warn.mockRestore();
});

it('lets the site post with its session cookie', () => {
  expect(check({ headers: { Origin: SITE, Host: 'youdu.ae' } })).toBe('passed');
});

it("refuses a post that another site makes with the visitor's cookie", () => {
  expect(check({ headers: { Origin: OTHER_SITE, Host: 'youdu.ae' } })).toBe(403);
  expect(check({ headers: { Origin: 'null', Host: 'youdu.ae' } })).toBe(403);
  expect(check({ headers: { 'Sec-Fetch-Site': 'cross-site', Host: 'youdu.ae' } })).toBe(403);
});

it('accepts the address the request came to, such as the Heroku one', () => {
  const host = 'youdu-dd8f887d571c.herokuapp.com';
  expect(check({ headers: { Origin: `https://${host}`, Host: host } })).toBe('passed');
});

it('lets the apps and server-to-server callers through', () => {
  const app = { Origin: OTHER_SITE, Authorization: 'Bearer app-token' };
  expect(check({ headers: app })).toBe('passed');
  expect(check({ headers: { Host: 'youdu.ae' } })).toBe('passed');
});

it('leaves reads and the Sign in with Apple form post alone', () => {
  expect(check({ method: 'GET', headers: { Origin: OTHER_SITE } })).toBe('passed');
  const apple = { path: '/auth/apple/callback', headers: { Origin: 'https://appleid.apple.com' } };
  expect(check(apple)).toBe('passed');
});

it('accepts the local dev site only outside production', () => {
  const local = { Origin: 'http://localhost:3000', Host: 'localhost:3500' };
  expect(check({ headers: local })).toBe(403);
  process.env.NODE_ENV = 'development';
  expect(check({ headers: local })).toBe('passed');
});
