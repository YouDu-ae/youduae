/**
 * Jest 27 runs tests in a context without the web globals that Node 18+ has
 * (fetch, Headers, Request, Response, streams, crypto). The MCP transport and the HTTP
 * test of /mcp need them, so this environment lends them from Node.
 */

const NodeEnvironment = require('jest-environment-node');

const WEB_GLOBALS = [
  'fetch',
  'Headers',
  'Request',
  'Response',
  'FormData',
  'Blob',
  'ReadableStream',
  'WritableStream',
  'TransformStream',
  'TextEncoder',
  'TextDecoder',
  'AbortController',
  'AbortSignal',
  'crypto',
];

class FetchTestEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    WEB_GLOBALS.forEach(name => {
      if (globalThis[name] && !this.global[name]) {
        this.global[name] = globalThis[name];
      }
    });
  }
}

module.exports = FetchTestEnvironment;
