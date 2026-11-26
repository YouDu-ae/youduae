/**
 * One read of Sharetribe's event log, shared by the consumers of a poll.
 *
 * Every events.query is billed as a heavy read, whatever it returns. Each
 * consumer used to ask for its own event types, which came to eight reads a
 * minute with nothing happening. Now a poll reads every event after a cursor
 * once, and each consumer standing at that cursor or later takes its share of
 * the same page. A consumer left behind, say by a failure, still gets a read
 * of its own, so it holds up nobody.
 */

const sequenceIdOf = event => event.attributes.sequenceId;

/**
 * @param {Object} integrationSdk
 * @returns {{read: (position: Object) => Promise<{events: Array, fullPage: boolean}>}}
 *   `read` takes what events.query takes, startAfterSequenceId or
 *   createdAtStart, and gives the events of every type after that point.
 */
const createEventFeed = integrationSdk => {
  const pages = [];
  let queue = Promise.resolve();

  const fetchPage = async position => {
    const response = await integrationSdk.events.query(position);
    const events = response?.data?.data || [];
    const perPage = response?.data?.meta?.perPage;
    return { events, fullPage: events.length > 0 && events.length === perPage };
  };

  // A page read after one sequence id holds every event after a later one, up
  // to its own last event; when the page is not full, that is all there was.
  const fromPages = after => {
    for (const page of pages) {
      const { events, fullPage } = page;
      const last = events.length > 0 ? sequenceIdOf(events[events.length - 1]) : page.after;
      if (page.after <= after && (after < last || !fullPage)) {
        return { events: events.filter(event => sequenceIdOf(event) > after), fullPage };
      }
    }
    return null;
  };

  const readNow = async position => {
    const after = position.startAfterSequenceId;
    if (typeof after !== 'number') {
      return fetchPage(position);
    }
    const shared = fromPages(after);
    if (shared) {
      return shared;
    }
    const page = await fetchPage(position);
    pages.push({ after, ...page });
    return page;
  };

  // One read at a time, so the next consumer finds the page the previous one
  // asked for instead of asking again.
  const read = position => {
    const result = queue.then(() => readNow(position));
    queue = result.catch(() => {});
    return result;
  };

  return { read };
};

module.exports = { createEventFeed };
