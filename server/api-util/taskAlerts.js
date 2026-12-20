/**
 * New-task pushes for YouDu Pro: which specialists hear about a published task
 * and what the push says.
 *
 * The specialist keeps the settings in privateData.taskAlerts, written by the app:
 *   { enabled, radiusKm, center: { lat, lng }, quietHours: { from: 'HH:MM', to: 'HH:MM' } }
 * Without them the alerts are on, for the profile's categories across the UAE,
 * with no quiet hours. Subcategories narrow a category only when the specialist
 * chose some in it and the task names one.
 */
const db = require('../db');
const { DUBAI_FALLBACK, distanceKm, resolveCommunity } = require('./communities');

const RADII_KM = new Set([5, 10, 20, 50]);
const MINUTES_PER_DAY = 24 * 60;
// The UAE keeps UTC+4 all year.
const UAE_OFFSET_MINUTES = 4 * 60;
// The Integration API allows 10 concurrent requests per IP for the whole server.
const CONCURRENCY = 3;

const isPoint = value =>
  Boolean(value) &&
  Number.isFinite(value.lat) &&
  Number.isFinite(value.lng) &&
  Math.abs(value.lat) <= 90 &&
  Math.abs(value.lng) <= 180;

const minutesOf = text => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof text === 'string' ? text : '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

const readSettings = privateData => {
  const raw = privateData?.taskAlerts;
  const settings = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const center = isPoint(settings.center)
    ? { lat: settings.center.lat, lng: settings.center.lng }
    : null;
  const from = minutesOf(settings.quietHours?.from);
  const to = minutesOf(settings.quietHours?.to);
  return {
    enabled: settings.enabled !== false,
    center,
    radiusKm: center && RADII_KM.has(settings.radiusKm) ? settings.radiusKm : null,
    quietHours: from !== null && to !== null && from !== to ? { from, to } : null,
  };
};

