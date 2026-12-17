/**
 * What goes into the sitemaps beyond plain paths.
 *
 * Tasks: only those still taking offers and posted within the last 90 days. A
 * task with a chosen executor is closed and never returned; an open one that
 * old has almost certainly been abandoned by its author.
 *
 * Translated pages: each language version is listed with links to both, the
 * same hreflang pairs the pages carry in their <head>.
 */
const { workStatus } = require('./hireRules');
const SERVICE_PAGES = require('../../src/config/servicePages.json');

const TASK_MAX_AGE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const isSitemapTask = (attributes, now = Date.now()) => {
  const createdAt = new Date(attributes?.createdAt).getTime();
  return (
    workStatus(attributes?.publicData || {}) === 'open' &&
    Number.isFinite(createdAt) &&
    now - createdAt <= TASK_MAX_AGE_DAYS * DAY_MS
  );
};

const englishPath = path => (path === '/' ? '/en' : `/en${path}`);

/** Both language versions of a translated page, each pointing to the other. */
const withLanguages = path => {
  const links = [
    { lang: 'ru', url: path },
    { lang: 'en', url: englishPath(path) },
    { lang: 'x-default', url: path },
  ];
  return [{ url: path, links }, { url: englishPath(path), links }];
};

/** Service pages of the categories that have specialists. */
const servicePaths = categoryIds =>
  SERVICE_PAGES.filter(page => categoryIds.includes(page.categoryId)).map(
    page => `/category/${encodeURIComponent(page.categoryId)}/${page.slug}`
  );

module.exports = { isSitemapTask, withLanguages, servicePaths, TASK_MAX_AGE_DAYS };
