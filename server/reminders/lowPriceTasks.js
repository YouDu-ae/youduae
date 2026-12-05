/**
 * Tells a task author when nobody has answered a task priced below what
 * specialists usually ask, and which price would get answers.
 *
 * Three in four first offers arrive within three hours of a task going out to
 * specialists. A task still unanswered after that rarely hears from anyone,
 * and its price is the one thing the author can change in a minute.
 *
 * One reminder per task (reminder_log). An author hears about one task per
 * sweep at most: three cheap tasks make three reminders an hour apart rather
 * than three at once.
 *
 * By e-mail, linking to the task page, where one click sets the recommended
 * price. By push instead once config.lowPricePush is on (see context.js).
 */
const db = require('../db');
const { sendNotificationToUser } = require('../api/send-notification');
const { sendDealEmail } = require('../api-util/dealEmails');
const { formatAed, formatRange, getPriceHint } = require('../api-util/priceHints');
const { config, createIntegrationSdk, listingUrl } = require('./context');

const REMINDER_TYPE = 'low_price';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const queryPages = async (queryFn, params) => {
  const data = [];
  const included = [];
  let page = 1;

  for (;;) {
    const response = await queryFn({ ...params, page, perPage: 100 });
    data.push(...response.data.data);
    included.push(...(response.data.included || []));

    const { meta } = response.data;
    if (!meta || page >= meta.totalPages) break;
    page += 1;
  }

  return { data, included };
};

/**
 * When specialists heard about the task. The new-task alert is stamped on
 * approval, which can come hours after the task was written.
 */
const announcedAt = listing =>
  new Date(listing.attributes.metadata?.telegramNotifiedAt || listing.attributes.createdAt).getTime();

const fetchSilentTasks = async (integrationSdk, now) => {
  const createdAtStart = new Date(now - config.lowPriceMaxAgeDays * DAY_MS);
  const [listings, transactions] = await Promise.all([
    queryPages(params => integrationSdk.listings.query(params), {
      states: ['published'],
      createdAtStart,
      include: ['author'],
    }),
    // An offer is always younger than its task, so the same bound covers them.
    queryPages(params => integrationSdk.transactions.query(params), {
      createdAtStart,
      include: ['listing'],
    }),
  ]);

  const answered = new Set(
    transactions.data
      .map(transaction => transaction.relationships?.listing?.data?.id?.uuid)
      .filter(Boolean)
  );
  const users = new Map(
    listings.included.filter(item => item.type === 'user').map(user => [user.id.uuid, user])
  );

  return listings.data
    .filter(listing => !answered.has(listing.id.uuid))
    .filter(listing => !listing.attributes.publicData?.hired)
    .filter(listing => now - announcedAt(listing) >= config.lowPriceAfterHours * HOUR_MS)
    .map(listing => {
      const { title, price, publicData = {} } = listing.attributes;
      const authorId = listing.relationships?.author?.data?.id?.uuid;
      return {
        listingId: listing.id.uuid,
        title,
        // Tasks from older iOS app builds only carry publicData.category.
        category: publicData.categoryLevel1 || publicData.category,
        subcategory: publicData.categoryLevel2 || null,
        price: price?.currency === 'AED' && price.amount > 0 ? price.amount / 100 : null,
        announcedAt: announcedAt(listing),
        authorId,
        author: users.get(authorId) || null,
      };
    })
    .filter(task => task.authorId && task.category && task.price);
};

const belowUsualPrice = async tasks => {
  const due = [];
  for (const task of tasks) {
    const hint = await getPriceHint({ category: task.category, subcategory: task.subcategory });
    if (hint && task.price < hint.recommended) {
      due.push({ ...task, hint });
    }
  }
  return due.sort((a, b) => a.announcedAt - b.announcedAt);
};

const reachableEmail = user => {
  const attributes = user?.attributes;
  return attributes?.email && !attributes.deleted && !attributes.banned ? attributes.email : null;
};

const firstName = user =>
  user?.attributes?.profile?.firstName || user?.attributes?.profile?.displayName || '';

/** 'push', 'email', or null when there is nowhere to send it. */
const deliver = async task => {
  if (config.lowPricePush) {
    const push = await sendNotificationToUser(
      task.authorId,
      {
        title: `Откликов на «${task.title}» пока нет`,
        body: `Обычно мастера предлагают за такие задания ${formatRange(
          task.hint
        )}. Рекомендованная цена — от ${formatAed(task.hint.recommended)}.`,
      },
      { type: 'price_hint', listingId: task.listingId, dedupeKey: `price_hint_${task.listingId}` }
    );
    if (push.success) return 'push';
  }

  const email = reachableEmail(task.author);
  if (!email) return null;

  const sent = await sendDealEmail('price', email, {
    recipientName: firstName(task.author),
    listingTitle: task.title,
    price: formatAed(task.price),
    range: formatRange(task.hint),
    recommended: formatAed(task.hint.recommended),
    listingUrl: listingUrl(task.listingId),
    emailVerified: task.author.attributes.emailVerified,
  });
  return sent ? 'email' : null;
};

const runLowPriceTasks = async ({ dryRun = false, log = console.log } = {}) => {
  if (!config.lowPriceEnabled) {
    return { skipped: 'disabled' };
  }

  const integrationSdk = createIntegrationSdk();
  if (!integrationSdk) {
    return { skipped: 'missing-integration-credentials' };
  }

  const due = await belowUsualPrice(await fetchSilentTasks(integrationSdk, Date.now()));
  log(`[low_price] заданий без откликов с ценой ниже обычной: ${due.length}`);

  const told = new Set();
  const result = { candidates: due.length, sent: 0, byPush: 0, byEmail: 0, alreadySent: 0, unreachable: 0, failed: 0 };

  for (const task of due) {
    if (told.has(task.authorId)) continue;

    if (dryRun) {
      log(
        `[low_price] DRY RUN → задание ${task.listingId}: ${task.price} AED, рекомендуем от ${task.hint.recommended} AED`
      );
      told.add(task.authorId);
      result.sent += 1;
      continue;
    }

    const claim = {
      reminderType: REMINDER_TYPE,
      subjectId: task.listingId,
      recipientUserId: task.authorId,
    };
    const claimed = await db.claimReminder({
      ...claim,
      details: { price: task.price, recommended: task.hint.recommended, basis: task.hint.basis },
    });
    if (!claimed) {
      result.alreadySent += 1;
      continue;
    }
    told.add(task.authorId);

    try {
      const channel = await deliver(task);
      if (channel) {
        result.sent += 1;
        result[channel === 'push' ? 'byPush' : 'byEmail'] += 1;
      } else {
        // Nowhere to send it yet. The age cap is what ends the retries.
        await db.releaseReminder(claim);
        result.unreachable += 1;
      }
    } catch (error) {
      // Our failure, not the author's: let a later sweep try again.
      await db.releaseReminder(claim);
      result.failed += 1;
      log(`[low_price] ошибка отправки по заданию ${task.listingId}: ${error.message}`);
    }
  }

  return result;
};

module.exports = { runLowPriceTasks };
