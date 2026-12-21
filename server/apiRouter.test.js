/**
 * The API router over HTTP, the way server/index.js mounts it: where request
 * bodies are read and how big they may be, which requests from other sites are
 * refused, and what a failing async handler turns into.
 */

const http = require('http');
const express = require('express');

// Jest 27 cannot resolve the package subpaths that @sentry/node loads.
jest.mock('./log', () => ({
  error: jest.fn(),
  describeError: e => e,
  redactHttpErrorsInConsole: () => {},
  setupExpressErrorHandler: () => {},
}));
jest.mock('./api/notify-new-message', () => (req, res) => res.status(200).json({ body: req.body }));
jest.mock('./api/notify-new-review', () => async () => {
  throw new Error('handler failed');
});
jest.mock('./api/create-guest-listing', () => (req, res) =>
  res.status(200).json({ length: req.body.text.length })
);
jest.mock('./api/auth/apple', () => ({
  authenticateApple: (req, res) => res.end(),
  authenticateAppleCallback: (req, res) => res.status(200).json({ body: req.body }),
}));

process.env.REACT_APP_SHARETRIBE_SDK_CLIENT_ID = 'test-marketplace';
process.env.SHARETRIBE_SDK_CLIENT_SECRET = 'test-only';
process.env.INTEGRATION_API_CLIENT_ID = 'test-integration';
process.env.INTEGRATION_API_CLIENT_SECRET = 'test-only';
process.env.REACT_APP_MARKETPLACE_ROOT_URL = 'https://youdu.ae';

const log = require('./log');
const apiRouter = require('./apiRouter');

const SITE = { Origin: 'https://youdu.ae' };
const OTHER_SITE = { Origin: 'https://evil.example' };
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const MB = 1024 * 1024;

let server;

beforeAll(done => {
  const app = express();
  app.use('/api', apiRouter);
  server = app.listen(0, '127.0.0.1', done);
});

afterAll(done => {
  server.close(done);
});

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

const send = (path, { headers = {}, body = {} } = {}) =>
  new Promise((resolve, reject) => {
    const isForm = typeof body === 'string';
    const payload = isForm ? body : JSON.stringify(body);
    const request = http.request(
      {
        host: '127.0.0.1',
        port: server.address().port,
        path: `/api${path}`,
        method: 'POST',
        headers: {
          ...(isForm ? {} : { 'Content-Type': 'application/json' }),
          'Content-Length': Buffer.byteLength(payload),
          ...headers,
        },
      },
      response => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', chunk => {
          text += chunk;
        });
        response.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (e) {
            json = null;
          }
          resolve({ status: response.statusCode, json });
        });
      }
    );
    request.on('error', reject);
    request.end(payload);
  });

it("refuses a post that another site makes with the visitor's cookie", async () => {
  const result = await send('/notify-new-message', { headers: OTHER_SITE, body: { a: 1 } });
  expect(result).toEqual({ status: 403, json: { error: 'cross_site_request' } });
});

it('serves the site, the apps and server-to-server callers', async () => {
  const app = { ...OTHER_SITE, Authorization: 'Bearer app-token' };
  for (const headers of [SITE, app, {}]) {
    const result = await send('/notify-new-message', { headers, body: { a: 1 } });
    expect(result).toEqual({ status: 200, json: { body: { a: 1 } } });
  }
});

it('keeps ordinary requests to 1MB and lets a guest listing carry its photos', async () => {
  const twoMb = { text: 'x'.repeat(2 * MB) };
  const ordinary = await send('/notify-new-message', { headers: SITE, body: twoMb });
  expect(ordinary.status).toBe(413);
  const listing = await send('/create-guest-listing', { headers: SITE, body: twoMb });
  expect(listing).toEqual({ status: 200, json: { length: 2 * MB } });
  const tooBig = { text: 'x'.repeat(13 * MB) };
  expect((await send('/create-guest-listing', { headers: SITE, body: tooBig })).status).toBe(413);
});

it('reads form posts only from Sign in with Apple', async () => {
  const apple = await send('/auth/apple/callback', {
    headers: { ...FORM, Origin: 'https://appleid.apple.com' },
    body: 'code=abc&state=xyz',
  });
  expect(apple).toEqual({ status: 200, json: { body: { code: 'abc', state: 'xyz' } } });
  const other = await send('/notify-new-message', { headers: { ...FORM, ...SITE }, body: 'a=1' });
  expect(other).toEqual({ status: 200, json: { body: {} } });
});

it('answers 500 when an async handler fails, instead of leaving the request hanging', async () => {
  const result = await send('/notify-new-review', { headers: SITE });
  expect(result).toEqual({ status: 500, json: { error: 'Internal server error' } });
  expect(log.error).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'handler failed' }),
    'api-request-failed',
    { method: 'POST', route: '/notify-new-review' }
  );
});

it('answers 400 to sign-in values that are not strings', async () => {
  const notString = { toString: 1 };
  const requests = [
    ['/auth/performer-idp', { idpId: 'google', idpToken: notString }],
    ['/auth/mobile-idp', { idpId: 'apple', idpToken: 'token', email: notString }],
    ['/auth/login', { username: notString, password: 'secret' }],
    ['/auth/create-user', { verifiedToken: 'token', email: notString, password: 'secret' }],
  ];
  for (const [path, body] of requests) {
    expect((await send(path, { body })).status).toBe(400);
  }
});
