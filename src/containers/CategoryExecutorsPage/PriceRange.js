import React from 'react';
import { useIntl } from '../../util/reactIntl';

import css from './CategoryExecutorsPage.module.css';

/**
 * Обычная цена по откликам специалистов YouDu. Блока нет, пока откликов мало:
 * сервер не отдаёт цену, на которую нельзя опереться.
 */
const PriceRange = ({ price }) => {
  const intl = useIntl();
  if (!price) {
    return null;
  }
  const amount = value => intl.formatNumber(value);

  return (
    <section className={css.prices}>
      <h2 className={css.sectionTitle}>{intl.formatMessage({ id: 'CategoryPrices.title' })}</h2>
      <p className={css.priceRange}>
        {intl.formatMessage(
          { id: 'CategoryPrices.range' },
          { low: amount(price.low), high: amount(price.high) }
        )}
      </p>
      <p className={css.priceMedian}>
        {intl.formatMessage({ id: 'CategoryPrices.median' }, { median: amount(price.median) })}
      </p>
      <p className={css.priceBasis}>
        {intl.formatMessage(
          { id: 'CategoryPrices.basis' },
          { offers: price.offers, tasks: price.tasks }
        )}
      </p>
    </section>
  );
};

export default PriceRange;
