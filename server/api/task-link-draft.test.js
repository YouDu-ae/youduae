const mockOpenTaskLinkDraft = jest.fn();
jest.mock('../db', () => ({ openTaskLinkDraft: (...args) => mockOpenTaskLinkDraft(...args) }));

const handler = require('./task-link-draft');

const call = async token => {
  const res = {};
  res.set = jest.fn(() => res);
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  await handler({ params: { token } }, res);
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0], res };
};

describe('GET /api/task-drafts/:token', () => {
  beforeEach(() => {
    mockOpenTaskLinkDraft.mockReset();
  });

  it('gives the wizard the fields of the prepared task', async () => {
    const fields = { title: 'Почистить кондиционер', category: 'repairs_main' };
    mockOpenTaskLinkDraft.mockResolvedValue(fields);

    const { status, body, res } = await call('tok_abcdefghijklmnopqrst');

    expect(mockOpenTaskLinkDraft).toHaveBeenCalledWith('tok_abcdefghijklmnopqrst');
    expect(status).toBe(200);
    expect(body).toEqual({ fields });
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('answers 404 once the link has expired', async () => {
    mockOpenTaskLinkDraft.mockResolvedValue(null);

    expect((await call('tok_abcdefghijklmnopqrst')).status).toBe(404);
  });

  it('does not look up anything that cannot be a token', async () => {
    expect((await call('short')).status).toBe(404);
    expect((await call("tok'; DROP TABLE x; --")).status).toBe(404);
    expect(mockOpenTaskLinkDraft).not.toHaveBeenCalled();
  });

  it('answers 500 when the database fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockOpenTaskLinkDraft.mockRejectedValue(new Error('connection lost'));

    expect((await call('tok_abcdefghijklmnopqrst')).status).toBe(500);
    console.error.mockRestore();
  });
});
