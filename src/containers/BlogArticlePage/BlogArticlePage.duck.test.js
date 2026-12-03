import { createFakeDispatch, dispatchedActions } from '../../util/testHelpers';
import { loadData, fetchArticleRequest, fetchArticleSuccess } from './BlogArticlePage.duck';

const article = { slug: 'zadanie-mesyatsa', title_ru: 'Задание месяца' };

describe('BlogArticlePage duck', () => {
  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(article) })
    );
  });
  afterEach(() => {
    delete global.fetch;
  });

  it('asks the address the page was opened on, not the configured root', () => {
    const dispatch = createFakeDispatch(() => ({}));
    const config = { marketplaceRootURL: 'https://youdu.ae' };

    return loadData({ slug: 'zadanie-mesyatsa' }, '', config)(dispatch).then(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost/api/blog/articles/zadanie-mesyatsa'
      );
      expect(dispatchedActions(dispatch)).toEqual([
        fetchArticleRequest(),
        fetchArticleSuccess(article),
      ]);
    });
  });
});
