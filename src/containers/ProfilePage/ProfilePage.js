import React, { useEffect, useState } from 'react';
import { compose } from 'redux';
import { connect } from 'react-redux';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import {
  REVIEW_TYPE_OF_PROVIDER,
  REVIEW_TYPE_OF_CUSTOMER,
  SCHEMA_TYPE_MULTI_ENUM,
  SCHEMA_TYPE_TEXT,
  SCHEMA_TYPE_YOUTUBE,
  propTypes,
} from '../../util/types';
import {
  NO_ACCESS_PAGE_USER_PENDING_APPROVAL,
  NO_ACCESS_PAGE_VIEW_LISTINGS,
  PROFILE_PAGE_PENDING_APPROVAL_VARIANT,
} from '../../util/urlHelpers';
import {
  isErrorNoViewingPermission,
  isErrorUserPendingApproval,
  isForbiddenError,
  isNotFoundError,
} from '../../util/errors';
import { pickCustomFieldProps } from '../../util/fieldHelpers';
import {
  getCurrentUserTypeRoles,
  hasPermissionToViewData,
  isUserAuthorized,
  isVerifiedUser,
} from '../../util/userHelpers';
import { richText } from '../../util/richText';
import { SERVICE_CATEGORIES, getCategoryLabel } from '../../config/serviceCategories';

import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import {
  Heading,
  H2,
  H4,
  Page,
  AvatarLarge,
  NamedLink,
  ListingCard,
  Reviews,
  ButtonTabNavHorizontal,
  LayoutSideNavigation,
  NamedRedirect,
  VerificationBadge,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../../containers/NotFoundPage/NotFoundPage';

import css from './ProfilePage.module.css';
import SectionDetailsMaybe from './SectionDetailsMaybe';
import SectionTextMaybe from './SectionTextMaybe';
import SectionPortfolio from './SectionPortfolio';
import { approvedPortfolioPhotos } from '../../util/portfolio';
import SectionMultiEnumMaybe from './SectionMultiEnumMaybe';
import SectionYoutubeVideoMaybe from './SectionYoutubeVideoMaybe';
import SectionServiceCategories from './SectionServiceCategories';
import SectionSpecialistContext from './SectionSpecialistContext';

const MAX_MOBILE_SCREEN_WIDTH = 768;
const MIN_LENGTH_FOR_LONG_WORDS = 20;
// Поисковики показывают в сниппете примерно столько символов описания
const META_DESCRIPTION_MAX_LENGTH = 160;
const NO_COMPLETED_WORKS = [];

const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[a-z]{2,}/gi;
const PHONE_CANDIDATE_PATTERN = /\+?\d[\d\s().-]{7,}\d/g;
// Fewer digits than a phone number has: prices like "10 000 000" stay
const MIN_PHONE_DIGITS = 9;

// Contacts stay in the bio on the page but not in search snippets and structured data
const withoutContacts = text =>
  text
    .replace(EMAIL_PATTERN, '')
    .replace(PHONE_CANDIDATE_PATTERN, match =>
      match.replace(/\D/g, '').length >= MIN_PHONE_DIGITS ? '' : match
    );

export const metaDescriptionFromBio = bio => {
  const text = withoutContacts(bio)
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;:!?])/g, '$1')
    .replace(/[\s,;:]+$/, '')
    .trim();
  if (text.length <= META_DESCRIPTION_MAX_LENGTH) {
    return text;
  }
  const cut = text.slice(0, META_DESCRIPTION_MAX_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim()}…`;
};

// Specialists list the services they do; customers who only post tasks have none
export const serviceLabels = (publicData, locale) => {
  const ids = publicData?.userType === 'customer' ? publicData?.serviceCategories : null;
  return Array.isArray(ids)
    ? ids
        .filter(id => SERVICE_CATEGORIES.some(category => category.id === id))
        .map(id => getCategoryLabel(id, locale))
    : [];
};

const capitalizeFirstLetter = str =>
  str ? str.charAt(0).toUpperCase() + str.slice(1) : str;

const formatRegistrationDate = (dateValue, intl) => {
  if (!dateValue) {
    return null;
  }

  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const formatted = intl.formatDate(date, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  if (intl.locale?.toLowerCase().startsWith('ru')) {
    const withoutSuffix = formatted.replace(/ г\.?$/i, '').trim();
    const parts = withoutSuffix.split(/\s+/);
    if (parts.length >= 3) {
      const [day, month, year] = parts;
      const monthCapitalized = capitalizeFirstLetter(month);
      return `${day} ${monthCapitalized} ${year} года`;
    }
  }

  return formatted;
};

export const AsideContent = props => {
  const { user, displayName, showLinkToProfileSettingsPage } = props;
  const isVerified = isVerifiedUser(user);
  const instagram = user?.attributes?.profile?.publicData?.instagram;

  return (
    <div className={css.asideContent}>
      <AvatarLarge className={css.avatar} user={user} disableProfileLink />
      
      {/* Verification status under avatar */}
      <div className={css.verificationStatus}>
        {isVerified ? (
          <div className={css.verifiedBadge}>
            <span className={css.verifiedIcon}>✓</span>
            <span className={css.verifiedText}>
              <FormattedMessage id="ProfilePage.verified" />
            </span>
          </div>
        ) : (
          <div className={css.notVerifiedBadge}>
            <span className={css.notVerifiedText}>
              <FormattedMessage id="ProfilePage.notVerified" />
            </span>
          </div>
        )}
      </div>

      {/* Instagram under avatar */}
      {instagram && (
        <a
          href={`https://www.instagram.com/${instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')}`}
          target="_blank"
          rel="noopener noreferrer"
          className={css.instagramLink}
        >
          <svg className={css.instagramIcon} viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
          </svg>
          @{instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')}
        </a>
      )}

      <H2 as="h1" className={css.mobileHeading}>
        {displayName ? (
          <>
            <FormattedMessage id="ProfilePage.mobileHeading" values={{ name: displayName }} />
          </>
        ) : null}
      </H2>
      {showLinkToProfileSettingsPage ? (
        <>
          <NamedLink className={css.editLinkMobile} name="ProfileSettingsPage">
            <FormattedMessage id="ProfilePage.editProfileLinkMobile" />
          </NamedLink>
          <NamedLink className={css.editLinkDesktop} name="ProfileSettingsPage">
            <FormattedMessage id="ProfilePage.editProfileLinkDesktop" />
          </NamedLink>
        </>
      ) : null}
    </div>
  );
};

