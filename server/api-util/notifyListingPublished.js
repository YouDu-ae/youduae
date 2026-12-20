const sharetribeIntegrationSdk = require('sharetribe-flex-integration-sdk');
const {
  notifyNewListingToCategory,
  notifyAdminListingPendingApproval,
  notifyAdminListingCancelledBeforeApproval,
} = require('../api/telegram-bot');
const { workStatus } = require('./hireRules');
const { notifyProSpecialists, taskFromListing } = require('./taskAlerts');

const CATEGORY_LABELS = {
  repairs_main: 'Ремонт и строительство',
  Delivery: 'Курьерские услуги',
  Help_home: 'Уборка и помощь в доме',
  Cargo_transportation: 'Грузоперевозки',
  Installation_mashines: 'Установка бытовой техники',
  Beauty_health: 'Красота и здоровье',
  Photo: 'Фото, видео, аудио',
  Repair_digital: 'Ремонт цифровой техники',
  Legal_assistance: 'Юридическая и бухгалтерская помощь',
  training: 'Репетиторы и обучение',
  Automotive_services: 'Автомобильные услуги',
  Interior_designer: 'Дизайн интерьеров',
  Tourist_services: 'Туристические услуги',
  Web_design: 'Веб Дизайн/SEO',
  Musical_instruments: 'Музыкальные инструменты',
};

const createIntegrationSdk = () => {
  const clientId = process.env.INTEGRATION_API_CLIENT_ID;
  const clientSecret = process.env.INTEGRATION_API_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return null;
  }

  return sharetribeIntegrationSdk.createInstance({ clientId, clientSecret });
};

const formatPrice = price => {
  if (!price || typeof price.amount !== 'number') {
    return null;
  }
  return `${Math.round(price.amount / 100)} ${price.currency || 'AED'}`;
};

const rootUrl = () => process.env.REACT_APP_MARKETPLACE_ROOT_URL || 'https://youdu.ae';

// The Telegram alert has gone out or is going out, so a failed push is only logged.
const pushToPro = async (integrationSdk, listingId, listing, options = {}) => {
  try {
    const task = taskFromListing({
      listingId,
      listing,
      price: formatPrice(listing.attributes.price),
    });
    return await notifyProSpecialists({ integrationSdk, task, ...options });
  } catch (error) {
    console.error('⚠️ YouDu Pro task alert failed:', listingId, error.message);
    return { error: error.message };
  }
};

/**
 * Tells the admin a task is waiting for moderation.
 *
 * Nothing watches the pendingApproval state, so until this existed a task could
 * sit unapproved indefinitely — «Доставка» waited 28 days and nobody noticed.
 * The metadata flag is written before the message goes out, so a client retry
 * cannot produce a second alert; if the send itself fails, /pending in the bot
 * still surfaces the task.
 */
const notifyAdminAboutPendingListing = async ({ integrationSdk, listingId, listing, included }) => {
  const { title, price, publicData = {}, metadata = {} } = listing.attributes;

  // Cancelled before this alert went out, which the app allows within the
  // poller's minute: the task stays pendingApproval, and the cancel has told
  // the admin already.
  if (workStatus(publicData) === 'cancelled') {
    return { skipped: 'cancelled' };
  }
  if (metadata.adminPendingNotifiedAt) {
    return { skipped: 'admin-already-notified' };
  }

  await integrationSdk.listings.update({
    id: listingId,
    metadata: { adminPendingNotifiedAt: new Date().toISOString() },
  });

  const author = (included || []).find(entry => entry.type === 'user');
  const categoryId = publicData.categoryLevel1;

  const sent = await notifyAdminListingPendingApproval({
    listingTitle: title,
    authorName: author?.attributes?.profile?.displayName || 'без имени',
    categoryName: CATEGORY_LABELS[categoryId] || categoryId || 'без категории',
    price: formatPrice(price),
    listingUrl: `${rootUrl()}/l/${listingId}`,
    consoleUrl: `https://console.sharetribe.com/a/listings/${listingId}`,
  });

  return { adminNotified: Boolean(sent) };
};

/**
 * Tells the admin that the author cancelled a task waiting for moderation.
 *
 * Sharetribe closes no listing in pendingApproval, not even for an operator
 * (409 listing-invalid-state), so the task stays in Console's queue and the
 * admin has to know not to approve it. As with adminPendingNotifiedAt, the flag
 * is written before the message goes out, so a repeated cancel sends one.
 */
const notifyAdminAboutCancelledListing = async listingId => {
  const integrationSdk = createIntegrationSdk();

  if (!integrationSdk) {
    return { skipped: 'missing-integration-credentials' };
  }

  const response = await integrationSdk.listings.show({ id: listingId, include: ['author'] });
  const { state, title, metadata = {} } = response.data.data.attributes;

  if (state !== 'pendingApproval') {
    return { skipped: `state-${state}` };
  }
  if (metadata.adminCancelNotifiedAt) {
    return { skipped: 'admin-already-notified' };
  }

  await integrationSdk.listings.update({
    id: listingId,
    metadata: { adminCancelNotifiedAt: new Date().toISOString() },
  });

  const author = (response.data.included || []).find(entry => entry.type === 'user');

  const sent = await notifyAdminListingCancelledBeforeApproval({
    listingTitle: title,
    authorName: author?.attributes?.profile?.displayName || 'без имени',
    consoleUrl: `https://console.sharetribe.com/a/listings/${listingId}`,
  });

  return { adminNotified: Boolean(sent) };
};

