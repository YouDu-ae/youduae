/**
 * Who sent a request: the visitor's address for rate limits, and whether the
 * request is the server calling itself during server-side rendering.
 */

const { BlockList, isIP } = require('net');

// Cloudflare's published edge ranges, https://www.cloudflare.com/ips/ (checked 04.12.2026).
const CLOUDFLARE_IPV4 = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
];
const CLOUDFLARE_IPV6 = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

const cloudflare = new BlockList();
const addRanges = (ranges, type) =>
  ranges.forEach(range => {
    const [network, prefix] = range.split('/');
    cloudflare.addSubnet(network, Number(prefix), type);
  });
addRanges(CLOUDFLARE_IPV4, 'ipv4');
addRanges(CLOUDFLARE_IPV6, 'ipv6');

const isCloudflare = address => {
  const version = isIP(address);
  return version !== 0 && cloudflare.check(address, version === 4 ? 'ipv4' : 'ipv6');
};

/**
 * Heroku's router appends the address that connected to it, so the last
 * X-Forwarded-For entry is the one value a client cannot spoof. youdu.ae is
 * behind Cloudflare, which makes that entry a Cloudflare edge; only then is
 * CF-Connecting-IP, Cloudflare's record of the visitor, trusted.
 */
const clientIp = req => {
  const forwarded = req.headers['x-forwarded-for'];
  const last = typeof forwarded === 'string' ? forwarded.split(',').pop().trim() : '';
  if (!last) {
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }
  const visitor = req.headers['cf-connecting-ip'];
  const visitorIp = typeof visitor === 'string' ? visitor.trim() : '';
  return isCloudflare(last) && isIP(visitorIp) ? visitorIp : last;
};

/**
 * Server-side rendering calls the app's own API over loopback. Everything from
 * outside arrives through Heroku's router, which always adds X-Forwarded-For.
 */
const isLoopbackRequest = req => {
  if (req.headers['x-forwarded-for']) {
    return false;
  }
  const address = (req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  return address === '::1' || address.startsWith('127.');
};

module.exports = { clientIp, isLoopbackRequest, isCloudflare };
