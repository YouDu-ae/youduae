/**
 * What the YouDu plugin in ChatGPT can do: name the categories, show the
 * specialists of a category, tell what such tasks usually cost and prepare a
 * task. Nothing here publishes a task or contacts anyone. prepare_task only
 * saves a draft that the person opens, completes and publishes on the site.
 *
 * Results come back as { ok: false, error(s) } when the model asked for
 * something that does not exist, so it can correct itself or ask the user;
 * infrastructure failures throw.
 */

const crypto = require('crypto');
const db = require('../db');
const { fetchListingCategories } = require('../api-util/listingCategories');
const { getAnonymousSdk } = require('../api-util/sdk');
const { getPriceHintWithBasis } = require('../api-util/priceHints');
const { validateTaskFields, DEADLINES } = require('../api-util/voiceTools');
const { getRecommendableExecutors } = require('../api/search-executors');

const DEFAULT_SPECIALISTS = 5;
const MAX_SPECIALISTS = 10;

const rootUrl = () => (process.env.REACT_APP_MARKETPLACE_ROOT_URL || 'https://youdu.ae').replace(/\/$/, '');

// Visits from the plugin show up in Plausible under their own source.
const withUtm = url =>
  `${url}${url.includes('?') ? '&' : '?'}utm_source=chatgpt&utm_medium=plugin`;

const defaultDeps = {
  loadCategories: () => fetchListingCategories(getAnonymousSdk()),
  getRecommendableExecutors,
  getPriceHint: getPriceHintWithBasis,
  saveDraft: db.saveTaskLinkDraft,
  newToken: () => crypto.randomBytes(18).toString('base64url'),
};

const findCategory = (categories, id) => categories.find(category => category.id === id) || null;

const unknownCategory = id => ({
  ok: false,
  error: `There is no category "${id}". Call list_categories for the valid ids.`,
});

const findSubcategory = (category, id) => category.subcategories.find(item => item.id === id) || null;

const unknownSubcategory = (id, category) => ({
  ok: false,
  error: `"${id}" is not a subcategory of ${category.id}. Call list_categories for the valid ids.`,
});

// A profile keeps the services it offers as a JSON string: { categoryId: [subcategoryId, ...] }.
const offersService = (specialist, categoryId, subcategoryId) => {
  const raw = specialist.publicData?.subcategories;
  try {
    const services = typeof raw === 'string' ? JSON.parse(raw) : raw || {};
    return Array.isArray(services[categoryId]) && services[categoryId].includes(subcategoryId);
  } catch (e) {
    return false;
  }
};

const listCategories = async (args, deps) => {
  const categories = await deps.loadCategories();
  return {
    ok: true,
    categories: categories.map(({ id, name, subcategories }) => ({ id, name, subcategories })),
  };
};

const findSpecialists = async ({ category, subcategory, limit = DEFAULT_SPECIALISTS }, deps) => {
  const known = findCategory(await deps.loadCategories(), category);
  if (!known) return unknownCategory(category);
  const sub = subcategory ? findSubcategory(known, subcategory) : null;
  if (subcategory && !sub) return unknownSubcategory(subcategory, known);

  const { data } = await deps.getRecommendableExecutors(known.id);
  const matching = sub ? data.filter(specialist => offersService(specialist, known.id, sub.id)) : data;
  return {
    ok: true,
    category: { id: known.id, name: known.name },
    subcategory: sub ? { id: sub.id, name: sub.name } : null,
    total_specialists: matching.length,
    note:
      matching.length > 0
        ? 'Only specialists who agreed to be recommended with AI are listed. ' +
          'The full catalog of the category, with everyone else, is at category_url.'
        : 'No specialist who agreed to be recommended with AI lists this service yet. ' +
          'The user can still post the task with prepare_task: YouDu shows new tasks to the specialists ' +
          'of the category, and the full catalog is at category_url.',
    specialists: matching.slice(0, Math.min(limit, MAX_SPECIALISTS)).map(specialist => ({
      name: specialist.displayName,
      verified: specialist.isVerified,
      rating: specialist.reviews.count > 0 ? specialist.reviews.averageRating : null,
      reviews: specialist.reviews.count,
      completed_tasks: specialist.completedTasks,
      profile_url: withUtm(`${rootUrl()}/u/${specialist.id}`),
    })),
    category_url: withUtm(`${rootUrl()}/category/${known.id}`),
  };
};

