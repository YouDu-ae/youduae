import React, { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useParams, useLocation, useHistory } from 'react-router-dom';
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { Page, LayoutSingleColumn, NamedLink, VerificationBadge, SubcategoryFilter } from '../../components';
import TopbarContainer from '../TopbarContainer/TopbarContainer';
import FooterContainer from '../FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';
import {
  getCategoryLabel,
  SERVICE_CATEGORIES,
  getSubcategoryLabel,
} from '../../config/serviceCategories';
import { findServicePage, servicePagesOfCategory } from '../../config/servicePages';
import { localizedPath } from '../../util/languagePaths';
import { getPreferredLanguage } from '../../util/locale';
import { priceKey } from './CategoryExecutorsPage.duck';
import PriceRange from './PriceRange';
import css from './CategoryExecutorsPage.module.css';

const subcategoryFromSearch = search => new URLSearchParams(search).get('sub') || null;

/**
 * Страница со списком исполнителей по категории услуг
 *
 * URL: /category/:categoryId
 * Например: /category/repairs_main (Ремонт и строительство)
 *
 * Та же страница показывает отдельную услугу категории из servicePages.json:
 * /category/repairs_main/ac-repair — свои тексты, мастера подкатегории и цены.
 *
 * Публичная страница: список исполнителей доступен всем посетителям.
 */