export const ReviewsErrorMaybe = props => {
  const { queryReviewsError } = props;
  return queryReviewsError ? (
    <p className={css.error}>
      <FormattedMessage id="ProfilePage.loadingReviewsFailed" />
    </p>
  ) : null;
};

export const MobileReviews = props => {
  const { reviews, queryReviewsError, userTypeRoles } = props;
  const reviewsOfProvider = reviews.filter(r => r.attributes.type === REVIEW_TYPE_OF_PROVIDER);
  const reviewsOfCustomer = reviews.filter(r => r.attributes.type === REVIEW_TYPE_OF_CUSTOMER);

  const showListingOwnerReviews = !!userTypeRoles?.customer;
  const showServiceProviderReviews = !!userTypeRoles?.provider;

  if (!showListingOwnerReviews && !showServiceProviderReviews) {
    return null;
  }

  return (
    <div className={css.mobileReviews}>
      {showListingOwnerReviews ? (
        <>
          <H4 as="h2" className={css.mobileReviewsTitle}>
            <FormattedMessage
              id="ProfilePage.reviewsFromMyCustomersTitle"
              values={{ count: reviewsOfProvider.length }}
            />
          </H4>
          <ReviewsErrorMaybe queryReviewsError={queryReviewsError} />
          <Reviews reviews={reviewsOfProvider} />
        </>
      ) : null}

      {showServiceProviderReviews ? (
        <>
          <H4 as="h2" className={css.mobileReviewsTitle}>
            <FormattedMessage
              id="ProfilePage.reviewsAsACustomerTitle"
              values={{ count: reviewsOfCustomer.length }}
            />
          </H4>
          <ReviewsErrorMaybe queryReviewsError={queryReviewsError} />
          <Reviews reviews={reviewsOfCustomer} />
        </>
      ) : null}
    </div>
  );
};

