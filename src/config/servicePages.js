/**
 * Pages of single services inside a category, e.g. /category/repairs_main/ac-repair.
 * Each one has its own texts (ServicePage.<key>.* in translations), lists the
 * specialists of its subcategory and shows the usual price when there are
 * enough offers. The list lives in JSON because the server builds the sitemap from it.
 */
import SERVICE_PAGES from './servicePages.json';

export { SERVICE_PAGES };

export const findServicePage = (categoryId, slug) =>
  SERVICE_PAGES.find(page => page.categoryId === categoryId && page.slug === slug) || null;

export const servicePagesOfCategory = categoryId =>
  SERVICE_PAGES.filter(page => page.categoryId === categoryId);