const CategoryExecutorsPageComponent = ({ staticContext }) => {
  const config = useConfiguration();
  const intl = useIntl();
  const locale = intl.locale === 'ru' ? 'ru' : 'en';
  const { categoryId, serviceSlug } = useParams();
  const servicePage = serviceSlug ? findServicePage(categoryId, serviceSlug) : null;
  const location = useLocation();
  const history = useHistory();
  // Исполнителей грузит loadData — и на сервере, и при переходах на клиенте
  const pageState = useSelector(state => state.CategoryExecutorsPage);
  // Подкатегория из адреса нужна уже в первом рендере, чтобы сервер отдал
  // отфильтрованный список, а браузер нарисовал при гидратации то же самое
  const [selectedSubcategory, setSelectedSubcategory] = useState(() =>
    subcategoryFromSearch(location.search)
  );

  const categoryLabel = getCategoryLabel(categoryId, locale);
  const categoryExists = SERVICE_CATEGORIES.find(cat => cat.id === categoryId);

  useEffect(() => {
    setSelectedSubcategory(subcategoryFromSearch(location.search));
  }, [location.search]);

  const isCurrentCategory = pageState.categoryId === categoryId;
  const executors = isCurrentCategory ? pageState.executors : [];
  const error = isCurrentCategory ? pageState.fetchExecutorsError : null;
  const loading = !error && !(isCurrentCategory && pageState.executorsLoaded);

  const formatDate = dateString => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now - date);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 30) {
      return intl.formatMessage({ id: 'CategoryExecutorsPage.daysAgo' }, { count: diffDays });
    } else if (diffDays < 365) {
      const months = Math.floor(diffDays / 30);
      return intl.formatMessage({ id: 'CategoryExecutorsPage.monthsAgo' }, { count: months });
    } else {
      const years = Math.floor(diffDays / 365);
      return intl.formatMessage({ id: 'CategoryExecutorsPage.yearsAgo' }, { count: years });
    }
  };

  const renderStars = rating => {
    const stars = [];
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating % 1 >= 0.5;

    for (let i = 0; i < fullStars; i++) {
      stars.push(
        <span key={i} className={css.star}>
          ★
        </span>
      );
    }
    if (hasHalfStar) {
      stars.push(
        <span key="half" className={css.star}>
          ★
        </span>
      );
    }
    const emptyStars = 5 - stars.length;
    for (let i = 0; i < emptyStars; i++) {
      stars.push(
        <span key={`empty-${i}`} className={css.starEmpty}>
          ☆
        </span>
      );
    }

    return stars;
  };

  const activeSubcategory = servicePage ? servicePage.subcategoryId : selectedSubcategory;
  const price = pageState.prices?.[priceKey(categoryId, servicePage?.subcategoryId)] || null;

  const filteredExecutors = activeSubcategory
    ? executors.filter(executor => {
        let subcategories = executor.publicData?.subcategories;

        if (typeof subcategories === 'string' && subcategories.trim() !== '') {
          try {
            subcategories = JSON.parse(subcategories);
          } catch (e) {
            return false;
          }
        }

        if (!subcategories || !subcategories[categoryId]) {
          return false;
        }

        return subcategories[categoryId].includes(activeSubcategory);
      })
    : executors;

  if (!categoryExists || (serviceSlug && !servicePage)) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const serviceText = id => intl.formatMessage({ id: `ServicePage.${servicePage.key}.${id}` });
  const subcategoryLabel = activeSubcategory
    ? getSubcategoryLabel(categoryId, activeSubcategory, locale)
    : null;
  const categoryTitle = intl.formatMessage(
    { id: 'CategoryExecutorsPage.pageTitle' },
    { category: categoryLabel }
  );
  const heading = servicePage
    ? serviceText('heading')
    : `${categoryTitle}${subcategoryLabel ? ` / ${subcategoryLabel}` : ''}`;
  const pageTitle = servicePage
    ? serviceText('title')
    : intl.formatMessage({ id: 'CategoryExecutorsPage.metaTitle' }, { category: categoryLabel });
  const pageDescription = servicePage
    ? serviceText('description')
    : intl.formatMessage(
        { id: 'CategoryExecutorsPage.metaDescription' },
        { category: categoryLabel }
      );

  const language = getPreferredLanguage();
  const absoluteUrl = path => `${config.marketplaceRootURL}${localizedPath(path, language)}`;
  const categoryPath = `/category/${categoryId}`;
  const breadcrumbs = servicePage
    ? [
        { name: intl.formatMessage({ id: 'ServicePage.breadcrumbHome' }), path: '/' },
        { name: categoryLabel, path: categoryPath },
        { name: subcategoryLabel, path: `${categoryPath}/${servicePage.slug}` },
      ]
    : null;
  const relatedServices = servicePage ? [] : servicePagesOfCategory(categoryId);
  // The task wizard opens with this service already chosen
  const newTaskSearch = servicePage
    ? `?category=${encodeURIComponent(categoryId)}&subcategory=${encodeURIComponent(
        servicePage.subcategoryId
      )}`
    : '';

  const collectionSchema = {
    '@context': 'http://schema.org',
    '@type': 'CollectionPage',
    name: servicePage
      ? heading
      : intl.formatMessage({ id: 'CategoryExecutorsPage.schemaName' }, { category: categoryLabel }),
    description: servicePage
      ? pageDescription
      : intl.formatMessage(
          { id: 'CategoryExecutorsPage.schemaDescription' },
          { category: categoryLabel }
        ),
    ...(breadcrumbs
      ? {
          breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: breadcrumbs.map((crumb, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: crumb.name,
              item: absoluteUrl(crumb.path),
            })),
          },
        }
      : {}),
    ...(filteredExecutors.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: filteredExecutors.length,
            itemListElement: filteredExecutors.map((executor, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: executor.displayName,
              url: `${config.marketplaceRootURL}/u/${executor.id}`,
            })),
          },
        }
      : {}),
  };
  const serviceSchema = servicePage
    ? {
        '@context': 'http://schema.org',
        '@type': 'Service',
        name: heading,
        serviceType: subcategoryLabel,
        areaServed: { '@type': 'Country', name: 'United Arab Emirates' },
        provider: { '@id': `${config.marketplaceRootURL}#organization` },
        ...(price
          ? {
              offers: {
                '@type': 'AggregateOffer',
                priceCurrency: 'AED',
                lowPrice: price.low,
                highPrice: price.high,
                offerCount: price.offers,
              },
            }
          : {}),
      }
    : null;

  return (
    <Page
      title={pageTitle}
      description={pageDescription}
      scrollingDisabled={false}
      schema={serviceSchema ? [collectionSchema, serviceSchema] : collectionSchema}
    >
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <div className={css.header}>
            {breadcrumbs ? (
              <nav
                className={css.breadcrumbs}
                aria-label={intl.formatMessage({ id: 'ServicePage.breadcrumbsLabel' })}
              >
                {breadcrumbs.slice(0, -1).map((crumb, index) => (
                  <span key={crumb.path}>
                    <NamedLink
                      name={index === 0 ? 'LandingPage' : 'CategoryExecutorsPage'}
                      params={index === 0 ? {} : { categoryId }}
                      className={css.breadcrumbLink}
                    >
                      {crumb.name}
                    </NamedLink>
                    <span className={css.breadcrumbSeparator} aria-hidden="true">
                      ›
                    </span>
                  </span>
                ))}
                <span aria-current="page">{subcategoryLabel}</span>
              </nav>
            ) : (
              <button onClick={() => history.goBack()} className={css.backLink} type="button">
                ← <FormattedMessage id="CategoryExecutorsPage.backToCategories" />
              </button>
            )}
            <h1 className={css.title}>{heading}</h1>
            <p className={css.subtitle}>
              {loading ? (
                <FormattedMessage id="CategoryExecutorsPage.loading" />
              ) : (
                <FormattedMessage
                  id="CategoryExecutorsPage.foundCount"
                  values={{ count: filteredExecutors.length }}
                />
              )}
            </p>
          </div>

          {servicePage ? (
            <>
              <p className={css.intro}>{serviceText('intro')}</p>
              <section className={css.section}>
                <h2 className={css.sectionTitle}>
                  <FormattedMessage id="ServicePage.examplesTitle" />
                </h2>
                <ul className={css.examples}>
                  {[1, 2, 3, 4].map(n => (
                    <li key={n}>{serviceText(`example${n}`)}</li>
                  ))}
                </ul>
              </section>
            </>
          ) : null}

          <PriceRange price={price} />

          {servicePage ? (
            <NamedLink
              name="NewListingPage"
              to={{ search: newTaskSearch }}
              className={css.ctaButton}
            >
              <FormattedMessage id="ServicePage.cta" />
            </NamedLink>
          ) : null}

          {relatedServices.length > 0 ? (
            <section className={css.section}>
              <h2 className={css.sectionTitle}>
                <FormattedMessage id="CategoryExecutorsPage.popularServicesTitle" />
              </h2>
              <ul className={css.relatedServices}>
                {relatedServices.map(related => (
                  <li key={related.slug}>
                    <NamedLink
                      name="ServicePage"
                      params={{ categoryId, serviceSlug: related.slug }}
                      className={css.relatedServiceLink}
                    >
                      {getSubcategoryLabel(categoryId, related.subcategoryId, locale)}
                    </NamedLink>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {!servicePage && !loading && !error && executors.length > 0 && (
            <SubcategoryFilter
              categoryId={categoryId}
              selectedSubcategory={selectedSubcategory}
              onSubcategoryChange={setSelectedSubcategory}
            />
          )}

          {loading && (
            <div className={css.loading}>
              <div className={css.spinner}>⏳</div>
              <p>
                <FormattedMessage id="CategoryExecutorsPage.loadingExecutors" />
              </p>
            </div>
          )}

          {(error || (!loading && filteredExecutors.length === 0)) && (
            <div className={css.empty}>
              <p className={css.emptyIcon}>{error ? '⚠️' : '😔'}</p>
              <h2>
                <FormattedMessage
                  id={
                    error
                      ? 'CategoryExecutorsPage.errorTitle'
                      : activeSubcategory
                      ? 'CategoryExecutorsPage.noExecutorsInSubcategory'
                      : 'CategoryExecutorsPage.noExecutorsTitle'
                  }
                />
              </h2>
              <p className={css.noExecutorsMessage}>
                {error ? (
                  <FormattedMessage id="CategoryExecutorsPage.errorMessage" />
                ) : (
                  <FormattedMessage
                    id={
                      activeSubcategory
                        ? 'CategoryExecutorsPage.tryAnotherSubcategory'
                        : 'CategoryExecutorsPage.noExecutorsMessage'
                    }
                  />
                )}
              </p>
              {selectedSubcategory && !servicePage && !error && (
                <button
                  onClick={() => setSelectedSubcategory(null)}
                  className={css.resetFilterButton}
                >
                  <FormattedMessage id="CategoryExecutorsPage.showAllExecutors" />
                </button>
              )}
              <p className={css.hint}>
                <NamedLink name="LandingPage" className={css.backToHomeLink}>
                  ← <FormattedMessage id="CategoryExecutorsPage.backToHome" />
                </NamedLink>
              </p>
            </div>
          )}

          {!loading && !error && filteredExecutors.length > 0 && (
            <div className={css.tableContainer}>
              <table className={css.table}>
                <thead>
                  <tr>
                    <th className={css.thAvatar}></th>
                    <th className={css.thName}>
                      <FormattedMessage id="CategoryExecutorsPage.columnName" />
                    </th>
                    <th className={css.thVerification}>
                      <FormattedMessage id="CategoryExecutorsPage.columnVerification" />
                    </th>
                    <th className={css.thRegistration}>
                      <FormattedMessage id="CategoryExecutorsPage.columnRegistration" />
                    </th>
                    <th className={css.thReviews}>
                      <FormattedMessage id="CategoryExecutorsPage.columnReviews" />
                    </th>
                    <th className={css.thRating}>
                      <FormattedMessage id="CategoryExecutorsPage.columnRating" />
                    </th>
                    <th className={css.thActions}></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExecutors.map(executor => {
                    const isVerified = executor.isVerified === true;

                    return (
                      <tr key={executor.id} className={css.executorRow}>
                        <td className={css.tdAvatar}>
                          <NamedLink name="ProfilePage" params={{ id: executor.id }}>
                            {executor.profileImage ? (
                              <img
                                src={
                                  executor.profileImage.attributes?.variants?.['square-small']
                                    ?.url ||
                                  executor.profileImage.attributes?.variants?.default?.url ||
                                  executor.profileImage.attributes?.variants?.['square-small2x']
                                    ?.url
                                }
                                alt={executor.displayName}
                                className={css.avatar}
                              />
                            ) : (
                              <div className={css.avatarPlaceholder}>
                                {executor.abbreviatedName ||
                                  executor.displayName?.charAt(0) ||
                                  '?'}
                              </div>
                            )}
                          </NamedLink>
                        </td>

                        <td className={css.tdName}>
                          <NamedLink
                            name="ProfilePage"
                            params={{ id: executor.id }}
                            className={css.nameLink}
                          >
                            {executor.displayName}
                          </NamedLink>
                        </td>

                        <td className={css.tdVerification}>
                          {isVerified ? (
                            <span className={css.verified}>
                              <VerificationBadge isVerified={true} />
                              <span className={css.verifiedText}>
                                <FormattedMessage id="CategoryExecutorsPage.verifiedYes" />
                              </span>
                            </span>
                          ) : (
                            <span className={css.notVerified}>
                              <FormattedMessage id="CategoryExecutorsPage.verifiedNo" />
                            </span>
                          )}
                        </td>

                        <td className={css.tdRegistration}>{formatDate(executor.createdAt)}</td>

                        <td className={css.tdReviews}>
                          <span className={css.reviewsCount}>
                            <FormattedMessage
                              id="CategoryExecutorsPage.reviewsCount"
                              values={{ count: executor.reviews.count }}
                            />
                          </span>
                        </td>

                        <td className={css.tdRating}>
                          {executor.reviews.count > 0 ? (
                            <div className={css.rating}>
                              <div className={css.stars}>
                                {renderStars(executor.reviews.averageRating)}
                              </div>
                              <span className={css.ratingNumber}>
                                {executor.reviews.averageRating.toFixed(1)}
                              </span>
                            </div>
                          ) : (
                            <span className={css.noRating}>—</span>
                          )}
                        </td>

                        <td className={css.tdActions}>
                          <NamedLink
                            name="ProfilePage"
                            params={{ id: executor.id }}
                            className={css.viewProfileButton}
                          >
                            <FormattedMessage id="CategoryExecutorsPage.viewProfile" />
                          </NamedLink>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {servicePage ? (
            <section className={css.section}>
              <h2 className={css.sectionTitle}>
                <FormattedMessage id="ServicePage.stepsTitle" />
              </h2>
              <ol className={css.steps}>
                {[1, 2, 3].map(n => (
                  <li key={n}>
                    <FormattedMessage id={`ServicePage.step${n}`} />
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CategoryExecutorsPageComponent;