export const DesktopReviews = props => {
  const { reviews, queryReviewsError, userTypeRoles } = props;
  const { customer: canCreateListings, provider: isServiceProvider } = userTypeRoles;

  const reviewsOfProvider = reviews.filter(r => r.attributes.type === REVIEW_TYPE_OF_PROVIDER);
  const reviewsOfCustomer = reviews.filter(r => r.attributes.type === REVIEW_TYPE_OF_CUSTOMER);

  const showListingOwnerReviews = !!canCreateListings;
  const showServiceProviderReviews = !!isServiceProvider;

  if (!showListingOwnerReviews && !showServiceProviderReviews) {
    return null;
  }

  const initialReviewState = showListingOwnerReviews
    ? REVIEW_TYPE_OF_PROVIDER
    : REVIEW_TYPE_OF_CUSTOMER;
  const [showReviewsType, setShowReviewsType] = useState(initialReviewState);

  const isReviewTypeProviderSelected = showReviewsType === REVIEW_TYPE_OF_PROVIDER;
  const isReviewTypeCustomerSelected = showReviewsType === REVIEW_TYPE_OF_CUSTOMER;

  const providerTab = showListingOwnerReviews
    ? [
        {
          text: (
            <Heading as="h3" rootClassName={css.desktopReviewsTitle}>
              <FormattedMessage
                id="ProfilePage.reviewsFromMyCustomersTitle"
                values={{ count: reviewsOfProvider.length }}
              />
            </Heading>
          ),
          selected: isReviewTypeProviderSelected,
          onClick: () => setShowReviewsType(REVIEW_TYPE_OF_PROVIDER),
        },
      ]
    : [];

  const customerTab = showServiceProviderReviews
    ? [
        {
          text: (
            <Heading as="h3" rootClassName={css.desktopReviewsTitle}>
              <FormattedMessage
                id="ProfilePage.reviewsAsACustomerTitle"
                values={{ count: reviewsOfCustomer.length }}
              />
            </Heading>
          ),
          selected: isReviewTypeCustomerSelected,
          onClick: () => setShowReviewsType(REVIEW_TYPE_OF_CUSTOMER),
        },
      ]
    : [];

  const desktopReviewTabs = [...providerTab, ...customerTab];

  if (desktopReviewTabs.length <= 1) {
    return (
      <div className={css.desktopReviews}>
        <div className={css.desktopReviewsWrapper}>
          {showListingOwnerReviews ? (
            <Heading as="h3" rootClassName={css.desktopReviewsTitle}>
              <FormattedMessage
                id="ProfilePage.reviewsFromMyCustomersTitle"
                values={{ count: reviewsOfProvider.length }}
              />
            </Heading>
          ) : (
            <Heading as="h3" rootClassName={css.desktopReviewsTitle}>
              <FormattedMessage
                id="ProfilePage.reviewsAsACustomerTitle"
                values={{ count: reviewsOfCustomer.length }}
              />
            </Heading>
          )}
          <ReviewsErrorMaybe queryReviewsError={queryReviewsError} />
          <Reviews
            reviews={showListingOwnerReviews ? reviewsOfProvider : reviewsOfCustomer}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={css.desktopReviews}>
      <div className={css.desktopReviewsWrapper}>
        <ButtonTabNavHorizontal className={css.desktopReviewsTabNav} tabs={desktopReviewTabs} />

        <ReviewsErrorMaybe queryReviewsError={queryReviewsError} />

        {isReviewTypeProviderSelected ? (
          <Reviews reviews={reviewsOfProvider} />
        ) : (
          <Reviews reviews={reviewsOfCustomer} />
        )}
      </div>
    </div>
  );
};

export const ListingOwnerStats = props => {
  const { reviews, user, userTypeRoles, completedTaskCount = 0 } = props;
  const intl = useIntl();
  
  const canCreateListings = !!userTypeRoles?.customer;
  const isPureProvider = canCreateListings && !userTypeRoles?.provider;

  const tasksLabelId = isPureProvider
    ? 'ProfilePage.proposedTasks'
    : 'ProfilePage.completedTasks';

  // Статистика только для владельцев заданий (могут создавать листинги)
  if (!canCreateListings) {
    return null;
  }

  // Отзывы о владельце задания (тип ofProvider)
  const reviewsOfListingOwner = reviews.filter(
    r => r.attributes.type === REVIEW_TYPE_OF_PROVIDER
  );
  
  // Расчёт среднего рейтинга
  const calculateAverageRating = reviews => {
    if (!reviews || reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, review) => acc + review.attributes.rating, 0);
    return (sum / reviews.length).toFixed(1);
  };

  const averageRating = calculateAverageRating(reviewsOfListingOwner);
  // Для Provider (заказчик): показываем количество закрытых листингов
  // Для Customer (исполнитель): показываем количество выполненных транзакций
  const completedTasks = completedTaskCount || 0;
  
  // Дата регистрации
  const createdAt = user?.attributes?.createdAt;
  const registrationDate = formatRegistrationDate(createdAt, intl);

  // Отображаем звезды с точным расчётом
  const renderStars = rating => {
    const stars = [];
    
    for (let i = 1; i <= 5; i++) {
      if (i <= Math.floor(rating)) {
        // Полная золотая звезда
        stars.push(
          <span key={`star-${i}`} style={{ color: '#FFD700', fontSize: '20px' }}>
            ★
          </span>
        );
      } else if (i === Math.ceil(rating) && rating % 1 !== 0) {
        // Половинная звезда (используем позиционирование)
        stars.push(
          <span 
            key={`star-${i}`} 
            style={{ 
              position: 'relative', 
              display: 'inline-block',
              fontSize: '20px',
            }}
          >
            <span style={{ color: '#E0E0E0' }}>★</span>
            <span 
              style={{ 
                position: 'absolute',
                left: 0,
                top: 0,
                width: '50%',
                overflow: 'hidden',
                color: '#FFD700',
              }}
            >
              ★
            </span>
          </span>
        );
      } else {
        // Пустая серая звезда
        stars.push(
          <span key={`star-${i}`} style={{ color: '#E0E0E0', fontSize: '20px' }}>
            ★
          </span>
        );
      }
    }
    return stars;
  };

  return (
    <div className={css.customerStats}>
      <div className={css.statsGrid}>
        {/* Рейтинг */}
        <div className={css.statItem}>
          <div className={css.statLabel}>
            <FormattedMessage id="ProfilePage.rating" />
          </div>
          <div className={css.statValue}>
            <div className={css.starsContainer}>
              {renderStars(parseFloat(averageRating))}
              <span className={css.ratingNumber}>{averageRating}</span>
            </div>
          </div>
        </div>

        {/* Количество выполненных заданий */}
        <div className={css.statItem}>
          <div className={css.statLabel}>
            <FormattedMessage id={tasksLabelId} />
          </div>
          <div className={css.statValue}>
            <span className={classNames(css.taskCount, {
              [css.taskCountLarge]: completedTasks >= 100,
              [css.taskCountMedium]: completedTasks >= 10 && completedTasks < 100,
            })}>
              {completedTasks >= 1000 
                ? `${(completedTasks / 1000).toFixed(1)}k`.replace('.0k', 'k')
                : completedTasks}
            </span>
          </div>
        </div>

        {/* Дата регистрации */}
        {registrationDate && (
          <div className={css.statItem}>
            <div className={css.statLabel}>
              <FormattedMessage id="ProfilePage.memberSince" />
            </div>
            <div className={css.statValue}>
              <span className={css.dateValue}>{registrationDate}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const CustomUserFields = props => {
  const { publicData, metadata, userFieldConfig } = props;

  const shouldPickUserField = fieldConfig => fieldConfig?.showConfig?.displayInProfile !== false;
  const propsForCustomFields =
    pickCustomFieldProps(publicData, metadata, userFieldConfig, 'userType', shouldPickUserField) ||
    [];

  return (
    <>
      <SectionDetailsMaybe {...props} />
      {/* Кастомное отображение категорий с подкатегориями для Customer */}
      {publicData?.userType === 'customer' && publicData?.serviceCategories?.length > 0 && (
        <SectionServiceCategories publicData={publicData} />
      )}
      {publicData?.userType === 'customer' && (
        <SectionSpecialistContext publicData={publicData} userFieldConfig={userFieldConfig} />
      )}
      {propsForCustomFields.map(customFieldProps => {
        const { schemaType, key, ...fieldProps } = customFieldProps;
        // Пропускаем serviceCategories - показываем через SectionServiceCategories
        if (key === 'serviceCategories') {
          return null;
        }
        // Пропускаем instagram - показываем в AsideContent под аватаром
        if (key === 'instagram') {
          return null;
        }
        return schemaType === SCHEMA_TYPE_MULTI_ENUM ? (
          <SectionMultiEnumMaybe key={key} {...fieldProps} />
        ) : schemaType === SCHEMA_TYPE_TEXT ? (
          <SectionTextMaybe key={key} {...fieldProps} />
        ) : schemaType === SCHEMA_TYPE_YOUTUBE ? (
          <SectionYoutubeVideoMaybe key={key} {...fieldProps} />
        ) : null;
      })}
    </>
  );
};

export const MainContent = props => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    user,
    userShowError,
    bio,
    displayName,
    listings,
    queryListingsError,
    reviews = [],
    queryReviewsError,
    completedWorks = [],
    completedWorksLoaded = false,
    publicData,
    metadata,
    userFieldConfig,
    intl,
    hideReviews,
    userTypeRoles,
  } = props;

  const openListings = listings.filter(l => l?.attributes?.state === 'published');
  const closedListings = listings.filter(l => l?.attributes?.state === 'closed');
  const hasOpenListings = openListings.length > 0;
  const hasClosedListings = closedListings.length > 0;
  const hasMatchMedia = typeof window !== 'undefined' && window?.matchMedia;
  const isMobileLayout =
    mounted && hasMatchMedia
      ? window.matchMedia(`(max-width: ${MAX_MOBILE_SCREEN_WIDTH}px)`)?.matches
      : true;

  const hasBio = !!bio;
  const bioWithLinks = richText(bio, {
    linkify: true,
    longWordMinLength: MIN_LENGTH_FOR_LONG_WORDS,
    longWordClass: css.longWord,
  });

  const listingsContainerClasses = classNames(css.listingsContainer, {
    [css.withBioMissingAbove]: !hasBio,
  });

  if (userShowError || queryListingsError) {
    return (
      <p className={css.error}>
        <FormattedMessage id="ProfilePage.loadingDataFailed" />
      </p>
    );
  }
  const isVerified = isVerifiedUser(user);
  const portfolioPhotos = approvedPortfolioPhotos({ publicData, metadata });

  return (
    <div>
      <H2 className={css.desktopHeading}>
        <FormattedMessage id="ProfilePage.desktopHeading" values={{ name: displayName }} />
        <VerificationBadge isVerified={isVerified} />
      </H2>
      {hasBio ? <p className={css.bio}>{bioWithLinks}</p> : null}

      {/* Портфолио - после Bio, только для специалистов (userType === 'customer') */}
      {publicData?.userType === 'customer' && portfolioPhotos.length > 0 && (
        <SectionPortfolio photos={portfolioPhotos} />
      )}

      {/* Отзывы - сразу после Bio */}
      {hideReviews ? null : isMobileLayout ? (
        <MobileReviews
          reviews={reviews}
          queryReviewsError={queryReviewsError}
          userTypeRoles={userTypeRoles}
        />
      ) : (
        <DesktopReviews
          reviews={reviews}
          queryReviewsError={queryReviewsError}
          userTypeRoles={userTypeRoles}
        />
      )}

      {/* Статистика владельца заданий */}
      <ListingOwnerStats
        reviews={reviews}
        user={user}
        userTypeRoles={userTypeRoles}
        completedTaskCount={completedWorks.length}
      />

      {displayName ? (
        <CustomUserFields
          publicData={publicData}
          metadata={metadata}
          userFieldConfig={userFieldConfig}
          intl={intl}
        />
      ) : null}

      {/* Open listings section - only for Provider (can create listings) */}
      {userTypeRoles.customer ? (
        hasOpenListings ? (
          <div className={listingsContainerClasses}>
            <H4 as="h2" className={css.listingsTitle}>
              <FormattedMessage
                id="ProfilePage.openListingsTitle"
                values={{ count: openListings.length }}
              />
            </H4>
            <ul className={css.listings}>
              {openListings.map(l => (
                <li className={css.listing} key={l.id.uuid}>
                  <ListingCard listing={l} showAuthorInfo={false} />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className={listingsContainerClasses}>
            <H4 as="h2" className={css.listingsTitle}>
              <FormattedMessage id="ProfilePage.openListingsTitle" values={{ count: 0 }} />
            </H4>
            <p className={css.emptyState}>
              <FormattedMessage id="ProfilePage.emptyOpenListings" />
            </p>
          </div>
        )
      ) : null}
      {/* Completed tasks section - для ВСЕХ пользователей */}
      {completedWorks.length > 0 ? (
        // Show completed transactions for ALL user types
        <div className={classNames(css.listingsContainer, css.completedListings)}>
          <H4 as="h2" className={css.listingsTitle}>
            <FormattedMessage
              id={userTypeRoles.customer ? "ProfilePage.completedListingsTitle" : "ProfilePage.completedTasksTitle"}
              values={{ count: completedWorks.length }}
            />
          </H4>
          <div className={css.completedTasksList}>
            {completedWorks.map(work => {
              const hasPrice = work.price && work.price > 0;
              const formattedPrice = hasPrice
                ? new Intl.NumberFormat(intl.locale, {
                    style: 'currency',
                    currency: work.currency || 'AED',
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0,
                  }).format(work.price)
                : null;

              return (
                <div key={work.transactionId} className={css.completedTaskItem}>
                  <div className={css.taskIcon}>✓</div>
                  <div className={css.taskInfo}>
                    <h4 className={css.taskTitle}>{work.listingTitle}</h4>
                    <div className={css.taskMeta}>
                      <p className={css.taskDate}>
                        {/* Сервер живёт в UTC, браузер — по местному времени: без
                            общего пояса дата на сервере и в браузере разойдётся */}
                        {new Date(work.completedAt).toLocaleDateString(intl.locale, {
                          timeZone: 'Asia/Dubai',
                        })}
                      </p>
                      {hasPrice && (
                        <p className={css.taskPrice}>{formattedPrice}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : completedWorksLoaded ? (
        // Empty state for both user types
        <div className={classNames(css.listingsContainer, css.completedListings)}>
          <H4 as="h2" className={css.listingsTitle}>
            <FormattedMessage 
              id={userTypeRoles.customer ? "ProfilePage.completedListingsTitle" : "ProfilePage.completedTasksTitle"}
              values={{ count: 0 }} 
            />
          </H4>
          <p className={css.emptyState}>
            <FormattedMessage 
              id={userTypeRoles.customer ? "ProfilePage.emptyCompletedListings" : "ProfilePage.emptyCompletedTasks"}
            />
          </p>
        </div>
      ) : null}
    </div>
  );
};

/**
 * ProfilePageComponent
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.scrollingDisabled - Whether the scrolling is disabled
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {boolean} props.useCurrentUser - Whether to use the current user
 * @param {propTypes.user|propTypes.currentUser} props.user - The user
 * @param {propTypes.error} props.userShowError - The user show error
 * @param {propTypes.error} props.queryListingsError - The query listings error
 * @param {Array<propTypes.listing|propTypes.ownListing>} props.listings - The listings
 * @param {Array<propTypes.review>} props.reviews - The reviews
 * @param {propTypes.error} props.queryReviewsError - The query reviews error
 * @returns {JSX.Element} ProfilePageComponent
 */
export const ProfilePageComponent = props => {
  const config = useConfiguration();
  const intl = useIntl();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    scrollingDisabled,
    params: pathParams,
    currentUser,
    useCurrentUser,
    userShowError,
    user,
    ...rest
  } = props;
  const isVariant = pathParams.variant?.length > 0;
  const isPreview = isVariant && pathParams.variant === PROFILE_PAGE_PENDING_APPROVAL_VARIANT;

  // Stripe's onboarding needs a business URL for each seller, but the profile page can be
  // too empty for the provider at the time they are creating their first listing.
  // To remedy the situation, we redirect Stripe's crawler to the landing page of the marketplace.
  // TODO: When there's more content on the profile page, we should consider by-passing this redirection.
  const searchParams = rest?.location?.search;
  const isStorefront = searchParams
    ? new URLSearchParams(searchParams)?.get('mode') === 'storefront'
    : false;
  if (isStorefront) {
    return <NamedRedirect name="LandingPage" />;
  }

  const isCurrentUser = currentUser?.id && currentUser?.id?.uuid === pathParams.id;
  const profileUser = useCurrentUser ? currentUser : user;
  const { bio, displayName, publicData, metadata } = profileUser?.attributes?.profile || {};
  const { userFields } = config.user;
  const isPrivateMarketplace = config.accessControl.marketplace.private === true;
  const isUnauthorizedUser = currentUser && !isUserAuthorized(currentUser);
  const isUnauthorizedOnPrivateMarketplace = isPrivateMarketplace && isUnauthorizedUser;
  const hasUserPendingApprovalError = isErrorUserPendingApproval(userShowError);
  const hasNoViewingRightsUser = currentUser && !hasPermissionToViewData(currentUser);
  const hasNoViewingRightsOnPrivateMarketplace = isPrivateMarketplace && hasNoViewingRightsUser;

  const userTypeRoles = getCurrentUserTypeRoles(config, profileUser);

  const isDataLoaded = isPreview
    ? currentUser != null || userShowError != null
    : hasNoViewingRightsOnPrivateMarketplace
    ? currentUser != null || userShowError != null
    : user != null || userShowError != null;

  const services = serviceLabels(publicData, intl.locale === 'ru' ? 'ru' : 'en');
  const schemaTitleVars = { name: displayName, marketplaceName: config.marketplaceName };
  const schemaTitle =
    services.length > 0
      ? intl.formatMessage(
          { id: 'ProfilePage.schemaTitleWithService' },
          { ...schemaTitleVars, service: services[0] }
        )
      : intl.formatMessage({ id: 'ProfilePage.schemaTitle' }, schemaTitleVars);
  const bioDescription = bio ? metaDescriptionFromBio(bio) : '';
  const schemaDescription =
    bioDescription || intl.formatMessage({ id: 'ProfilePage.schemaDescription' }, schemaTitleVars);

  if (!isDataLoaded) {
    return null;
  } else if (!isPreview && isNotFoundError(userShowError)) {
    return <NotFoundPage staticContext={props.staticContext} />;
  } else if (!isPreview && (isUnauthorizedOnPrivateMarketplace || hasUserPendingApprovalError)) {
    return (
      <NamedRedirect
        name="NoAccessPage"
        params={{ missingAccessRight: NO_ACCESS_PAGE_USER_PENDING_APPROVAL }}
      />
    );
  } else if (
    (!isPreview && hasNoViewingRightsOnPrivateMarketplace && !isCurrentUser) ||
    isErrorNoViewingPermission(userShowError)
  ) {
    // Someone without viewing rights on a private marketplace is trying to
    // view a profile page that is not their own – redirect to NoAccessPage
    return (
      <NamedRedirect
        name="NoAccessPage"
        params={{ missingAccessRight: NO_ACCESS_PAGE_VIEW_LISTINGS }}
      />
    );
  } else if (!isPreview && isForbiddenError(userShowError)) {
    // This can happen if private marketplace mode is active, but it's not reflected through asset yet.
    return (
      <NamedRedirect
        name="SignupPage"
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  } else if (isPreview && mounted && !isCurrentUser) {
    // Someone is manipulating the URL, redirect to current user's profile page.
    return isCurrentUser === false ? (
      <NamedRedirect name="ProfilePage" params={{ id: currentUser?.id?.uuid }} />
    ) : null;
  } else if ((isPreview || isPrivateMarketplace) && !mounted) {
    // This preview of the profile page is not rendered on server-side
    // and the first pass on client-side should render the same UI.
    return null;
  }

  // This is rendering normal profile page (not preview for pending-approval)
  return (
    <Page
      scrollingDisabled={scrollingDisabled}
      title={schemaTitle}
      description={schemaDescription}
      schema={{
        '@context': 'http://schema.org',
        '@type': 'ProfilePage',
        mainEntity: {
          '@type': 'Person',
          name: profileUser?.attributes?.profile?.displayName,
          description: schemaDescription,
          url: `${config.marketplaceRootURL}/u/${pathParams.id}`,
          ...(services.length > 0 ? { knowsAbout: services } : {}),
        },
        name: schemaTitle,
      }}
    >
      <LayoutSideNavigation
        sideNavClassName={css.aside}
        topbar={<TopbarContainer />}
        sideNav={
          <AsideContent
            user={profileUser}
            showLinkToProfileSettingsPage={mounted && isCurrentUser}
            displayName={displayName}
          />
        }
        footer={<FooterContainer />}
      >
        <MainContent
          user={profileUser}
          bio={bio}
          displayName={displayName}
          userShowError={userShowError}
          publicData={publicData}
          metadata={metadata}
          userFieldConfig={userFields}
          hideReviews={hasNoViewingRightsOnPrivateMarketplace}
          intl={intl}
          userTypeRoles={userTypeRoles}
          {...rest}
        />
      </LayoutSideNavigation>
    </Page>
  );
};

const mapStateToProps = state => {
  const { currentUser } = state.user;
  const {
    userId,
    userShowError,
    queryListingsError,
    userListingRefs,
    reviews = [],
    queryReviewsError,
    completedWorksUserId,
    completedWorks,
    completedWorksLoaded,
  } = state.ProfilePage;
  const userMatches = getMarketplaceEntities(state, [{ type: 'user', id: userId }]);
  const user = userMatches.length === 1 ? userMatches[0] : null;
  const hasCompletedWorksOfUser = !!userId && completedWorksUserId === userId.uuid;

  // Show currentUser's data if it's not approved yet
  const isCurrentUser = userId?.uuid === currentUser?.id?.uuid;
  const useCurrentUser =
    isCurrentUser && !(isUserAuthorized(currentUser) && hasPermissionToViewData(currentUser));

  return {
    scrollingDisabled: isScrollingDisabled(state),
    currentUser,
    useCurrentUser,
    user,
    userShowError,
    queryListingsError,
    listings: getMarketplaceEntities(state, userListingRefs),
    reviews,
    queryReviewsError,
    completedWorks: hasCompletedWorksOfUser ? completedWorks : NO_COMPLETED_WORKS,
    completedWorksLoaded: hasCompletedWorksOfUser && completedWorksLoaded,
  };
};

const ProfilePage = compose(connect(mapStateToProps))(ProfilePageComponent);

export default ProfilePage;