/**
 * Sends the "new task in your category" Telegram alert to executors.
 *
 * The `telegramNotifiedAt` metadata flag makes this idempotent: publishing can
 * be triggered more than once for the same listing (client retries, draft
 * republish), and executors must not receive duplicates. The flag is written
 * before the messages go out so concurrent calls cannot both pass the check.
 */
const notifyExecutorsAboutListing = async listingId => {
  const integrationSdk = createIntegrationSdk();

  if (!integrationSdk) {
    return { skipped: 'missing-integration-credentials' };
  }

  const response = await integrationSdk.listings.show({ id: listingId, include: ['author'] });
  const listing = response.data.data;
  const { state, title, price, publicData = {}, metadata = {} } = listing.attributes;

  // Moderation swallows the task: executors get nothing, so the admin has to.
  if (state === 'pendingApproval') {
    return notifyAdminAboutPendingListing({
      integrationSdk,
      listingId,
      listing,
      included: response.data.included,
    });
  }

  if (state !== 'published') {
    return { skipped: `state-${state}` };
  }
  if (metadata.telegramNotifiedAt) {
    return { skipped: 'already-notified' };
  }

  const categoryId = publicData.categoryLevel1;
  if (!categoryId) {
    return { skipped: 'no-category' };
  }

  await integrationSdk.listings.update({
    id: listingId,
    metadata: { telegramNotifiedAt: new Date().toISOString() },
  });

  const [telegram, push] = await Promise.all([
    notifyNewListingToCategory({
      categoryId,
      categoryName: CATEGORY_LABELS[categoryId] || categoryId,
      listingTitle: title,
      price: formatPrice(price),
      listingUrl: `${rootUrl()}/l/${listingId}`,
      listingId,
    }),
    pushToPro(integrationSdk, listingId, listing),
  ]);
  return { ...telegram, push };
};

/**
 * Specialists whose offer on the task was declined. A specialist gets one offer
 * per task, so the call to respond again would lead them nowhere.
 */
const declinedSpecialists = async (integrationSdk, listingId) => {
  const response = await integrationSdk.transactions.query({
    listingId,
    lastTransitions: ['transition/decline-offer'],
    include: ['customer'],
    perPage: 100,
  });
  return (response.data.data || [])
    .map(tx => tx.relationships?.customer?.data?.id?.uuid)
    .filter(Boolean);
};

/**
 * Tells executors in the category that a task is looking for an executor again
 * after «Сменить исполнителя». Unlike the first announcement this one goes out
 * on every change of executor, so it keeps no flag of its own; the caller
 * makes sure a retried request does not send it twice.
 *
 * @param {string} listingId
 * @param {Object} [options]
 * @param {string[]} [options.excludeUserIds] the specialists taken off the task
 *   and the author, who have no business hearing about it. Specialists with a
 *   declined offer on the task are left out as well.
 */
const notifyExecutorsAboutReopenedListing = async (listingId, { excludeUserIds = [] } = {}) => {
  const integrationSdk = createIntegrationSdk();

  if (!integrationSdk) {
    return { skipped: 'missing-integration-credentials' };
  }

  const response = await integrationSdk.listings.show({ id: listingId });
  const listing = response.data.data;
  const { state, title, price, publicData = {} } = listing.attributes;

  if (state !== 'published') {
    return { skipped: `state-${state}` };
  }

  const categoryId = publicData.categoryLevel1;
  if (!categoryId) {
    return { skipped: 'no-category' };
  }

  let declined = [];
  try {
    declined = await declinedSpecialists(integrationSdk, listingId);
  } catch (error) {
    console.error('⚠️ reopened listing: declined offers not read:', error.message);
  }
  const left = [...excludeUserIds, ...declined];

  const [telegram, push] = await Promise.all([
    notifyNewListingToCategory({
      categoryId,
      categoryName: CATEGORY_LABELS[categoryId] || categoryId,
      listingTitle: title,
      price: formatPrice(price),
      listingUrl: `${rootUrl()}/l/${listingId}`,
      listingId,
      reopened: true,
      excludeUserIds: left,
    }),
    pushToPro(integrationSdk, listingId, listing, { reopened: true, excludeUserIds: left }),
  ]);
  return { ...telegram, push };
};

module.exports = {
  notifyExecutorsAboutListing,
  notifyExecutorsAboutReopenedListing,
  notifyAdminAboutCancelledListing,
  CATEGORY_LABELS,
  formatPrice,
  rootUrl,
};
