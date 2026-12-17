import { isLocalizedPath, localizedPath, pathLanguage } from './languagePaths';

/**
 * Язык интерфейса. Он выбирается один раз при загрузке страницы и не меняется
 * за время её жизни: переключатель RU/EN пишет выбор в localStorage и открывает
 * страницу заново.
 *
 * У страниц с английской версией язык задаёт адрес (/en/…), у остальных —
 * сохранённый выбор. Сервер рендерит страницы по одной и синхронно, поэтому
 * язык текущего рендера можно держать в переменной модуля.
 */
export const DEFAULT_LANGUAGE = 'ru';
export const SUPPORTED_LANGUAGES = ['ru', 'en'];

let serverLanguage = DEFAULT_LANGUAGE;
let pageLanguage = null;

export const setServerLanguage = language => {
  serverLanguage = SUPPORTED_LANGUAGES.includes(language) ? language : DEFAULT_LANGUAGE;
};

/** Язык, который посетитель сам выбрал переключателем, или null. */
export const storedLanguage = () => {
  try {
    const stored = window.localStorage.getItem('preferredLanguage');
    return SUPPORTED_LANGUAGES.includes(stored) ? stored : null;
  } catch (e) {
    return null;
  }
};

export const languageForPath = (pathname, stored) => {
  if (pathLanguage(pathname) === 'en') {
    return 'en';
  }
  if (isLocalizedPath(pathname)) {
    return DEFAULT_LANGUAGE;
  }
  return stored || DEFAULT_LANGUAGE;
};

/**
 * Куда отправить посетителя, который выбрал язык переключателем и открыл
 * другую языковую версию страницы. Без явного выбора адрес не меняется,
 * поэтому поисковики видят каждую версию как есть.
 */
export const preferredLanguageRedirect = (location, stored) => {
  if (
    !stored ||
    !isLocalizedPath(location.pathname) ||
    pathLanguage(location.pathname) === stored
  ) {
    return null;
  }
  return `${localizedPath(location.pathname, stored)}${location.search || ''}${location.hash ||
    ''}`;
};

export const getPreferredLanguage = () => {
  if (typeof window === 'undefined') {
    return serverLanguage;
  }
  if (!pageLanguage) {
    pageLanguage = languageForPath(window.location.pathname, storedLanguage());
  }
  return pageLanguage;
};

/**
 * Выбирает текст для текущего языка из объекта вида { ru: '...', en: '...' }.
 * Для модулей вне React, где нет intl: конфиги, утилиты, ducks.
 */
export const localized = texts => {
  if (texts == null || typeof texts !== 'object') {
    return texts;
  }
  const lang = getPreferredLanguage();
  return texts[lang] ?? texts[DEFAULT_LANGUAGE] ?? texts.en;
};
