import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';

import css from './BaraholkaSiteInvite.module.css';

const SITE_URLS = {
  ru: 'https://baraholka.ae/ru/dubai/',
  en: 'https://baraholka.ae/en/dubai/',
};

/**
 * Invitation to baraholka.ae, YouDu's own classifieds site, shown before the
 * Telegram flea markets. Search engines should follow the link and the site
 * should see where visitors come from, so rel has no nofollow or noreferrer.
 */
const BaraholkaSiteInvite = ({ className }) => {
  const intl = useIntl();
  const url = SITE_URLS[intl.locale] || SITE_URLS.ru;

  return (
    <p className={classNames(css.root, className)}>
      <FormattedMessage
        id="BaraholkaSiteInvite.text"
        values={{
          link: (
            <a className={css.link} href={url} target="_blank" rel="noopener">
              <FormattedMessage id="BaraholkaSiteInvite.link" />
            </a>
          ),
        }}
      />
    </p>
  );
};

export default BaraholkaSiteInvite;
