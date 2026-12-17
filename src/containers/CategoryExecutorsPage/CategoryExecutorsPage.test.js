import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route } from 'react-router-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import CategoryExecutorsPage from './CategoryExecutorsPage';

const { screen } = testingLibrary;

const executors = [
  {
    id: 'u1',
    displayName: 'Мастер по кондиционерам',
    createdAt: '2026-10-01T00:00:00.000Z',
    publicData: { subcategories: { repairs_main: ['hvac'] } },
    reviews: { count: 0, averageRating: 0 },
  },
  {
    id: 'u2',
    displayName: 'Плиточник',
    createdAt: '2026-10-01T00:00:00.000Z',
    publicData: { subcategories: { repairs_main: ['Tile_work'] } },
    reviews: { count: 0, averageRating: 0 },
  },
];

const renderAt = (path, routePath, pageState = {}) => {
  const staticContext = {};
  render(
    <MemoryRouter initialEntries={[path]}>
      <Route
        path={routePath}
        render={() => <CategoryExecutorsPage staticContext={staticContext} />}
      />
    </MemoryRouter>,
    {
      initialState: {
        CategoryExecutorsPage: {
          categoryId: 'repairs_main',
          executors,
          executorsLoaded: true,
          fetchInProgress: false,
          fetchExecutorsError: null,
          loadedOnServer: false,
          prices: {},
          ...pageState,
        },
      },
    }
  );
  return staticContext;
};

const SERVICE_ROUTE = '/category/:categoryId/:serviceSlug';

describe('CategoryExecutorsPage', () => {
  it('answers 404 for a category the site does not have', () => {
    const staticContext = renderAt('/category/beauty_health', '/category/:categoryId');
    expect(staticContext.notfound).toBe(true);
  });

  it('answers 404 for a service that is not in the category', () => {
    expect(renderAt('/category/repairs_main/nope', SERVICE_ROUTE).notfound).toBe(true);
    expect(renderAt('/category/Help_home/ac-repair', SERVICE_ROUTE).notfound).toBe(true);
  });

  it('shows a service page with its specialists, price and a prefilled task link', () => {
    renderAt('/category/repairs_main/ac-repair', SERVICE_ROUTE, {
      prices: {
        'repairs_main/hvac': { low: 500, high: 2100, median: 1000, offers: 83, tasks: 19 },
      },
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'ServicePage.acRepair.heading' })
    ).toBeInTheDocument();
    expect(screen.getByText('ServicePage.acRepair.intro')).toBeInTheDocument();
    expect(screen.getByText('CategoryPrices.range')).toBeInTheDocument();
    expect(screen.getByText('Мастер по кондиционерам')).toBeInTheDocument();
    expect(screen.queryByText('Плиточник')).not.toBeInTheDocument();

    const cta = screen.getByText('ServicePage.cta').closest('a');
    expect(cta.getAttribute('href')).toEqual('/l/new?category=repairs_main&subcategory=hvac');
    const breadcrumbs = screen.getByRole('navigation', { name: 'ServicePage.breadcrumbsLabel' });
    expect(breadcrumbs.querySelector('a[href="/category/repairs_main"]')).toBeInTheDocument();
  });

  it('links a category page to its service pages and hides the price without enough offers', () => {
    renderAt('/category/repairs_main', '/category/:categoryId', {
      prices: { repairs_main: null },
    });

    expect(screen.getByText('CategoryExecutorsPage.popularServicesTitle')).toBeInTheDocument();
    expect(
      document.querySelector('a[href="/category/repairs_main/ac-repair"]')
    ).toBeInTheDocument();
    expect(screen.queryByText('CategoryPrices.title')).not.toBeInTheDocument();
  });
});
