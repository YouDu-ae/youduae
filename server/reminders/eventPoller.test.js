const mockMessages = jest.fn();
const mockApprovals = jest.fn();
const mockEventsQuery = jest.fn();
const mockAlert = jest.fn();

jest.mock('../db', () => ({}));
jest.mock('../api-util/operatorAlert', () => ({
  sendOperatorAlert: (...args) => mockAlert(...args),
}));
jest.mock('../api-util/notifyListingPublished', () => ({ notifyExecutorsAboutListing: jest.fn() }));
jest.mock('../api-util/accountEmails', () => ({ sendAccountEmail: jest.fn() }));
jest.mock('../api-util/completedDeals', () => ({ markCompletedDealsChanged: jest.fn() }));
jest.mock('./context', () => ({
  createIntegrationSdk: () => ({ events: { query: (...args) => mockEventsQuery(...args) } }),
}));
jest.mock('./messageNotifications', () => ({
  processMessageEvents: (...args) => mockMessages(...args),
}));
jest.mock('./listingApprovals', () => ({
  processApprovalEvents: (...args) => mockApprovals(...args),
}));
jest.mock('./accountDeletions', () => ({
  processDeletionEvents: async () => ({ events: 0, fullPage: false }),
}));
jest.mock('./eventArchive', () => ({
  processArchiveEvents: async () => ({ archived: 0, fullPage: false }),
}));
jest.mock('./listingCompletions', () => ({
  processCompletionEvents: async () => ({ completions: 0, fullPage: false }),
}));

const { setImmediate: realSetImmediate } = jest.requireActual('timers');
const { startEventPoller, stopEventPoller } = require('./eventPoller');

const advance = async ms => {
  jest.advanceTimersByTime(ms);
  await new Promise(resolve => realSetImmediate(resolve));
};

// A consumer reading the log from the same place as every other one.
const readingFromFive = async ({ feed }) => {
  await feed.read({ startAfterSequenceId: 5 });
  return { notified: 0, failed: 0, approvals: 0, fullPage: false };
};

describe('startEventPoller', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    mockMessages.mockReset().mockResolvedValue({ notified: 0, failed: 0, fullPage: false });
    mockApprovals.mockReset().mockResolvedValue({ approvals: 0, fullPage: false });
    mockEventsQuery.mockReset().mockResolvedValue({ data: { data: [], meta: { perPage: 100 } } });
    mockAlert.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    stopEventPoller();
    jest.useRealTimers();
    console.log.mockRestore();
  });

  it('reads every 30 seconds, chat messages included', async () => {
    startEventPoller();

    await advance(20 * 1000);
    expect(mockMessages).toHaveBeenCalledTimes(1);
    expect(mockApprovals).toHaveBeenCalledTimes(1);

    for (let step = 0; step < 3; step++) {
      await advance(30 * 1000);
    }
    expect(mockMessages).toHaveBeenCalledTimes(4);
    expect(mockApprovals).toHaveBeenCalledTimes(4);
  });

  it('keeps reading chat messages while the other consumers are busy', async () => {
    let finishApprovals;
    mockApprovals.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishApprovals = () => resolve({ approvals: 0, fullPage: false });
        })
    );
    startEventPoller();

    await advance(20 * 1000);
    await advance(30 * 1000);
    await advance(30 * 1000);

    expect(mockMessages).toHaveBeenCalledTimes(3);
    expect(mockApprovals).toHaveBeenCalledTimes(1);
    finishApprovals();
  });

  it('asks Sharetribe once a poll for consumers standing at the same place', async () => {
    mockMessages.mockImplementation(readingFromFive);
    mockApprovals.mockImplementation(readingFromFive);
    startEventPoller();

    await advance(20 * 1000);
    expect(mockEventsQuery).toHaveBeenCalledTimes(1);
    expect(mockEventsQuery).toHaveBeenCalledWith({ startAfterSequenceId: 5 });

    await advance(30 * 1000);
    expect(mockEventsQuery).toHaveBeenCalledTimes(2);
  });

  const FIVE_MINUTES = 5 * 60 * 1000;

  it('tells the operator about a poll that hangs, and once more when polling is back', async () => {
    let finishApprovals;
    mockApprovals.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishApprovals = () => resolve({ approvals: 0, fullPage: false });
        })
    );
    jest.spyOn(console, 'error').mockImplementation(() => {});
    startEventPoller();

    await advance(20 * 1000);
    await advance(FIVE_MINUTES);
    await advance(FIVE_MINUTES);
    expect(mockAlert).not.toHaveBeenCalled();

    await advance(FIVE_MINUTES);
    expect(mockAlert).toHaveBeenCalledTimes(1);
    expect(mockAlert.mock.calls[0][0]).toContain('approvals');

    // Every later check while it hangs stays quiet.
    await advance(FIVE_MINUTES - 20 * 1000);
    expect(mockAlert).toHaveBeenCalledTimes(1);

    finishApprovals();
    await advance(20 * 1000);
    await advance(FIVE_MINUTES);
    expect(mockAlert).toHaveBeenCalledTimes(2);
    expect(mockAlert.mock.calls[1][0]).toContain('снова идёт');
    console.error.mockRestore();
  });

  it('tells the operator about a consumer that keeps failing, not about one failure', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockMessages.mockRejectedValue(new Error('Integration API answered 503'));
    startEventPoller();

    await advance(20 * 1000);
    for (let step = 0; step < 3; step++) {
      await advance(FIVE_MINUTES);
    }
    expect(mockAlert).not.toHaveBeenCalled();

    await advance(FIVE_MINUTES);
    expect(mockAlert).toHaveBeenCalledTimes(1);
    expect(mockAlert.mock.calls[0][0]).toContain('messages падает');
    expect(mockAlert.mock.calls[0][0]).toContain('Integration API answered 503');

    mockMessages.mockResolvedValue({ notified: 0, failed: 0, fullPage: false });
    await advance(30 * 1000);
    await advance(FIVE_MINUTES);
    expect(mockAlert).toHaveBeenCalledTimes(2);
    expect(mockAlert.mock.calls[1][0]).toContain('снова идёт');
    console.error.mockRestore();
  });
});
