const { clientIp, isCloudflare, isLoopbackRequest } = require('./clientAddress');

const request = ({ forwarded, visitor, remoteAddress = '10.1.2.3', ip } = {}) => ({
  headers: {
    ...(forwarded ? { 'x-forwarded-for': forwarded } : {}),
    ...(visitor ? { 'cf-connecting-ip': visitor } : {}),
  },
  socket: { remoteAddress },
  ip,
});

describe('client address for rate limits', () => {
  it('takes the visitor from Cloudflare when the request came through a Cloudflare edge', () => {
    expect(clientIp(request({ forwarded: '203.0.113.7, 172.70.1.2', visitor: '203.0.113.7' }))).toBe(
      '203.0.113.7'
    );
    expect(clientIp(request({ forwarded: '2a06:98c0::1', visitor: '2001:db8::42' }))).toBe(
      '2001:db8::42'
    );
  });

  it('ignores a CF-Connecting-IP sent straight to Heroku, where anyone can set it', () => {
    expect(clientIp(request({ forwarded: '198.51.100.9', visitor: '203.0.113.7' }))).toBe(
      '198.51.100.9'
    );
  });

  it('keeps the edge address when Cloudflare sent no usable visitor', () => {
    expect(clientIp(request({ forwarded: '162.158.1.1' }))).toBe('162.158.1.1');
    expect(clientIp(request({ forwarded: '162.158.1.1', visitor: 'not an address' }))).toBe(
      '162.158.1.1'
    );
  });

  it('falls back to the socket address without X-Forwarded-For', () => {
    expect(clientIp(request({ ip: '127.0.0.1' }))).toBe('127.0.0.1');
  });

  it('knows Cloudflare ranges', () => {
    expect(isCloudflare('104.16.0.1')).toBe(true);
    expect(isCloudflare('2606:4700::6810:1')).toBe(true);
    expect(isCloudflare('203.0.113.7')).toBe(false);
    expect(isCloudflare('garbage')).toBe(false);
  });
});

describe('requests the server makes to itself', () => {
  it('recognises loopback without a proxy header', () => {
    expect(isLoopbackRequest(request({ remoteAddress: '127.0.0.1' }))).toBe(true);
    expect(isLoopbackRequest(request({ remoteAddress: '::ffff:127.0.0.1' }))).toBe(true);
    expect(isLoopbackRequest(request({ remoteAddress: '::1' }))).toBe(true);
  });

  it('treats everything that came through the router as outside', () => {
    expect(isLoopbackRequest(request({ remoteAddress: '10.1.2.3' }))).toBe(false);
    expect(
      isLoopbackRequest(request({ remoteAddress: '127.0.0.1', forwarded: '203.0.113.7' }))
    ).toBe(false);
  });
});
