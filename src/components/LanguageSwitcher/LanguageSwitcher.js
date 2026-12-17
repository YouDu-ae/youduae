import React from 'react';
import { useLocation } from 'react-router-dom';

import { languageAlternates } from '../../util/languagePaths';
import { getPreferredLanguage } from '../../util/locale';
import css from './LanguageSwitcher.module.css';

const LANGUAGES = [
  { code: 'ru', label: 'RU', ariaLabel: 'Русский' },
  { code: 'en', label: 'EN', ariaLabel: 'English' },
];

/**
 * На страницах с переводом язык — это адрес (/help и /en/help), поэтому кнопки
 * здесь обычные ссылки: поисковики находят по ним другую версию. На остальных
 * страницах адрес один, и выбор просто сохраняется с перезагрузкой страницы.
 * Сохранённый выбор потом открывает нужную версию переведённых страниц.
 */
const LanguageSwitcher = () => {
  const location = useLocation();
  const currentLanguage = getPreferredLanguage();
  const alternates = languageAlternates(location.pathname);

  const rememberLanguage = lang => {
    try {
      window.localStorage.setItem('preferredLanguage', lang);
    } catch (e) {
      // Private mode: the address alone still opens the chosen version
    }
  };

  const reloadInLanguage = lang => {
    rememberLanguage(lang);
    window.location.reload();
  };

  return (
    <div className={css.languageSwitcher}>
      {LANGUAGES.map(({ code, label, ariaLabel }) => {
        const className = `${css.languageButton} ${currentLanguage === code ? css.active : ''}`;
        return alternates ? (
          <a
            key={code}
            className={className}
            href={`${alternates[code]}${location.search}`}
            hrefLang={code}
            aria-label={ariaLabel}
            onClick={() => rememberLanguage(code)}
          >
            {label}
          </a>
        ) : (
          <button
            key={code}
            type="button"
            className={className}
            onClick={() => reloadInLanguage(code)}
            aria-label={ariaLabel}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
};

export default LanguageSwitcher;
