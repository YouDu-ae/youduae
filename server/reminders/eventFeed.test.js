const { createEventFeed } = require('./eventFeed');

const event = (sequenceId, eventType = 'message/created') => ({
  attributes: { sequenceId, eventType },
});

const page = (sequenceIds, perPage = 100) => ({
  data: { data: sequenceIds.map(id => event(id)), meta: { perPage } },
});

const sequenceIds = result => result.events.map(e => e.attributes.sequenceId);

const feedOver = (...pages) => {
  const query = jest.fn();
  pages.forEach(response => query.mockResolvedValueOnce(response));
  return { query, feed: createEventFeed({ events: { query } }) };
};

describe('createEventFeed', () => {
  it('asks Sharetribe once for consumers at the same place', async () => {
    const { query, feed } = feedOver(page([11, 12]));

    const [first, second] = await Promise.all([
      feed.read({ startAfterSequenceId: 10 }),
      feed.read({ startAfterSequenceId: 10 }),
    ]);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith({ startAfterSequenceId: 10 });
    expect(sequenceIds(first)).toEqual([11, 12]);
    expect(sequenceIds(second)).toEqual([11, 12]);
  });

  it('serves a consumer further along from the page already read', async () => {
    const { query, feed } = feedOver(page([11, 12, 13]));

    await feed.read({ startAfterSequenceId: 10 });
    const later = await feed.read({ startAfterSequenceId: 12 });
    const atTheEnd = await feed.read({ startAfterSequenceId: 13 });

    expect(query).toHaveBeenCalledTimes(1);
    expect(sequenceIds(later)).toEqual([13]);
    expect(later.fullPage).toBe(false);
    expect(sequenceIds(atTheEnd)).toEqual([]);
  });

  it('reads on after a full page, since more events may be waiting', async () => {
    const { query, feed } = feedOver(page([11, 12], 2), page([13]));

    const first = await feed.read({ startAfterSequenceId: 10 });
    const next = await feed.read({ startAfterSequenceId: 12 });

    expect(first.fullPage).toBe(true);
    expect(query).toHaveBeenLastCalledWith({ startAfterSequenceId: 12 });
    expect(sequenceIds(next)).toEqual([13]);
  });

  it('gives a consumer left behind a read of its own', async () => {
    const { query, feed } = feedOver(page([21, 22]), page([16, 17, 21, 22]));

    await feed.read({ startAfterSequenceId: 20 });
    const behind = await feed.read({ startAfterSequenceId: 15 });

    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenLastCalledWith({ startAfterSequenceId: 15 });
    expect(sequenceIds(behind)).toEqual([16, 17, 21, 22]);
  });

  it('reads from a moment in time without sharing the page', async () => {
    const startedAt = new Date('2026-11-26T10:00:00Z');
    const { query, feed } = feedOver(page([30]), page([30]));

    await feed.read({ createdAtStart: startedAt });
    await feed.read({ createdAtStart: startedAt });

    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenCalledWith({ createdAtStart: startedAt });
  });

  it('keeps serving after a failed read', async () => {
    const query = jest
      .fn()
      .mockRejectedValueOnce(new Error('Sharetribe down'))
      .mockResolvedValueOnce(page([11]));
    const feed = createEventFeed({ events: { query } });

    await expect(feed.read({ startAfterSequenceId: 10 })).rejects.toThrow('Sharetribe down');
    const retry = await feed.read({ startAfterSequenceId: 10 });

    expect(sequenceIds(retry)).toEqual([11]);
  });
});
