const { setImmediate: realSetImmediate } = jest.requireActual('timers');
const { startBackgroundJobs, stopBackgroundJobs } = require('./backgroundJobs');

const advance = async ms => {
  jest.advanceTimersByTime(ms);
  await new Promise(resolve => realSetImmediate(resolve));
};

const refused = () => new Error('connect ECONNREFUSED');

describe('startBackgroundJobs', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    stopBackgroundJobs();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('starts the jobs once the database is ready', async () => {
    const reminders = jest.fn();
    const poller = jest.fn();
    const alert = jest.fn();

    await startBackgroundJobs({
      initDatabase: jest.fn().mockResolvedValue(),
      start: [reminders, poller],
      alert,
    });

    expect(reminders).toHaveBeenCalledTimes(1);
    expect(poller).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });

  it('keeps trying after a failed start and tells the operator when it fails and when it recovers', async () => {
    const initDatabase = jest
      .fn()
      .mockRejectedValueOnce(refused())
      .mockRejectedValueOnce(refused())
      .mockRejectedValueOnce(refused())
      .mockResolvedValue();
    const poller = jest.fn();
    const alert = jest.fn().mockResolvedValue(true);

    await startBackgroundJobs({ initDatabase, start: [poller], alert });
    await advance(30 * 1000);
    expect(alert).not.toHaveBeenCalled();

    await advance(60 * 1000);
    expect(initDatabase).toHaveBeenCalledTimes(3);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toContain('ECONNREFUSED');
    expect(poller).not.toHaveBeenCalled();

    await advance(120 * 1000);
    expect(poller).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledTimes(2);
    expect(alert.mock.calls[1][0]).toContain('снова доступна');
  });

  it('says nothing to the operator about a start that failed once', async () => {
    const initDatabase = jest.fn().mockRejectedValueOnce(refused()).mockResolvedValue();
    const poller = jest.fn();
    const alert = jest.fn();

    await startBackgroundJobs({ initDatabase, start: [poller], alert });
    await advance(30 * 1000);

    expect(poller).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });

  it('stops retrying when the server shuts down', async () => {
    const initDatabase = jest.fn().mockRejectedValue(refused());

    await startBackgroundJobs({ initDatabase, start: [jest.fn()], alert: jest.fn() });
    stopBackgroundJobs();
    await advance(60 * 60 * 1000);

    expect(initDatabase).toHaveBeenCalledTimes(1);
  });
});
