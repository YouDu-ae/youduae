jest.mock('../db', () => ({
  registerDeviceToken: jest.fn(async () => {}),
  unregisterDeviceToken: jest.fn(async () => null),
}));
jest.mock('./send-notification', () => ({
  sendBadgeUpdate: jest.fn(),
  clearBadge: jest.fn(),
}));

const db = require('../db');
const { sendBadgeUpdate, clearBadge } = require('./send-notification');
const registerDeviceToken = require('./register-device-token');

const call = async (body, authUserId = null) => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.end = jest.fn(() => res);
  await registerDeviceToken({ body, authUserId }, res);
  return res;
};

describe('POST /api/register-device-token', () => {
  beforeEach(() => {
    db.registerDeviceToken.mockClear();
    db.unregisterDeviceToken.mockClear();
    sendBadgeUpdate.mockClear();
    clearBadge.mockClear();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    console.log.mockRestore();
  });

  it('binds the token to the signed-in account', async () => {
    const res = await call({ token: 'fcm-1', platform: 'ios' }, 'user-1');

    expect(db.registerDeviceToken).toHaveBeenCalledWith({
      userId: 'user-1',
      token: 'fcm-1',
      platform: 'ios',
      badge: false,
      app: null,
    });
    expect(sendBadgeUpdate).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('marks a YouDu Pro install, so new-task alerts can find it', async () => {
    await call({ token: 'fcm-1', platform: 'ios', badge: true, app: 'pro' }, 'user-1');

    expect(db.registerDeviceToken).toHaveBeenCalledWith(expect.objectContaining({ app: 'pro' }));
  });

  it('ignores an app name it does not know', async () => {
    await call({ token: 'fcm-1', platform: 'ios', app: 'pro; DROP TABLE' }, 'user-1');

    expect(db.registerDeviceToken).toHaveBeenCalledWith(expect.objectContaining({ app: null }));
  });

  // The app is open while it registers and sets its own icon; a badge-only
  // push would reach it as an empty alert.
  it("lets a build that reports reads follow the server's unread badge, without a push now", async () => {
    await call({ token: 'fcm-1', platform: 'ios', badge: true }, 'user-1');

    expect(db.registerDeviceToken).toHaveBeenCalledWith(expect.objectContaining({ badge: true }));
    expect(sendBadgeUpdate).not.toHaveBeenCalled();
  });

  it('refuses to bind a token without a sign-in', async () => {
    const res = await call({ token: 'fcm-1', platform: 'ios' });

    expect(db.registerDeviceToken).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('drops the token on sign-out even when the session has already expired', async () => {
    const res = await call({ token: 'fcm-1', platform: 'ios', unregister: true });

    expect(db.unregisterDeviceToken).toHaveBeenCalledWith('fcm-1');
    expect(db.registerDeviceToken).not.toHaveBeenCalled();
    expect(clearBadge).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('clears the icon badge of the phone that signs out', async () => {
    db.unregisterDeviceToken.mockResolvedValueOnce({ platform: 'ios', badge: true });

    await call({ token: 'fcm-1', unregister: true });

    expect(clearBadge).toHaveBeenCalledWith({ token: 'fcm-1', platform: 'ios', badge: true });
  });

  it('rejects a request without a token', async () => {
    const res = await call({ platform: 'ios' }, 'user-1');

    expect(res.status).toHaveBeenCalledWith(400);
    expect(db.registerDeviceToken).not.toHaveBeenCalled();
  });
});
