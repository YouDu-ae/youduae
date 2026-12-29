/**
 * @jest-environment node
 */

import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { StaticRouter } from 'react-router-dom';

import { ConfigurationProvider } from '../../context/configurationContext';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';
import BaraholkaPage from '../../containers/BaraholkaPage/BaraholkaPage';
import BlogArticlePage from '../../containers/BlogArticlePage/BlogArticlePage';
import routeConfiguration from '../../routing/routeConfiguration';
import configureStore from '../../store';
import en from '../../translations/en.json';
import ru from '../../translations/ru.json';
import { mergeConfig } from '../../util/configHelpers';
import { IntlProvider } from '../../util/reactIntl';
import { getDefaultConfiguration, getHostedConfiguration } from '../../util/testHelpers';

const TRANSLATIONS = { ru, en };

const blogState = slug => ({
  BlogArticlePage: {
    article: {
      id: slug,
      slug,
      category: 'uae-life',
      title: { ru: 'Статья', en: 'Article' },
      description: { ru: 'Описание', en: 'Description' },
      content: { ru: '<p>Текст</p>', en: '<p>Text</p>' },
      image: null,
      readTime: 3,
      keywords: '',
      author: null,
      createdAt: '2026-11-06',
    },
    categories: [{ id: 'uae-life', name: { ru: 'Жизнь в ОАЭ', en: 'Life in the UAE' } }],
    fetchInProgress: false,
    fetchArticleError: null,
    articleNotFound: false,
  },
});

const serverHtml = (PageComponent, url, language, initialState) => {
  const config = mergeConfig(getHostedConfiguration(), getDefaultConfiguration());
  HelmetProvider.canUseDOM = false;

  return ReactDOMServer.renderToString(
    <ConfigurationProvider value={config}>
      <RouteConfigurationProvider value={routeConfiguration(config.layout)}>
        <IntlProvider locale={language} messages={TRANSLATIONS[language]} textComponent="span">
          <Provider store={configureStore(initialState)}>
            <HelmetProvider context={{}}>
              <StaticRouter location={url} context={{}}>
                <PageComponent />
              </StaticRouter>
            </HelmetProvider>
          </Provider>
        </IntlProvider>
      </RouteConfigurationProvider>
    </ConfigurationProvider>
  );
};

const siteLinks = html => html.match(/<a [^>]*href="https:\/\/baraholka\.ae[^>]*>/g) || [];

const PAGES = [
  ['/baraholka-dubai', BaraholkaPage, undefined],
  ['/blog/analog-avito-v-dubae', BlogArticlePage, blogState('analog-avito-v-dubae')],
  ['/blog/otdam-darom-dubai', BlogArticlePage, blogState('otdam-darom-dubai')],
];

const LANGUAGES = [
  ['ru', 'https://baraholka.ae/ru/dubai/', 'на нашем сайте baraholka.ae'],
  ['en', 'https://baraholka.ae/en/dubai/', 'on our own website too, baraholka.ae'],
];

describe('invitation to baraholka.ae in the server HTML', () => {
  describe.each(PAGES)('%s', (url, PageComponent, initialState) => {
    it.each(LANGUAGES)('links to the site before the Telegram groups (%s)', (lang, href, own) => {
      const html = serverHtml(PageComponent, url, lang, initialState);
      const links = siteLinks(html);

      expect(links).toHaveLength(1);
      expect(links[0]).toContain(`href="${href}"`);
      expect(links[0]).toContain('rel="noopener"');
      expect(html).toContain(own);

      const firstGroup = html.indexOf('href="https://t.me/baraholkadubae"');
      expect(firstGroup).toBeGreaterThan(-1);
      expect(html.indexOf(links[0])).toBeLessThan(firstGroup);
    });
  });

  it('stays out of other articles', () => {
    const html = serverHtml(BlogArticlePage, '/blog/news-1', 'ru', blogState('news-1'));

    expect(html).toContain('<p>Текст</p>');
    expect(siteLinks(html)).toHaveLength(0);
  });
});