const getPriceEstimate = async ({ category, subcategory }, deps) => {
  const known = findCategory(await deps.loadCategories(), category);
  if (!known) return unknownCategory(category);

  const sub = subcategory ? findSubcategory(known, subcategory) : null;
  if (subcategory && !sub) return unknownSubcategory(subcategory, known);

  const estimate = {
    category: { id: known.id, name: known.name },
    subcategory: sub ? { id: sub.id, name: sub.name } : null,
    currency: 'AED',
    period_months: 12,
  };
  const hint = await deps.getPriceHint({ category: known.id, subcategory: sub?.id || null });
  if (!hint) {
    return {
      ok: true,
      ...estimate,
      available: false,
      note: 'YouDu has too few offers for this kind of task to name a usual price.',
    };
  }
  return {
    ok: true,
    ...estimate,
    available: true,
    low: hint.low,
    high: hint.high,
    median: hint.median,
    basis: hint.basis,
    based_on: { offers: hint.offers, tasks: hint.tasks, specialists: hint.specialists },
    note:
      'What specialists offered on YouDu for similar tasks over the last 12 months. ' +
      'The final price is agreed with the specialist.',
  };
};

// validateTaskFields answers in Russian for the voice assistant; the plugin
// speaks to ChatGPT, and the argument is budget_aed rather than price.
const FIELD_ERRORS = {
  title: ['title', 'The title must be 5 to 100 characters.'],
  description: ['description', 'The description must be 20 to 5000 characters.'],
  category: ['category', 'There is no such category. Call list_categories for the valid ids.'],
  subcategory: ['subcategory', 'This subcategory does not belong to the category.'],
  price: ['budget_aed', 'The budget must be a whole number of AED above zero.'],
  deadline: ['deadline', `The deadline must be one of: ${Object.keys(DEADLINES).join(', ')}.`],
};

const REQUIRED_FIELDS = ['title', 'description', 'category'];

const prepareTask = async (args, deps) => {
  const categories = await deps.loadCategories();
  const { fields, errors } = validateTaskFields(
    {
      title: args.title,
      description: args.description,
      category: args.category,
      subcategory: args.subcategory,
      price: args.budget_aed,
      deadline: args.deadline,
    },
    categories
  );
  REQUIRED_FIELDS.filter(name => !fields[name] && !errors[name]).forEach(name => {
    errors[name] = 'missing';
  });

  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      errors: Object.fromEntries(
        Object.keys(errors).map(name => FIELD_ERRORS[name] || [name, errors[name]])
      ),
    };
  }

  const token = deps.newToken();
  await deps.saveDraft({ token, source: 'chatgpt', fields });

  const category = findCategory(categories, fields.category);
  const subcategory = category.subcategories.find(item => item.id === fields.subcategory) || null;
  return {
    ok: true,
    url: withUtm(`${rootUrl()}/l/new?draft=${token}`),
    expires_in_days: db.TASK_LINK_DRAFT_DAYS,
    task: {
      title: fields.title,
      category: category.name,
      subcategory: subcategory?.name || null,
      budget_aed: fields.price ?? null,
      deadline: fields.deadline || null,
    },
    next_steps:
      'The task is not published yet. Open the link, add the address and photos, check the details ' +
      'and publish. Posting a task is free; specialists reply with their offers, usually within an hour.',
  };
};

module.exports = {
  defaultDeps,
  listCategories,
  findSpecialists,
  getPriceEstimate,
  prepareTask,
  MAX_SPECIALISTS,
};
