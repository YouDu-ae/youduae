const { seoRedirectTarget, createSeoRedirects } = require('./seoRedirects');

const CATEGORY_IDS = ['repairs_main', 'Beauty_health', 'Help_home'];
const LISTING_ID = '6b1ffdf0-b802-4f48-9a68-3fe28c25f241';
const target = url => seoRedirectTarget(url, CATEGORY_IDS);

describe('seoRedirectTarget', () => {
  it('sends a listing URL with a slug to the short one', () => {
    expect(target(`/l/internet-rabotaet-cherez-raz/${LISTING_ID}`)).toEqual(`/l/${LISTING_ID}`);
    expect(target(`/l/some-slug/${LISTING_ID}?utm_source=tg`)).toEqual(
      `/l/${LISTING_ID}?utm_source=tg`
    );
  });

  it('leaves the other listing routes alone', () => {
    [
      `/l/${LISTING_ID}`,
      '/l/new',
      '/l/new?draft=abc',
      `/l/slug/${LISTING_ID}/checkout`,
      `/l/slug/${LISTING_ID}/pending-approval`,
      `/l/slug/${LISTING_ID}/edit/details`,
      '/l/slug/not-a-uuid',
    ].forEach(url => expect(target(url)).toBeNull());
  });

  it('drops a trailing slash', () => {
    expect(target('/category/repairs_main/')).toEqual('/category/repairs_main');
    expect(target(`/u/${LISTING_ID}/`)).toEqual(`/u/${LISTING_ID}`);
    expect(target('/blog/?category=news')).toEqual('/blog?category=news');
    expect(target('/')).toBeNull();
    expect(target('/en/')).toEqual('/en');
  });

  it('fixes the letter case of a known category only', () => {
    expect(target('/category/beauty_health')).toEqual('/category/Beauty_health');
    expect(target('/category/HELP_HOME/?sub=cleaning')).toEqual('/category/Help_home?sub=cleaning');
    expect(target('/category/Beauty_health')).toBeNull();
    expect(target('/category/unknown')).toBeNull();
    expect(target('/en/category/beauty_health')).toEqual('/en/category/Beauty_health');
    expect(target('/category/REPAIRS_MAIN/ac-repair/')).toEqual('/category/repairs_main/ac-repair');
    expect(target('/en/category/repairs_main/ac-repair')).toBeNull();
  });

  it('removes the first page number and keeps other parameters', () => {
    expect(target('/s?page=1')).toEqual('/s');
    expect(target('/s?keywords=cleaning&page=1')).toEqual('/s?keywords=cleaning');
    expect(target('/s?page=2')).toBeNull();
    expect(target('/s?page=10')).toBeNull();
  });

  it('makes all fixes in one redirect', () => {
    expect(target(`/l/slug/${LISTING_ID}/?page=1`)).toEqual(`/l/${LISTING_ID}`);
  });

  it('never points to another host', () => {
    ['//evil.example/', '/\\evil.example/', '//evil.example/l/a/' + LISTING_ID].forEach(url =>
      expect(target(url)).toBeNull()
    );
  });

  it('skips the API, static files, the plugin and .well-known', () => {
    ['/api/', '/api/st/listings/', '/static/js/', '/mcp/', '/.well-known/x/'].forEach(url =>
      expect(target(url)).toBeNull()
    );
  });
});

describe('createSeoRedirects', () => {
  const run = (method, originalUrl) => {
    const res = { redirect: jest.fn() };
    const next = jest.fn();
    createSeoRedirects(CATEGORY_IDS)({ method, originalUrl }, res, next);
    return { res, next };
  };

  it('answers GET and HEAD with 301', () => {
    ['GET', 'HEAD'].forEach(method => {
      const { res, next } = run(method, '/category/repairs_main/');
      expect(res.redirect).toHaveBeenCalledWith(301, '/category/repairs_main');
      expect(next).not.toHaveBeenCalled();
    });
  });

  it('passes other requests through', () => {
    const post = run('POST', '/category/repairs_main/');
    expect(post.res.redirect).not.toHaveBeenCalled();
    expect(post.next).toHaveBeenCalled();

    const canonical = run('GET', '/category/repairs_main');
    expect(canonical.res.redirect).not.toHaveBeenCalled();
    expect(canonical.next).toHaveBeenCalled();
  });
});
