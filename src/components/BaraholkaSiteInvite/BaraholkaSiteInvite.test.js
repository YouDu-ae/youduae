import React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import '@testing-library/jest-dom';

import en from '../../translations/en.json';
import ru from '../../translations/ru.json';
import { IntlProvider } from '../../util/reactIntl';
import { testingLibrary } from '../../util/testHelpers';

import BaraholkaSiteInvite from './BaraholkaSiteInvite';

const { act, within } = testingLibrary;

const invite = (locale, messages) => (
  <IntlProvider locale={locale} messages={messages} textComponent="span">
    <BaraholkaSiteInvite />
  </IntlProvider>
);

describe('BaraholkaSiteInvite', () => {
  // These pages have one address for both languages: the server always sends the
  // Russian version, and the browser re-renders it for visitors who chose English.
  it('leads to the English site once the browser switches the page to English', async () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(invite('ru', ru));
    const link = () => within(container).getByRole('link');

    expect(link()).toHaveTextContent('«Барахолку Дубай»');
    expect(link()).toHaveAttribute('href', 'https://baraholka.ae/ru/dubai/');

    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(container, invite('en', en), { onRecoverableError: () => {} });
    });
    consoleError.mockRestore();

    expect(link()).toHaveTextContent('Baraholka Dubai');
    expect(link()).toHaveAttribute('href', 'https://baraholka.ae/en/dubai/');
  });
});
