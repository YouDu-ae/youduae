const mockMessages = jest.fn();
const mockApprovals = jest.fn();
const mockEventsQuery = jest.fn();

jest.mock('../db', () => ({}));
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
});
