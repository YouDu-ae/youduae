/**
 * Reads Sharetribe's event log every 30 seconds. Consumers react to what
 * happens outside our code — task approvals and account deletions in Console,
 * deals completed on the site, chat messages from anywhere — and the archive
 * keeps every event past Sharetribe's 90-day retention. Each consumer keeps its
 * own place in event_cursors, so one of them failing or lagging does not hold
 * up the others, while a poll reads the log once for all of them (eventFeed).
 */

const db = require('../db');
const { notifyExecutorsAboutListing } = require('../api-util/notifyListingPublished');
const { sendAccountEmail } = require('../api-util/accountEmails');
const { markCompletedDealsChanged } = require('../api-util/completedDeals');
const { createIntegrationSdk } = require('./context');
const { createEventFeed } = require('./eventFeed');
const { processApprovalEvents } = require('./listingApprovals');
const { processDeletionEvents } = require('./accountDeletions');
const { processArchiveEvents } = require('./eventArchive');
const { processCompletionEvents } = require('./listingCompletions');
const { processMessageEvents } = require('./messageNotifications');
const { sendOperatorAlert } = require('../api-util/operatorAlert');

// Every read is billed, and chat and review pushes wait for the next one.
// Sharetribe asks integrations that need a quick reaction not to poll more
// often than every 10–30 seconds.
const POLL_INTERVAL_MS = 30 * 1000;

// Pushes written during a restart wait this long, so it stays short.
const STARTUP_DELAY_MS = 20 * 1000;

// A backlog after downtime is drained in one tick, but never unboundedly.
const MAX_PAGES_PER_TICK = 10;

// Nothing on the site shows that notifications stopped going out, so a watch
// tells the operator. A poll still running after this long is stuck, not slow,
const STUCK_AFTER_MS = 10 * 60 * 1000;
// and failing this long without one good poll is an outage, not a blip.
const FAILING_AFTER_MS = 15 * 60 * 1000;
const WATCH_INTERVAL_MS = 5 * 60 * 1000;

const buildConsumers = integrationSdk =>
  [
    {
      name: 'approvals',
      enabled: process.env.LISTING_APPROVAL_POLLER !== 'false',
      run: feed =>
        processApprovalEvents({ integrationSdk, db, feed, notify: notifyExecutorsAboutListing }),
      isWorthLogging: result => result.approvals > 0 || result.publications > 0,
    },
    {
      name: 'deletions',
      enabled: process.env.ACCOUNT_DELETION_POLLER !== 'false',
      run: feed => processDeletionEvents({ integrationSdk, db, feed, sendEmail: sendAccountEmail }),
      isWorthLogging: result => result.events > 0,
    },
    {
      name: 'completions',
      enabled: process.env.LISTING_COMPLETION_POLLER !== 'false',
      run: feed =>
        processCompletionEvents({
          integrationSdk,
          db,
          feed,
          onDealsChanged: markCompletedDealsChanged,
        }),
      isWorthLogging: result => result.completions > 0,
    },
    {
      name: 'messages',
      enabled: process.env.MESSAGE_NOTIFICATION_POLLER !== 'false',
      lane: 'chat',
      run: feed => processMessageEvents({ integrationSdk, db, feed }),
      isWorthLogging: result => result.notified > 0 || result.failed > 0,
    },
    {
      name: 'archive',
      enabled: process.env.EVENT_ARCHIVE_POLLER !== 'false',
      run: feed => processArchiveEvents({ integrationSdk, db, feed }),
      isWorthLogging: result => result.archived > 0,
    },
  ]
    .filter(consumer => consumer.enabled)
    .map(consumer => ({ lane: 'main', ...consumer }));

let timers = [];

