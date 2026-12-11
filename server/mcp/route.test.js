/**
 * @jest-environment ./server/mcp/fetchTestEnvironment.js
 */

jest.mock('../db', () => ({ saveTaskLinkDraft: jest.fn(), TASK_LINK_DRAFT_DAYS: 14 }));
jest.mock('../api-util/sdk', () => ({ getAnonymousSdk: jest.fn() }));

const express = require('express');
const { LATEST_PROTOCOL_VERSION } = require('@modelcontextprotocol/sdk/types.js');
const { createMcpRouter } = require('./route');
const { createMcpServer } = require('./server');

const fakeDeps = {
  loadCategories: async () => [{ id: 'repairs_main', name: 'Ремонт и строительство', subcategories: [] }],
  getRecommendableExecutors: async () => ({ data: [] }),
  getPriceHint: async () => null,
  saveDraft: async () => {},
  newToken: () => 'tok_abcdefghijklmnopqrst',
};

describe('POST /mcp', () => {
  let httpServer;
  let url;

  beforeAll(done => {
    const app = express();
    app.use('/mcp', createMcpRouter({ createServer: () => createMcpServer(fakeDeps) }));
    httpServer = app.listen(0, '127.0.0.1', () => {
      url = `http://127.0.0.1:${httpServer.address().port}/mcp`;
      done();
    });
  });

  afterAll(done => {
    httpServer.close(done);
  });

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const rpc = (id, method, params = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });

  it('introduces the server in plain JSON', async () => {
    const response = await rpc(1, 'initialize', {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
    const body = await response.json();
    expect(body.result.serverInfo).toEqual({ name: 'youdu', version: '1.0.0' });
    expect(body.result.instructions).toMatch(/^YouDu is a marketplace/);
  });

  // Every request gets a fresh server, so nothing ties a call to an earlier one.
  it('answers any request on its own, without a session', async () => {
    const response = await rpc(2, 'tools/call', {
      name: 'list_categories',
      arguments: {},
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('mcp-session-id')).toBeNull();
    const body = await response.json();
    expect(body.result.structuredContent.categories[0].id).toBe('repairs_main');
  });

  it('refuses other methods', async () => {
    const response = await fetch(url);

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });
});
