import React from 'react';
import { Heading, NamedLink } from '../../components';
import { useIntl } from '../../util/reactIntl';
import {
  SERVICE_CATEGORIES,
  getCategoryLabel,
  getSubcategoryLabel,
} from '../../config/serviceCategories';

import css from './ProfilePage.module.css';

/**
 * Отображает категории услуг с подкатегориями в публичном профиле Customer
 */
const SectionServiceCategories = props => {
  const { publicData } = props;
  const intl = useIntl();
  const locale = intl.locale === 'ru' ? 'ru' : 'en';

  if (!publicData) {
    return null;
  }

  const serviceCategories = publicData.serviceCategories || [];
  let subcategories = publicData.subcategories;

  // Десериализуем subcategories, если это строка
  if (typeof subcategories === 'string' && subcategories.trim() !== '') {
    try {
      subcategories = JSON.parse(subcategories);
    } catch (e) {
      console.warn('Failed to parse subcategories in profile:', e);
      subcategories = {};
    }
  } else if (subcategories === '' || subcategories === null || subcategories === undefined) {
    subcategories = {};
  }

  if (!Array.isArray(serviceCategories) || serviceCategories.length === 0) {
    return null;
  }

  return (
    <div className={css.sectionServiceCategories}>
      <Heading as="h2" rootClassName={css.sectionHeading}>
        {intl.formatMessage({ id: 'ProfilePage.serviceCategoriesTitle' })}
      </Heading>
      <div className={css.categoriesList}>
        {serviceCategories.map(categoryId => {
          const categoryLabel = getCategoryLabel(categoryId, locale);
          const categorySubcategories = subcategories?.[categoryId] || [];
          const hasCategoryPage = SERVICE_CATEGORIES.some(category => category.id === categoryId);

          return (
            <div key={categoryId} className={css.categoryBlock}>
              <div className={css.categoryName}>
                ✓{' '}
                {hasCategoryPage ? (
                  <NamedLink
                    name="CategoryExecutorsPage"
                    params={{ categoryId }}
                    className={css.categoryLink}
                  >
                    {categoryLabel}
                  </NamedLink>
                ) : (
                  categoryLabel
                )}
              </div>
              {categorySubcategories.length > 0 && (
                <div className={css.subcategoriesList}>
                  {categorySubcategories.map(subId => (
                    <span key={subId} className={css.subcategoryPill}>
                      {getSubcategoryLabel(categoryId, subId, locale)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SectionServiceCategories;
