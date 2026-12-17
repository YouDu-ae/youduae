const { isSitemapTask, withLanguages, servicePaths } = require('./sitemapEntries');

const NOW = Date.parse('2026-12-17T12:00:00Z');
const daysAgo = days => new Date(NOW - days * 24 * 60 * 60 * 1000);

describe('sitemap entries', () => {
  it('keeps open tasks of the last 90 days', () => {
    expect(isSitemapTask({ createdAt: daysAgo(3), publicData: {} }, NOW)).toBe(true);
    expect(isSitemapTask({ createdAt: daysAgo(89), publicData: { status: 'open' } }, NOW)).toBe(
      true
    );
  });

  it('leaves out old, taken, completed and cancelled tasks', () => {
    expect(isSitemapTask({ createdAt: daysAgo(120), publicData: {} }, NOW)).toBe(false);
    [
      { status: 'in-progress' },
      { hired: true },
      { status: 'completed' },
      { cancelled: true },
    ].forEach(publicData =>
      expect(isSitemapTask({ createdAt: daysAgo(1), publicData }, NOW)).toBe(false)
    );
    expect(isSitemapTask({ publicData: {} }, NOW)).toBe(false);
  });

  it('lists both language versions with links to each other', () => {
    const [ru, en] = withLanguages('/help');
    expect(ru.url).toEqual('/help');
    expect(en.url).toEqual('/en/help');
    expect(ru.links).toEqual([
      { lang: 'ru', url: '/help' },
      { lang: 'en', url: '/en/help' },
      { lang: 'x-default', url: '/help' },
    ]);
    expect(en.links).toBe(ru.links);
    expect(withLanguages('/')[1].url).toEqual('/en');
  });

  it('adds service pages only for categories with specialists', () => {
    expect(servicePaths(['repairs_main'])).toContain('/category/repairs_main/ac-repair');
    expect(servicePaths(['Delivery'])).toEqual([]);
  });
});