// The website stores a JSON string; some older profiles hold the object itself.
const readSpecializations = publicData => {
  let value = publicData?.subcategories;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (error) {
      return {};
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
};

const isQuiet = (quietHours, now) => {
  if (!quietHours) return false;
  const minutes =
    (now.getUTCHours() * 60 + now.getUTCMinutes() + UAE_OFFSET_MINUTES) % MINUTES_PER_DAY;
  const { from, to } = quietHours;
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
};

/**
 * Whether the specialist should hear about the task.
 *
 * @param {Object} task from taskFromListing
 * @param {Object} user Integration API user resource
 * @returns {null|{distanceKm: number|null, nearby: boolean, quiet: boolean}}
 */
const matchTask = ({ task, user, now = new Date() }) => {
  const { banned, deleted, profile = {} } = user?.attributes || {};
  if (banned || deleted) return null;
  const publicData = profile.publicData || {};
  if (publicData.userType !== 'customer') return null;

  const settings = readSettings(profile.privateData);
  if (!settings.enabled) return null;

  const categories = Array.isArray(publicData.serviceCategories)
    ? publicData.serviceCategories
    : [];
  if (!categories.includes(task.categoryId)) return null;

  const chosen = readSpecializations(publicData)[task.categoryId];
  if (
    task.subcategoryId &&
    Array.isArray(chosen) &&
    chosen.length > 0 &&
    !chosen.includes(task.subcategoryId)
  ) {
    return null;
  }

  // A task without a point (online work) is not ruled out by the radius.
  const distance =
    settings.center && task.point
      ? distanceKm(settings.center.lat, settings.center.lng, task.point.lat, task.point.lng)
      : null;
  if (settings.radiusKm && distance !== null && distance > settings.radiusKm) return null;

  return {
    distanceKm: distance,
    nearby: Boolean(settings.radiusKm) && distance !== null,
    quiet: isQuiet(settings.quietHours, now),
  };
};

const formatDistance = km =>
  km < 10 ? `${km.toFixed(1).replace('.', ',')} км` : `${Math.round(km)} км`;

const COUNTRY = /^(united arab emirates|uae|объединенные арабские эмираты|оаэ|الإمارات العربية المتحدة)$/i;
const DUBAI = /^(dubai|дубай|دبي)$/i;
const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/i;
const ARABIC = /[\u0600-\u06FF]/;
const LETTER = /[A-Za-zА-Яа-яЁё]/;

const readable = part => LETTER.test(part) && !ARABIC.test(part) && !PLUS_CODE.test(part);

/**
 * «Building - Area - City - Country», as Google formats the address the
 * customer picked: the last readable part before the city, never the first one
 * (a building or a street) when there are several; for a place outside Dubai
 * without one, the city. YouDu Pro names districts on its cards by the same
 * rule (src/utils/taskPlace.ts), so keep the two equal.
 */
const areaFromAddress = address => {
  const parts = (typeof address === 'string' ? address : '')
    .split(' - ')
    .map(part => part.trim())
    .filter(Boolean);
  if (!COUNTRY.test(parts[parts.length - 1] || '')) return null;
  parts.pop();
  const city = parts.pop();
  if (!city) return null;
  const candidates = parts.length > 1 ? parts.slice(1) : parts;
  const area = [...candidates]
    .reverse()
    .find(part => readable(part) && !DUBAI.test(part) && part !== city);
  if (area) return area;
  return readable(city) && !DUBAI.test(city) ? city : null;
};

// The community table only names a place the address leaves unnamed: its
// centres are coarse, and a point near a border lands in the neighbour.
const placeOf = task => {
  const fromAddress = areaFromAddress(task.address);
  if (fromAddress) return fromAddress;
  // Only a named community: the box behind DUBAI_FALLBACK also takes in Sharjah.
  const community = task.point ? resolveCommunity(task.point.lat, task.point.lng) : null;
  return community && community.id !== DUBAI_FALLBACK.id ? community.label : null;
};

const buildAlert = ({ task, match, reopened = false }) => {
  const title = reopened
    ? 'Задание снова ищет исполнителя'
    : match.nearby
    ? 'Новое задание рядом с вами'
    : 'Новое задание в вашей категории';
  const place = placeOf(task);
  const distance = match.distanceKm !== null ? `${formatDistance(match.distanceKm)} от вас` : null;
  const where = [place, distance].filter(Boolean).join(' · ');
  const body = [`${task.title} · ${task.price || 'Цена договорная'}`, where]
    .filter(Boolean)
    .join('\n');
  return { title, body };
};

/** What the matching needs from a Sharetribe listing; `price` is already formatted. */
const taskFromListing = ({ listingId, listing, price }) => {
  const { title, geolocation, publicData = {} } = listing.attributes;
  return {
    listingId,
    title,
    price,
    categoryId: publicData.categoryLevel1 || null,
    subcategoryId: publicData.categoryLevel2 || null,
    point: geolocation ? { lat: geolocation.lat, lng: geolocation.lng } : null,
    address: publicData.location?.address || null,
    authorId: listing.relationships?.author?.data?.id?.uuid || null,
  };
};

/**
 * Pushes the task to the YouDu Pro specialists it suits.
 *
 * One users.show per YouDu Pro account keeps every check on the current
 * profile. That holds for a few hundred accounts; beyond that, a user search
 * schema on serviceCategories would let the Integration API do the filtering.
 */
const notifyProSpecialists = async ({
  integrationSdk,
  task,
  reopened = false,
  excludeUserIds = [],
  now = new Date(),
}) => {
  if (!task.categoryId) {
    return { skipped: 'no-category' };
  }
  // Required here: send-notification → unreadConversations → reminders/context →
  // notifyListingPublished → this module is a cycle at load time.
  const { sendNewTaskNotification } = require('../api/send-notification');

  const left = new Set([...excludeUserIds, task.authorId].filter(Boolean));
  const queue = (await db.getUserIdsWithApp('pro')).filter(userId => !left.has(userId));
  const result = { candidates: queue.length, matched: 0, sent: 0, failed: 0 };

  const worker = async () => {
    while (queue.length > 0) {
      const userId = queue.shift();
      try {
        const response = await integrationSdk.users.show({ id: userId });
        const match = matchTask({ task, user: response.data.data, now });
        if (!match) continue;
        result.matched += 1;
        const delivery = await sendNewTaskNotification({
          recipientId: userId,
          listingId: task.listingId,
          ...buildAlert({ task, match, reopened }),
          reopened,
          quiet: match.quiet,
        });
        if (delivery.success) result.sent += 1;
      } catch (error) {
        if (error.status === 404) continue;
        result.failed += 1;
        console.error(`[task-alerts] ${userId}: ${error.message}`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return result;
};

module.exports = {
  areaFromAddress,
  buildAlert,
  matchTask,
  notifyProSpecialists,
  readSettings,
  taskFromListing,
};
