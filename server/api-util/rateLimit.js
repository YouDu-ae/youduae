/**
 * Rate limiters for the custom API routes.
 *
 * Limits are deliberately generous: mobile carriers in the UAE put many users
 * behind a single NAT address, so a strict per-IP budget would lock out real
 * visitors before it stopped a bot. The goal here is to cap runaway clients and
 * scripted abuse, not to shape normal traffic. The key is the visitor's address
 * (clientAddress.js); the server's own calls during rendering are not counted.
 */

const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { clientIp, isLoopbackRequest } = require('./clientAddress');

const MINUTE = 60 * 1000;

// Logs keep a short digest, not the visitor's address.
const keyDigest = key =>
  crypto
    .createHash('sha256')
    .update(String(key))
    .digest('hex')
    .slice(0, 8);

const createLimiter = ({ windowMs, limit, message, skip }) =>
  rateLimit({
    windowMs,
    limit,
    skip: req => isLoopbackRequest(req) || (skip ? skip(req) : false),
    keyGenerator: clientIp,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Custom keyGenerator handles the proxy chain, so the built-in checks for
    // permissive trust-proxy settings and IP fallbacks do not apply.
    validate: { trustProxy: false, keyGeneratorIpFallback: false, xForwardedForHeader: false },
    handler: (req, res) => {
      console.warn(`🚫 Rate limit hit: key ${keyDigest(clientIp(req))} ${req.method} ${req.baseUrl}${req.path}`);
      res.status(429).json({ error: message });
    },
  });

// Webhooks are called by Telegram's servers, not by browsers, and their volume
// is driven by bot activity rather than by visitors.
const isWebhook = req => req.path.includes('/webhook');

/** Broad backstop for every custom endpoint. Roughly two requests per second. */
const apiLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 600,
  message: 'Слишком много запросов. Попробуйте через несколько минут.',
  skip: isWebhook,
});

/**
 * Endpoints that fan out to several Sharetribe calls. These are cached, so a
 * legitimate visitor rarely reaches the upstream API at all. Sized for several
 * visitors sharing one carrier NAT address.
 */
const expensiveLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 120,
  message: 'Слишком много запросов к поиску. Подождите немного.',
});

/** Endpoints that write data, send messages, or cost money per call. */
const writeLimiter = createLimiter({
  windowMs: 10 * MINUTE,
  limit: 60,
  message: 'Слишком много попыток. Подождите несколько минут.',
});

/** Google Places is billed per request. */
const placesLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 150,
  message: 'Слишком много запросов к поиску адреса.',
});

/**
 * Opening a voice conversation bills OpenAI straight away. The real budget is
 * per user in the database; this only stops one address from churning sessions.
 */
const voiceSessionLimiter = createLimiter({
  windowMs: 10 * MINUTE,
  limit: 10,
  message: 'Слишком много голосовых сессий. Попробуйте позже.',
});

/** A conversation makes a handful of tool calls; this caps a looping client. */
const voiceToolLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 120,
  message: 'Слишком много запросов голосового помощника.',
});

/**
 * The ChatGPT plugin. Every ChatGPT user reaches us from OpenAI's few
 * addresses, so this caps a looping client rather than one person.
 */
const mcpLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 600,
  message: 'Too many requests to the YouDu plugin. Try again in a few minutes.',
});

module.exports = {
  apiLimiter,
  mcpLimiter,
  expensiveLimiter,
  writeLimiter,
  placesLimiter,
  voiceSessionLimiter,
  voiceToolLimiter,
  clientIp,
};
