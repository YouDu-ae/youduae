import React, { useEffect, useRef, useState } from 'react';
import { func, node, number, oneOf, oneOfType, string } from 'prop-types';
import classNames from 'classnames';

import { fetchPriceHint } from '../../util/api';
import { useIntl } from '../../util/reactIntl';
import { trackPriceHintApplied, trackPriceHintWarning } from '../../analytics/plausibleEvents';

import css from './PriceHint.module.css';

/**
 * Подсказка цены по откликам мастеров на YouDu: обычный диапазон и мягкое
 * предупреждение с кнопкой «Поставить X AED», если цена ниже рекомендованной.
 *
 * В мастере задания (place="wizard") диапазон виден всегда, а предупреждение —
 * только при низкой цене. На странице своего задания (place="task") карточка
 * появляется, только если цена ниже рекомендованной. Пока по категории мало
 * откликов, сервер отвечает null, и подсказки нет совсем.
 */

// Пока человек набирает «1000», цена успевает побыть и «1», и «100»: без паузы
// предупреждение мигало бы на каждой цифре.
const SETTLE_MS = 700;

// Цифры меняются за часы, а не за минуты: одного запроса на категорию за визит хватает.
const hints = new Map();

const loadHint = (category, subcategory) => {
  const key = `${category}|${subcategory || ''}`;
  if (!hints.has(key)) {
    hints.set(
      key,
      fetchPriceHint({ category, subcategory })
        .then(response => response?.hint || null)
        .catch(error => {
          hints.delete(key);
          throw error;
        })
    );
  }
  return hints.get(key);
};

const PriceHint = props => {
  const { category, subcategory, price, place, onApply, otherPriceLink, className } = props;
  const intl = useIntl();
  const t = (id, values) => intl.formatMessage({ id: `PriceHint.${id}` }, values);
  const [hint, setHint] = useState(null);
  const [settledPrice, setSettledPrice] = useState(price);
  const [status, setStatus] = useState('idle');
  const warnedFor = useRef(null);

  useEffect(() => {
    if (!category) {
      setHint(null);
      return undefined;
    }

    let cancelled = false;
    loadHint(category, subcategory)
      .then(data => {
        if (!cancelled) {
          setHint(data);
        }
      })
      .catch(error => {
        // Подсказка необязательна: без неё задание создаётся как раньше
        console.error('Не удалось загрузить подсказку цены:', error);
        if (!cancelled) {
          setHint(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [category, subcategory]);

  useEffect(() => {
    if (place !== 'wizard') {
      setSettledPrice(price);
      return undefined;
    }
    const timer = setTimeout(() => setSettledPrice(price), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [price, place]);

  const amount = Number(settledPrice);
  const isLow = !!hint && amount > 0 && amount < hint.recommended;

  useEffect(() => {
    const key = `${category}|${hint?.recommended}`;
    if (isLow && warnedFor.current !== key) {
      warnedFor.current = key;
      trackPriceHintWarning({ place, category, basis: hint.basis });
    }
  }, [isLow, category, hint, place]);

  if (!hint || (place === 'task' && !isLow && status !== 'done')) {
    return null;
  }

  // No-break space and word joiner: "500–1 100 AED" never splits across lines.
  const aed = value => `${intl.formatNumber(value)}\u00a0AED`;
  const range =
    hint.low === hint.high
      ? t('about', { amount: aed(hint.low) })
      : `${intl.formatNumber(hint.low)}–\u2060${aed(hint.high)}`;
  const recommended = aed(hint.recommended);
  const analytics = { place, category, basis: hint.basis };

  const apply = () => {
    const result = onApply(hint.recommended);
    if (!result || typeof result.then !== 'function') {
      trackPriceHintApplied(analytics);
      return;
    }
    setStatus('saving');
    result.then(
      () => {
        trackPriceHintApplied(analytics);
        setStatus('done');
      },
      error => {
        console.error('Не удалось изменить цену задания:', error);
        setStatus('failed');
      }
    );
  };

  const applyButton = (
    <button
      type="button"
      className={css.apply}
      onClick={apply}
      disabled={status === 'saving'}
    >
      {status === 'saving' ? t('saving') : t('apply', { recommended })}
    </button>
  );

  if (place === 'task') {
    return (
      <div className={classNames(css.root, css.card, className)} role="status">
        {status === 'done' ? (
          <p className={css.done}>{t('applied', { price: recommended })}</p>
        ) : (
          <>
            <p className={css.text}>{t('silentText', { price: aed(amount), range })}</p>
            <p className={css.advice}>{t('advice', { recommended })}</p>
            <div className={css.actions}>
              {applyButton}
              {otherPriceLink}
            </div>
            {status === 'failed' ? <p className={css.error}>{t('applyFailed')}</p> : null}
          </>
        )}
      </div>
    );
  }

  return (
    <div className={classNames(css.root, className)}>
      <p className={css.range}>{t('range', { range })}</p>
      {isLow ? (
        <div className={css.warning} role="status">
          <p className={css.advice}>{t('advice', { recommended })}</p>
          <p className={css.note}>{t('smallTask')}</p>
          {applyButton}
        </div>
      ) : null}
    </div>
  );
};

PriceHint.defaultProps = {
  subcategory: null,
  price: null,
  otherPriceLink: null,
  className: null,
};

PriceHint.propTypes = {
  category: string,
  subcategory: string,
  // Цена в AED, как её ввёл человек: строка из поля или число.
  price: oneOfType([number, string]),
  place: oneOf(['wizard', 'task']).isRequired,
  // Получает рекомендованную цену. Может вернуть промис: тогда подсказка
  // показывает сохранение и его исход.
  onApply: func.isRequired,
  otherPriceLink: node,
  className: string,
};

export default PriceHint;
