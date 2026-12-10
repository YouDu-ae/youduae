/**
 * POST /mcp, the endpoint ChatGPT calls for the YouDu plugin.
 *
 * Stateless streamable HTTP: every request gets its own server and transport
 * and the answer is plain JSON, so nothing has to survive between requests or
 * be shared across dynos.
 */

const express = require('express');
const bodyParser = require('body-parser');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { createMcpServer } = require('./server');
const { mcpLimiter } = require('../api-util/rateLimit');

const jsonRpcError = (code, message) => ({ jsonrpc: '2.0', error: { code, message }, id: null });

const createMcpRouter = ({ createServer = createMcpServer } = {}) => {
  const router = express.Router();

  router.use(mcpLimiter);

  router.post('/', bodyParser.json({ limit: '100kb' }), async (req, res) => {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      transport.close();
      server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error(`[mcp] request failed: ${error.message}`);
      if (!res.headersSent) {
        res.status(500).json(jsonRpcError(-32603, 'Internal server error'));
      }
    }
  });

  // Without sessions there is no stream to open or session to end.
  router.all('/', (req, res) => {
    res.set('Allow', 'POST').status(405).json(jsonRpcError(-32000, 'Method not allowed.'));
  });

  return router;
};

module.exports = { createMcpRouter };
