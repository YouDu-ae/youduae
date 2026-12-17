import {
  isLocalizedPath,
  languageAlternates,
  localizedPath,
  pathLanguage,
  withoutLanguagePrefix,
} from './languagePaths';

describe('languagePaths', () => {
  it('tells the language from the prefix', () => {
    expect(pathLanguage('/en')).toEqual('en');
    expect(pathLanguage('/en/category/Photo')).toEqual('en');
    expect(pathLanguage('/')).toEqual('ru');
    expect(pathLanguage('/entertainment')).toEqual('ru');
  });

  it('strips the prefix', () => {
    expect(withoutLanguagePrefix('/en')).toEqual('/');
    expect(withoutLanguagePrefix('/en/help')).toEqual('/help');
    expect(withoutLanguagePrefix('/help')).toEqual('/help');
  });

  it('knows which pages are translated in full', () => {
    [
      '/',
      '/en',
      '/category/repairs_main',
      '/en/category/repairs_main/ac-repair',
      '/cooperation',
      '/help',
      '/p/about',
    ].forEach(path => expect(isLocalizedPath(path)).toBe(true));
    ['/s', '/l/abc', '/u/abc', '/blog', '/blog/a', '/en/l/abc', '/p/other'].forEach(path =>
      expect(isLocalizedPath(path)).toBe(false)
    );
  });

  it('builds the address in the other language', () => {
    expect(localizedPath('/', 'en')).toEqual('/en');
    expect(localizedPath('/en', 'ru')).toEqual('/');
    expect(localizedPath('/category/Photo', 'en')).toEqual('/en/category/Photo');
    expect(localizedPath('/en/category/Photo', 'en')).toEqual('/en/category/Photo');
    expect(languageAlternates('/en/help')).toEqual({ ru: '/help', en: '/en/help' });
    expect(languageAlternates('/l/abc')).toBeNull();
  });
});
