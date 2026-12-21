jest.mock('../api-util/sdk', () => ({ typeHandlers: [] }));
jest.mock('sharetribe-flex-sdk', () => ({
  createInstance: jest.fn(),
  tokenStore: { memoryStore: jest.fn() },
}));
jest.mock('sharetribe-flex-integration-sdk', () => ({ createInstance: jest.fn() }));

const sdk = require('sharetribe-flex-sdk');
const integration = require('sharetribe-flex-integration-sdk');
process.env.REACT_APP_SHARETRIBE_SDK_CLIENT_ID = 'test-marketplace';
process.env.SHARETRIBE_SDK_CLIENT_SECRET = 'test-only';
process.env.REACT_APP_GOOGLE_CLIENT_ID = 'web-client';
process.env.INTEGRATION_API_CLIENT_ID = 'test-integration';
process.env.INTEGRATION_API_CLIENT_SECRET = 'test-only';
const mobileIdp = require('./auth/mobile-idp');

const profile = userType => ({ data: { data: { attributes: { profile: { publicData: { userType } } } } } });
const loginWithIdp = jest.fn();
const show = jest.fn();
const createWithIdp = jest.fn();
const lookup = jest.fn();
const run = async (handler, body = {}) => {
  const res = { status: jest.fn(() => res), json: jest.fn(() => res), end: jest.fn() };
  await handler({ body: { idpId: 'google', idpToken: 'test-id-token', ...body } }, res);
  return { status: res.status.mock.calls[0][0], data: res.json.mock.calls[0][0] };
};

beforeEach(() => {
  jest.resetAllMocks();
  sdk.tokenStore.memoryStore.mockReturnValue({
    getToken: () => ({ access_token: 'test-session' }),
    setToken: jest.fn(),
  });
  sdk.createInstance.mockReturnValue({ loginWithIdp, currentUser: { show, createWithIdp } });
  integration.createInstance.mockReturnValue({ users: { show: lookup } });
  show.mockResolvedValue(profile('customer'));
});

it('authenticates a performer using the marketplace Google client', async () => {
  const result = await run(mobileIdp.performer, { userType: 'customer', idpClientId: 'ios-client' });
  expect(loginWithIdp).toHaveBeenCalledWith({
    idpId: 'google',
    idpClientId: 'web-client',
    idpToken: 'test-id-token',
  });
  expect(result).toMatchObject({ status: 200, data: { userType: 'customer', isNewUser: false } });
});

it('uses the Pro Apple client for both registration and sign-in, including a repeat without a name', async () => {
  loginWithIdp.mockRejectedValueOnce({ status: 401 });
  const body = { idpId: 'apple', idpClientId: 'ae.youdu.mobile' };
  const result = await run(mobileIdp.performer, { ...body, firstName: 'Alex', lastName: 'Test' });
  expect(result).toMatchObject({ status: 200, data: { isNewUser: true } });
  expect(createWithIdp).toHaveBeenCalledWith(
    expect.objectContaining({
      idpId: 'apple',
      idpClientId: 'ae.youdu.pro',
      publicData: { userType: 'customer' },
    })
  );
  expect(await run(mobileIdp.performer, body)).toMatchObject({
    status: 200,
    data: { isNewUser: false },
  });
  expect(loginWithIdp).toHaveBeenCalledTimes(3);
  for (const [params] of loginWithIdp.mock.calls) {
    expect(params).toMatchObject({ idpId: 'apple', idpClientId: 'ae.youdu.pro' });
  }
  expect(createWithIdp).toHaveBeenCalledTimes(1);
});

it('refuses a token or email that is not a string before calling Sharetribe', async () => {
  const notString = { toString: 1 };
  expect((await run(mobileIdp.performer, { idpToken: notString })).status).toBe(400);
  expect((await run(mobileIdp, { email: notString })).status).toBe(400);
  expect((await run(mobileIdp, { idpClientId: notString })).status).toBe(400);
  expect(loginWithIdp).not.toHaveBeenCalled();
});

it('keeps Apple sign-in separate between the two mobile apps', async () => {
  const body = { idpId: 'apple', idpClientId: 'ae.youdu.pro' };
  expect((await run(mobileIdp, body)).status).toBe(400);
  expect(loginWithIdp).not.toHaveBeenCalled();
  show.mockResolvedValue(profile('provider'));
  expect((await run(mobileIdp.performer, body)).status).toBe(403);
  expect((await run(mobileIdp, { ...body, idpClientId: 'ae.youdu.mobile' })).status).toBe(200);
});

it('creates only a performer before signing in a new Pro user', async () => {
  loginWithIdp.mockRejectedValueOnce({ status: 401 });
  const result = await run(mobileIdp.performer, {
    firstName: 'Alex',
    publicData: { userType: 'provider' },
    privateData: { flag: true },
  });
  expect(createWithIdp).toHaveBeenCalledWith(
    expect.objectContaining({ firstName: 'Alex', publicData: { userType: 'customer' } })
  );
  expect(createWithIdp.mock.calls[0][0]).not.toHaveProperty('privateData');
  expect(loginWithIdp).toHaveBeenCalledTimes(2);
  expect(result).toMatchObject({ status: 200, data: { isNewUser: true } });
});

it('does not register an email already used by a task author', async () => {
  loginWithIdp.mockRejectedValueOnce({ status: 401 });
  lookup.mockResolvedValue(profile('provider'));
  const result = await run(mobileIdp.performer, { email: 'author@example.com' });
  expect(result).toMatchObject({ status: 403, data: { error: 'role_mismatch' } });
  expect(createWithIdp).not.toHaveBeenCalled();
});

it('never returns a Pro session for a task author or an unconfirmed role', async () => {
  show.mockResolvedValueOnce(profile('provider')).mockRejectedValueOnce(new Error('offline'));
  for (const status of [403, 503]) {
    const result = await run(mobileIdp.performer);
    expect(result.status).toBe(status);
    expect(result.data).not.toHaveProperty('access_token');
  }
});

it('keeps the original app restricted to task authors', async () => {
  expect((await run(mobileIdp, { userType: 'customer' })).status).toBe(403);
  expect((await run(mobileIdp.performer, { userType: 'provider' })).status).toBe(403);
  expect(loginWithIdp).not.toHaveBeenCalled();
  expect((await run(mobileIdp)).status).toBe(403);
  show.mockResolvedValue(profile('provider'));
  expect((await run(mobileIdp)).status).toBe(200);
});
