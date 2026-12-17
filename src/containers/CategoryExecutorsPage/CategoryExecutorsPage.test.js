import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route } from 'react-router-dom';

import { renderWithProviders as render } from '../../util/testHelpers';

import CategoryExecutorsPage from './CategoryExecutorsPage';

describe('CategoryExecutorsPage', () => {
  it('answers 404 for a category the site does not have', () => {
    const staticContext = {};
    render(
      <MemoryRouter initialEntries={['/category/beauty_health']}>
        <Route
          path="/category/:categoryId"
          render={() => <CategoryExecutorsPage staticContext={staticContext} />}
        />
      </MemoryRouter>
    );
    expect(staticContext.notfound).toBe(true);
  });
});
