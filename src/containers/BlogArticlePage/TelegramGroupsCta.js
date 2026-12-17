import React from 'react';

import { useIntl } from '../../util/reactIntl';
import { trackPlausible } from '../../analytics/plausibleEvents';
import { TELEGRAM_GROUPS } from '../../config/telegramGroups';
import { IconTelegram } from '../../components/ShareButton/ShareIcons';

import css from './BlogArticlePage.module.css';

/**
 * Buttons to YouDu's Telegram flea markets at the top of an article about
 * buying and selling secondhand. Clicks reach Plausible as telegram_group_click.
 */
const TelegramGroupsCta = ({ articleSlug }) => {
  const intl = useIntl();

  return (
    <aside className={css.telegramCta}>
      <p className={css.telegramCtaTitle}>
        {intl.formatMessage({ id: 'BlogArticlePage.telegramCtaTitle' })}
      </p>
      <p className={css.telegramCtaLead}>
        {intl.formatMessage({ id: 'BlogArticlePage.telegramCtaLead' })}
      </p>
      <div className={css.telegramButtons}>
        {TELEGRAM_GROUPS.map((group, index) => (
          <a
            key={group.handle}
            className={index === 0 ? css.telegramButtonMain : css.telegramButton}
            href={group.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackPlausible('telegram_group_click', {
                group: group.handle,
                place: 'blog',
                article: articleSlug,
              })
            }
          >
            <IconTelegram className={css.telegramIcon} />
            <span className={css.telegramButtonText}>
              <span className={css.telegramButtonName}>
                {intl.formatMessage({ id: group.nameId })}
              </span>
              <span className={css.telegramButtonMeta}>
                {group.handle} ·{' '}
                <span className={css.telegramMembers}>
                  {intl.formatMessage(
                    { id: 'BaraholkaPage.groupMembers' },
                    { count: intl.formatNumber(group.members) }
                  )}
                </span>
              </span>
            </span>
          </a>
        ))}
      </div>
    </aside>
  );
};

export default TelegramGroupsCta;
