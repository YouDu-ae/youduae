/**
 * @jest-environment ./server/mcp/fetchTestEnvironment.js
 */

const express = require('express');

describe('GET /.well-known/openai-apps-challenge', () => {
  let httpServer;
  let url;

  beforeAll(done => {
    const app = express();
    app.use('/.well-known', require('./wellKnownRouter'));
    httpServer = app.listen(0, '127.0.0.1', () => {
      url = `http://127.0.0.1:${httpServer.address().port}/.well-known/openai-apps-challenge`;
      done();
    });
  });

  afterAll(done => {
    httpServer.close(done);
  });

  afterEach(() => {
    delete process.env.OPENAI_APPS_CHALLENGE;
  });

  it('returns the exact token as plain text', async () => {
    process.env.OPENAI_APPS_CHALLENGE = ' token-from-the-dashboard \n';

    const response = await fetch(url);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^text\/plain/);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('token-from-the-dashboard');
  });

  it('is not found until a token is set', async () => {
    const response = await fetch(url);

    expect(response.status).toBe(404);
  });
});
