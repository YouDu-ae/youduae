import { languageForPath, preferredLanguageRedirect } from './locale';

describe('page language', () => {
  it('follows the address on translated pages', () => {
    expect(languageForPath('/en/help', null)).toEqual('en');
    expect(languageForPath('/en/help', 'ru')).toEqual('en');
    expect(languageForPath('/help', 'en')).toEqual('ru');
  });

  it('follows the stored choice on pages written in one language', () => {
    expect(languageForPath('/l/abc', 'en')).toEqual('en');
    expect(languageForPath('/l/abc', null)).toEqual('ru');
  });
});

describe('preferredLanguageRedirect', () => {
  const at = (pathname, search = '', hash = '') => ({ pathname, search, hash });

  it('opens the version in the language picked with the switcher', () => {
    expect(preferredLanguageRedirect(at('/category/Photo', '?sub=x', '#top'), 'en')).toEqual(
      '/en/category/Photo?sub=x#top'
    );
    expect(preferredLanguageRedirect(at('/en'), 'ru')).toEqual('/');
  });

  it('leaves the address alone without a choice, on the chosen version and on untranslated pages', () => {
    expect(preferredLanguageRedirect(at('/en/help'), null)).toBeNull();
    expect(preferredLanguageRedirect(at('/help'), null)).toBeNull();
    expect(preferredLanguageRedirect(at('/en/help'), 'en')).toBeNull();
    expect(preferredLanguageRedirect(at('/l/abc'), 'en')).toBeNull();
  });
});
