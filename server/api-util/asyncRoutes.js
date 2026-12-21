/**
 * Express 4 ignores the promise an async handler returns. An error thrown in
 * one never reaches the error handlers: the request hangs until the Heroku
 * router gives up, and Node treats the rejection as unhandled.
 */

const log = require('../log');

const ROUTE_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const forwardRejection = handler =>
  typeof handler === 'function' && handler.length < 4
    ? (req, res, next) => {
        const result = handler(req, res, next);
        if (result && typeof result.catch === 'function') {
          result.catch(next);
        }
        return result;
      }
    : handler;

/** Makes the router pass the errors of its async route handlers to next(). */
const forwardAsyncErrors = router => {
  ROUTE_METHODS.forEach(method => {
    const register = router[method].bind(router);
    router[method] = (path, ...handlers) => register(path, ...handlers.map(forwardRejection));
  });
  return router;
};

/**
 * Answers JSON 500 for errors without an HTTP status of their own. Errors from
 * body-parser and other http-errors keep their status and go to Express.
 */
const respondToUnexpectedErrors = (err, req, res, next) => {
  if (res.headersSent || typeof err?.expose === 'boolean') {
    return next(err);
  }
  log.error(err, 'api-request-failed', { method: req.method, route: req.route?.path || req.path });
  return res.status(500).json({ error: 'Internal server error' });
};

module.exports = { forwardAsyncErrors, respondToUnexpectedErrors };
