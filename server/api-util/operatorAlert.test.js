const { sendOperatorAlert } = require('./operatorAlert');

describe('sendOperatorAlert', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv, TELEGRAM_BOT_TOKEN: 'bot-token', TELEGRAM_ADMIN_CHAT_ID: '42' };
    global.fetch = jest.fn().mockResolvedValue({ json: async () => ({ ok: true }) });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('writes to the operator chat without the database address', async () => {
    const sent = await sendOperatorAlert(
      'База недоступна: connect to postgres://user:secret@db.example.com:5432/app failed'
    );

    expect(sent).toBe(true);
    const [url, request] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/botbot-token/sendMessage');
    const body = JSON.parse(request.body);
    expect(body.chat_id).toBe('42');
    expect(body.text).toContain('<database url>');
    expect(body.text).not.toContain('secret');
  });

  it('reports that nothing was sent when Telegram is not set up', async () => {
    delete process.env.TELEGRAM_ADMIN_CHAT_ID;

    await expect(sendOperatorAlert('test')).resolves.toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('never throws, even when Telegram cannot be reached', async () => {
    global.fetch.mockRejectedValue(new Error('network down'));

    await expect(sendOperatorAlert('test')).resolves.toBe(false);
  });
});
