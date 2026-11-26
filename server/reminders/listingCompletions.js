/**
 * Marks a task completed whenever its deal reaches transition/complete.
 *
 * The app's endpoint writes the mark at once; the site and Console complete
 * deals without it. Reading transaction/transitioned events catches every
 * completion within half a minute, and markListingCompleted is idempotent, so
 * the app's completions passing through here again change nothing.
 *
 * A deal completed or reviewed also changes the ratings and counts read from
 * the list of completed deals, so that list is told to refresh.
 */

const { markListingCompleted, listingIdFromTransaction } = require('../api-util/listingCompletion');
const { isCompletedOrBeyond } = require('../api-util/assignmentState');
const { createEventFeed } = require('./eventFeed');

const CURSOR_NAME = 'listing-completions';

const isCompletion = event => {
  const { eventType, resource } = event.attributes || {};
  return (
    eventType === 'transaction/transitioned' &&
    resource?.attributes?.lastTransition === 'transition/complete'
  );
};

/**
 * @returns {Promise<{events: number, completions: number, failed: number, fullPage: boolean}>}
 */
const processCompletionEvents = async ({
  integrationSdk,
  db,
  feed = createEventFeed(integrationSdk),
  onDealsChanged = () => {},
  log = console.log,
}) => {
  const cursor = await db.getOrStartEventCursor(CURSOR_NAME);
  const position =
    cursor.sequenceId !== null
      ? { startAfterSequenceId: cursor.sequenceId }
      : { createdAtStart: new Date(cursor.updatedAt) };

  const page = await feed.read(position);
  const events = page.events.filter(
    event => event.attributes?.eventType === 'transaction/transitioned'
  );
  const result = { events: events.length, completions: 0, failed: 0, fullPage: page.fullPage };

  if (
    events.some(event => isCompletedOrBeyond(event.attributes.resource?.attributes?.lastTransition))
  ) {
    onDealsChanged();
  }

  for (const event of events) {
    if (!isCompletion(event)) continue;
    result.completions += 1;

    const listingId = listingIdFromTransaction(event.attributes.resource);
    try {
      const outcome = await markListingCompleted(integrationSdk, listingId);
      log(`[completions] ${listingId}: ${outcome}`);
    } catch (error) {
      // One task that cannot be marked must not hold up the rest.
      result.failed += 1;
      log(`[completions] ${listingId}: сбой — ${error.message}`);
    }
  }

  const last = page.events[page.events.length - 1];
  if (last) {
    await db.saveEventCursor(CURSOR_NAME, last.attributes.sequenceId);
  }
  return result;
};

module.exports = { processCompletionEvents, isCompletion, CURSOR_NAME };
