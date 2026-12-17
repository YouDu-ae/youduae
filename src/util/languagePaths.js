/**
 * Pages translated in full have an address in each language: the Russian one
 * without a prefix and the English one under /en, e.g. /category/Photo and
 * /en/category/Photo. Everything else (tasks, profiles, the blog) is written by
 * users in Russian and keeps a single address in any interface language.
 */

export const ENGLISH_PREFIX = '/en';

const LOCALIZED_PATHS = [
  /^\/$/,
  /^\/category\/[^/]+$/,
  /^\/category\/[^/]+\/[^/]+$/,
  /^\/cooperation$/,
  /^\/help$/,
  /^\/p\/about$/,
];

const isEnglishPath = pathname =>
  pathname === ENGLISH_PREFIX || pathname.startsWith(`${ENGLISH_PREFIX}/`);

/** 'en' for addresses under /en, 'ru' for the rest. */
export const pathLanguage = pathname => (isEnglishPath(pathname) ? 'en' : 'ru');

/** The Russian address of a page: /en/help → /help, /en → /. */
export const withoutLanguagePrefix = pathname =>
  isEnglishPath(pathname) ? pathname.slice(ENGLISH_PREFIX.length) || '/' : pathname;

/** Whether the page at this address exists in both languages. */
export const isLocalizedPath = pathname =>
  LOCALIZED_PATHS.some(pattern => pattern.test(withoutLanguagePrefix(pathname)));

/** The address of the same page in the given language: ('/help', 'en') → '/en/help'. */
export const localizedPath = (pathname, language) => {
  const russianPath = withoutLanguagePrefix(pathname);
  if (language !== 'en') {
    return russianPath;
  }
  return russianPath === '/' ? ENGLISH_PREFIX : `${ENGLISH_PREFIX}${russianPath}`;
};

/** A link keeps the language of the page it is on when the target has that version. */
export const pathInLanguage = (pathname, language) =>
  isLocalizedPath(pathname) ? localizedPath(pathname, language) : pathname;

/** { ru, en } addresses of a page that has both versions, otherwise null. */
export const languageAlternates = pathname =>
  isLocalizedPath(pathname)
    ? { ru: localizedPath(pathname, 'ru'), en: localizedPath(pathname, 'en') }
    : null;