const drain = async (consumer, feed) => {
  try {
    for (let page = 0; page < MAX_PAGES_PER_TICK; page++) {
      const result = await consumer.run(feed);
      if (consumer.isWorthLogging(result)) {
        console.log(`[${consumer.name}] итог:`, JSON.stringify(result));
      }
      if (!result.fullPage) break;
    }
    consumer.failingSince = null;
  } catch (error) {
    // A broken consumer must never take the web server down with it.
    consumer.failingSince = consumer.failingSince || Date.now();
    consumer.lastError = error.message;
    console.error(`[${consumer.name}] сбой опроса:`, error.message);
  }
};

const minutesSince = (time, now) => Math.round((now - time) / 60000);

const problemsOf = (lanes, consumers, now) => [
  ...lanes
    .filter(lane => lane.running && now - lane.startedAt >= STUCK_AFTER_MS)
    .map(
      lane =>
        `опрос (${lane.consumers.map(consumer => consumer.name).join(', ')}) не завершается ${minutesSince(
          lane.startedAt,
          now
        )} мин`
    ),
  ...consumers
    .filter(consumer => consumer.failingSince && now - consumer.failingSince >= FAILING_AFTER_MS)
    .map(
      consumer =>
        `${consumer.name} падает ${minutesSince(consumer.failingSince, now)} мин: ${consumer.lastError}`
    ),
];

/** One message when polling breaks down and one when it works again, not one every check. */
const watch = (lanes, consumers) => {
  let alerted = false;

  return async () => {
    const problems = problemsOf(lanes, consumers, Date.now());
    if (problems.length > 0 && !alerted) {
      alerted = true;
      console.error('[events] сторож:', problems.join('; '));
      await sendOperatorAlert(
        `⚠️ YouDu: обработка событий Sharetribe остановилась — ${problems.join('; ')}. ` +
          'Пока это так, не уходят уведомления об откликах и сообщениях. Обычно помогает перезапуск сервера.'
      );
    } else if (problems.length === 0 && alerted) {
      alerted = false;
      console.log('[events] сторож: обработка событий снова идёт');
      await sendOperatorAlert('✅ YouDu: обработка событий Sharetribe снова идёт.');
    }
  };
};

/**
 * Chat has a lane of its own, so a slow sweep such as telling every specialist
 * about an approved task never holds back a chat push. Both lanes take their
 * events from the same feed, so a poll still reads the log once.
 */
const startPolling = (integrationSdk, consumers) => {
  const lanes = [...new Set(consumers.map(consumer => consumer.lane))].map(name => ({
    consumers: consumers.filter(consumer => consumer.lane === name),
    running: false,
  }));

  const runLane = async (lane, feed) => {
    lane.running = true;
    lane.startedAt = Date.now();
    try {
      for (const consumer of lane.consumers) {
        await drain(consumer, feed);
      }
    } finally {
      lane.running = false;
    }
  };

  const tick = () => {
    const feed = createEventFeed(integrationSdk);
    // A slow lane must not stack up behind itself.
    lanes.filter(lane => !lane.running).forEach(lane => runLane(lane, feed));
  };

  timers.push(
    setTimeout(() => {
      tick();
      timers.push(setInterval(tick, POLL_INTERVAL_MS));
    }, STARTUP_DELAY_MS)
  );
  timers.push(setInterval(watch(lanes, consumers), WATCH_INTERVAL_MS));
};

const startEventPoller = () => {
  const integrationSdk = createIntegrationSdk();
  if (!integrationSdk) {
    console.log('[events] нет ключей Integration API, опрос событий не запущен');
    return;
  }

  const consumers = buildConsumers(integrationSdk);
  if (consumers.length === 0) {
    console.log('[events] все потребители событий выключены');
    return;
  }

  startPolling(integrationSdk, consumers);
  console.log(
    `[events] опрос событий запущен раз в ${POLL_INTERVAL_MS / 1000} с: ${consumers
      .map(consumer => consumer.name)
      .join(', ')}`
  );
};

const stopEventPoller = () => {
  timers.forEach(timer => {
    clearTimeout(timer);
    clearInterval(timer);
  });
  timers = [];
};

module.exports = { startEventPoller, stopEventPoller };
