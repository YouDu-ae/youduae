import React, { useState, useEffect } from 'react';
import { compose } from 'redux';
import { connect } from 'react-redux';
import { withRouter } from 'react-router-dom';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createResourceLocatorString, findRouteByRouteName } from '../../util/routes';
import { LISTING_UNIT_TYPES, propTypes } from '../../util/types';
import { timestampToDate } from '../../util/dates';
import { createSlug } from '../../util/urlHelpers';
import { requireListingImage } from '../../util/configHelpers';
import { markTransactionAsViewed } from '../../util/transactionNotifications';

import {
  ASSIGNMENT_PROCESS_NAME,
  INQUIRY_PROCESS_NAME,
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  resolveLatestProcessName,
  getProcess,
  isBookingProcess,
} from '../../transactions/transaction';

import { transitionPrivileged, updateListingStatus } from '../../util/api';

import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { isScrollingDisabled, manageDisableScrolling } from '../../ducks/ui.duck';
import { initializeCardPaymentData } from '../../ducks/stripe.duck.js';

import {
  H4,
  IconSpinner,
  NamedLink,
  NamedRedirect,
  Page,
  UserDisplayName,
  OrderBreakdown,
  OrderPanel,
  LayoutSingleColumn,
  Modal,
  PrimaryButton,
  SecondaryButton,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import { getStateData } from './TransactionPage.stateData';
import ActivityFeed from './ActivityFeed/ActivityFeed';
import DisputeModal from './DisputeModal/DisputeModal';
import ReviewModal from './ReviewModal/ReviewModal';
import TransactionPanel from './TransactionPanel/TransactionPanel';
import { listingTaskStatus } from './TransactionPanel/TaskSummaryMaybe';

import {
  makeTransition,
  sendMessage,
  sendReview,
  fetchMoreMessages,
  fetchTimeSlots,
  fetchTransactionLineItems,
  downloadFile,
} from './TransactionPage.duck';
import { fetchCurrentUserNotifications } from '../../ducks/user.duck';
import css from './TransactionPage.module.css';
import { getCurrentUserTypeRoles, hasPermissionToViewData } from '../../util/userHelpers.js';
import { trackJobCompleted, trackProviderSelected } from '../../analytics/plausibleEvents';

// Submit dispute and close the review modal
const onDisputeOrder = (
  currentTransactionId,
  transitionName,
  onTransition,
  setDisputeSubmitted
) => values => {
  const { disputeReason } = values;
  const params = disputeReason ? { protectedData: { disputeReason } } : {};
  onTransition(currentTransactionId, transitionName, params)
    .then(r => {
      return setDisputeSubmitted(true);
    })
    .catch(e => {
      // Do nothing.
    });
};

/**
 * The task author decides on a pending offer straight from the conversation.
 */
export const canDeclineOfferInChat = ({ isProviderRole, processName, lastTransition }) =>
  !!isProviderRole &&
  processName === ASSIGNMENT_PROCESS_NAME &&
  lastTransition === 'transition/inquire';

/**
 * Hiring is only offered while nobody else has been hired for the task, but a
 * pending offer can still be declined after that, so the specialist is not
 * left waiting.
 */
export const canAcceptOfferInChat = params =>
  canDeclineOfferInChat(params) && listingTaskStatus(params.listing) === 'open';

/**
 * «Сменить исполнителя» leaves the removed specialist's deal accepted, so its
 * chat would still offer to complete the task with the wrong person.
 */
export const isRemovedSpecialistDeal = ({ listing, customer }) => {
  const removed = listing?.attributes?.publicData?.excludedOfferCustomerIds;
  const specialistId = customer?.id?.uuid;
  return Array.isArray(removed) && !!specialistId && removed.includes(specialistId);
};

/**
 * What the task records about the specialist hired in this chat. The site and
 * the app read the hired specialist, the deal and the name from these fields.
 */
export const hiredListingUpdate = ({ listing, transaction, customer }) => ({
  listingId: listing?.id?.uuid,
  assignedTo: customer?.id?.uuid,
  status: 'in-progress',
  transactionId: transaction?.id?.uuid,
  executorName: customer?.attributes?.profile?.displayName,
});

/**
 * TransactionPage handles data loading for Sale and Order views to transaction pages in Inbox.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.params - The path params
 * @param {string} props.params.id - The transaction id
 * @param {PROVIDER|CUSTOMER} props.transactionRole - The transaction role
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {Object} props.history - The history object
 * @param {Function} props.history.push - The push function
 * @param {Object} props.location - The location object
 * @param {string} props.location.search - The search string
 * @param {propTypes.transaction} props.transaction - The transaction
 * @param {propTypes.error} props.fetchTransactionError - The fetch transaction error
 * @param {Array<propTypes.message>} props.messages - The messages
 * @param {boolean} props.fetchMessagesInProgress - Whether the fetch messages is in progress
 * @param {propTypes.error} props.fetchMessagesError - The fetch messages error
 * @param {number} props.totalMessagePages - The total message pages
 * @param {number} props.oldestMessagePageFetched - The oldest message page fetched
 * @param {propTypes.uuid} props.initialMessageFailedToTransaction - The initial message failed to be send to transaction
 * @param {boolean} props.sendMessageInProgress - Whether the send message is in progress
 * @param {propTypes.error} props.sendMessageError - The send message error
 * @param {boolean} props.savePaymentMethodFailed - Whether the payment method is saved
 * @param {string} props.transitionInProgress - The transition in progress
 * @param {propTypes.error} props.transitionError - The transition error
 * @param {Object<string, Object>} props.monthlyTimeSlots - The monthly time slots: { '2019-11': { timeSlots: [], fetchTimeSlotsInProgress: false, fetchTimeSlotsError: null } }
 * @param {Object<string, Object>} props.timeSlotsForDate - The time slots for date. E.g. { '2019-11-01': { timeSlots: [], fetchedAt: 1572566400000, fetchTimeSlotsError: null, fetchTimeSlotsInProgress: false } }
 * @param {propTypes.error} props.fetchTimeSlotsError - The fetch time slots error
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items
 * @param {propTypes.error} props.fetchLineItemsError - The fetch line items error
 * @param {boolean} props.fetchLineItemsInProgress - Whether the fetch line items is in progress
 * @param {boolean} props.sendReviewInProgress - Whether the send review is in progress
 * @param {boolean} props.sendReviewError - The send review error
 * @param {boolean} props.scrollingDisabled - Whether the scrolling is disabled
 * @param {Function} props.callSetInitialValues - The call set initial values function
 * @param {Function} props.onInitializeCardPaymentData - The on initialize card payment data function
 * @param {Function} props.onFetchTransactionLineItems - The on fetch transaction line items function
 * @param {Function} props.onManageDisableScrolling - The on manage disable scrolling function
 * @param {Function} props.onSendMessage - The on send message function
 * @param {Function} props.onSendReview - The on send review function
 * @param {Function} props.onShowMoreMessages - The on show more messages function
 * @param {Function} props.onTransition - The on transition function
 * @param {Function} props.onFetchTimeSlots - The on fetch time slots function
 * @param {Array<propTypes.transition>} props.nextTransitions - The next transitions
 * @returns {JSX.Element}
 */
export const TransactionPageComponent = props => {
  const [isDisputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeSubmitted, setDisputeSubmitted] = useState(false);
  const [isReviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();
  const {
    currentUser,
    initialMessageFailedToTransaction,
    savePaymentMethodFailed = false,
    fetchMessagesError,
    fetchMessagesInProgress,
    totalMessagePages,
    oldestMessagePageFetched,
    fetchTransactionError,
    fileDownloads,
    history,
    messages,
    onDownloadFile,
    onManageDisableScrolling,
    onSendMessage,
    onSendReview,
    onShowMoreMessages,
    params,
    scrollingDisabled,
    sendMessageError,
    sendMessageInProgress,
    sendReviewError,
    sendReviewInProgress,
    transaction,
    transactionRole,
    transitionInProgress,
    transitionError,
    onTransition,
    nextTransitions,
    callSetInitialValues,
    onInitializeCardPaymentData,
    updateInProgress,
    ...restOfProps
  } = props;

  const { listing, provider, customer, booking } = transaction || {};

  // Отмечаем транзакцию как просмотренную когда страница загружается
  // Ids are compared as strings: a refetched transaction brings a new id object.
  const viewedTransactionId = transaction?.id?.uuid;
  const viewerId = currentUser?.id?.uuid;
  useEffect(() => {
    if (viewedTransactionId && viewerId && props.onUpdateNotificationCount) {
      markTransactionAsViewed(viewedTransactionId, viewerId);
      
      // Обновляем счётчик уведомлений после небольшой задержки
      // чтобы дать время серверу обновиться
      setTimeout(() => {
        props.onUpdateNotificationCount();
      }, 500);
    }
  }, [viewedTransactionId, viewerId, props.onUpdateNotificationCount]);
  // Closing a task promises a review form, so the page reopens itself with
  // this flag and shows the form as soon as the fresh transaction is loaded.
  const askedForReviewForm = (props.location?.search || '').includes('review=1');
  useEffect(() => {
    if (askedForReviewForm && transaction?.attributes?.lastTransition === 'transition/complete') {
      setReviewModalOpen(true);
    }
  }, [askedForReviewForm, transaction?.attributes?.lastTransition]);

  const txTransitions = transaction?.attributes?.transitions || [];
  const isProviderRole = transactionRole === PROVIDER;
  const isCustomerRole = transactionRole === CUSTOMER;

  const processName = resolveLatestProcessName(transaction?.attributes?.processName);
  let process = null;
  try {
    process = processName ? getProcess(processName) : null;
  } catch (error) {
    // Process was not recognized!
  }

  const isTxOnPaymentPending = tx => {
    return process ? process.getState(tx) === process.states.PENDING_PAYMENT : null;
  };

  const redirectToCheckoutPageWithInitialValues = (initialValues, currentListing) => {
    // Customize checkout page state with current listing and selected bookingDates
    const { setInitialValues } = findRouteByRouteName('CheckoutPage', routeConfiguration);
    callSetInitialValues(setInitialValues, initialValues);

    // Clear previous Stripe errors from store if there is any
    onInitializeCardPaymentData();

    // Redirect to CheckoutPage
    history.push(
      createResourceLocatorString(
        'CheckoutPage',
        routeConfiguration,
        { id: currentListing.id.uuid, slug: createSlug(currentListing.attributes.title) },
        {}
      )
    );
  };

  // If payment is pending, redirect to CheckoutPage
  if (
    transaction?.id &&
    isTxOnPaymentPending(transaction) &&
    isCustomerRole &&
    transaction.attributes.lineItems
  ) {
    // Note: we don't need to pass orderData since those are already saved to transaction.
    //       However, we could do that by extracting the values from transaction entity.
    //
    // const bookingMaybe = booking?.id ? { bookingDates: { bookingStart: booking?.attributes?.start, bookingEnd: booking?.attributes?.end } } : {};
    // const purchaseLineItem = transaction.attributes.lineItems.find(item => item.code === LINE_ITEM_ITEM);
    // const quantity = purchaseLineItem?.quantity?.toNumber();
    // const quantityMaybe = quantity ? { quantity } : {};

    const initialValues = {
      listing,
      // Transaction with payment pending should be passed to CheckoutPage
      transaction,
      // Original orderData content is not available,
      // but it is already saved since tx is in state: payment-pending.
      orderData: {},
    };

    redirectToCheckoutPageWithInitialValues(initialValues, listing);
  }

  // Customer can create a booking, if the tx is in "inquiry" state.
  const handleSubmitOrderRequest = values => {
    const {
      bookingDates,
      bookingStartTime,
      bookingEndTime,
      priceVariantName, // relevant for bookings
      quantity: quantityRaw,
      seats: seatsRaw,
      deliveryMethod,
      ...otherOrderData
    } = values;

    const bookingMaybe = bookingDates
      ? {
          bookingDates: {
            bookingStart: bookingDates.startDate,
            bookingEnd: bookingDates.endDate,
          },
        }
      : bookingStartTime && bookingEndTime
      ? {
          bookingDates: {
            bookingStart: timestampToDate(bookingStartTime),
            bookingEnd: timestampToDate(bookingEndTime),
          },
        }
      : {};

    // priceVariantName is relevant for bookings
    const priceVariantNameMaybe = priceVariantName ? { priceVariantName } : {};
    const quantity = Number.parseInt(quantityRaw, 10);
    const quantityMaybe = Number.isInteger(quantity) ? { quantity } : {};
    const seats = Number.parseInt(seatsRaw, 10);
    const seatsMaybe = Number.isInteger(seats) ? { seats } : {};
    const deliveryMethodMaybe = deliveryMethod ? { deliveryMethod } : {};

    const initialValues = {
      listing,
      // inquired transaction should be passed to CheckoutPage
      transaction,
      orderData: {
        ...bookingMaybe,
        ...priceVariantNameMaybe,
        ...quantityMaybe,
        ...seatsMaybe,
        ...deliveryMethodMaybe,
        ...otherOrderData,
      },
      confirmPaymentError: null,
    };

    redirectToCheckoutPageWithInitialValues(initialValues, listing);
  };

  // Open review modal
  // This is called from ActivityFeed and from action buttons
  const onOpenReviewModal = () => {
    setReviewModalOpen(true);
  };

  // Submit review and close the review modal
  const onSubmitReview = values => {
    const { reviewRating, reviewContent } = values;
    const rating = Number.parseInt(reviewRating, 10);
    const { states, transitions } = process;
    const transitionOptions =
      transactionRole === CUSTOMER
        ? {
            reviewAsFirst: transitions.REVIEW_1_BY_CUSTOMER,
            reviewAsSecond: transitions.REVIEW_2_BY_CUSTOMER,
            hasOtherPartyReviewedFirst: process
              .getTransitionsToStates([states.REVIEWED_BY_PROVIDER])
              .includes(transaction.attributes.lastTransition),
          }
        : {
            reviewAsFirst: transitions.REVIEW_1_BY_PROVIDER,
            reviewAsSecond: transitions.REVIEW_2_BY_PROVIDER,
            hasOtherPartyReviewedFirst: process
              .getTransitionsToStates([states.REVIEWED_BY_CUSTOMER])
              .includes(transaction.attributes.lastTransition),
          };
    const reviewerRole = transactionRole === CUSTOMER ? 'customer' : 'provider';
    const params = { reviewRating: rating, reviewContent, reviewerRole };

    onSendReview(transaction, transitionOptions, params, config)
      .then(r => {
        setReviewModalOpen(false);
        setReviewSubmitted(true);
      })
      .catch(e => {
        // Do nothing.
      });
  };

  // Open dispute modal
  const onOpenDisputeModal = () => {
    setDisputeModalOpen(true);
  };

  const deletedListingTitle = intl.formatMessage({
    id: 'TransactionPage.deletedListing',
  });
  const listingDeleted = listing?.attributes?.deleted;
  const listingTitle = listingDeleted ? deletedListingTitle : listing?.attributes?.title;

  // Redirect users with someone else's direct link to their own inbox/sales or inbox/orders page.
  const isDataAvailable =
    process &&
    currentUser &&
    transaction?.id &&
    transaction?.id?.uuid === params.id &&
    transaction?.attributes?.lineItems &&
    transaction.customer &&
    transaction.provider &&
    !fetchTransactionError;

  const isOwnSale = isDataAvailable && isProviderRole && currentUser.id.uuid === provider?.id?.uuid;
  const isOwnOrder =
    isDataAvailable && isCustomerRole && currentUser.id.uuid === customer?.id?.uuid;

  const {
    customer: isCustomerUserTypeRole,
    provider: isProviderUserTypeRole,
  } = getCurrentUserTypeRoles(config, currentUser);

  const validListingTypes = config.listing.listingTypes;
  const foundListingTypeConfig = validListingTypes.find(
    conf => conf.listingType === listing?.attributes?.publicData?.listingType
  );

  const showListingImage = requireListingImage(foundListingTypeConfig);

  if (isDataAvailable && isProviderRole && !isOwnSale) {
    // If the user's user type does not have a provider role set, redirect
    // to 'orders' inbox tab. Otherwise, redirect to 'sales' tab.
    const tab = !isProviderUserTypeRole ? 'orders' : 'sales';
    // eslint-disable-next-line no-console
    console.error('Tried to access a sale that was not owned by the current user');
    return <NamedRedirect name="InboxPage" params={{ tab }} />;
  } else if (isDataAvailable && isCustomerRole && !isOwnOrder) {
    // If the user's user type does not have a customer role set, redirect
    // to 'sales' inbox tab. Otherwise, redirect to 'orders' tab.
    const tab = !isCustomerUserTypeRole ? 'sales' : 'orders';
    // eslint-disable-next-line no-console
    console.error('Tried to access an order that was not owned by the current user');
    return <NamedRedirect name="InboxPage" params={{ tab }} />;
  }

  const detailsClassName = classNames(css.tabContent, css.tabContentVisible);

  const fetchErrorMessage = isCustomerRole
    ? 'TransactionPage.fetchOrderFailed'
    : 'TransactionPage.fetchSaleFailed';
  const loadingMessage = isCustomerRole
    ? 'TransactionPage.loadingOrderData'
    : 'TransactionPage.loadingSaleData';

  const loadingOrFailedFetching = fetchTransactionError ? (
    <p className={css.error}>
      <FormattedMessage id={`${fetchErrorMessage}`} />
    </p>
  ) : transaction && !process ? (
    <div className={css.error}>
      <FormattedMessage id="TransactionPage.unknownTransactionProcess" />
    </div>
  ) : (
    <div className={css.loading}>
      <FormattedMessage id={`${loadingMessage}`} />
      <IconSpinner />
    </div>
  );

  const initialMessageFailed = !!(
    initialMessageFailedToTransaction &&
    initialMessageFailedToTransaction.uuid === transaction?.id?.uuid
  );

  const otherUserDisplayName = isOwnOrder ? (
    <UserDisplayName user={provider} intl={intl} />
  ) : (
    <UserDisplayName user={customer} intl={intl} />
  );

  const stateData = isDataAvailable
    ? getStateData(
        {
          transaction,
          transactionRole,
          nextTransitions,
          transitionInProgress,
          transitionError,
          sendReviewInProgress,
          sendReviewError,
          onTransition,
          onOpenReviewModal,
          intl,
        },
        process
      )
    : {};

  const hasLineItems = transaction?.attributes?.lineItems?.length > 0;
  const unitLineItem = hasLineItems
    ? transaction.attributes?.lineItems?.find(
        item => LISTING_UNIT_TYPES.includes(item.code) && !item.reversal
      )
    : null;

  const formatLineItemUnitType = (transaction, listing) => {
    // unitType should always be saved to transaction's protected data
    const unitTypeInProtectedData = transaction?.attributes?.protectedData?.unitType;
    // If unitType is not found (old or mutated data), we check listing's publicData
    // Note: this might have changed over time
    const unitTypeInListingPublicData = listing?.attributes?.publicData?.unitType;
    return `line-item/${unitTypeInProtectedData || unitTypeInListingPublicData}`;
  };

  const lineItemUnitType = unitLineItem
    ? unitLineItem.code
    : isDataAvailable
    ? formatLineItemUnitType(transaction, listing)
    : null;

  const timeZone = listing?.attributes?.availabilityPlan?.timezone;

  const hasViewingRights = currentUser && hasPermissionToViewData(currentUser);

  const txBookingMaybe = booking?.id ? { booking, timeZone } : {};
  const orderBreakdownMaybe = hasLineItems
    ? {
        orderBreakdown: (
          <OrderBreakdown
            className={css.breakdown}
            userRole={transactionRole}
            transaction={transaction}
            {...txBookingMaybe}
            currency={config.currency}
            marketplaceName={config.marketplaceName}
          />
        ),
      }
    : {};

  // The location of the booking can be shown if fuzzy location
  const showBookingLocation =
    isBookingProcess(stateData.processName) &&
    process?.hasPassedState(process?.states?.ACCEPTED, transaction);
    // --- Закрытие задания (кнопка ТОЛЬКО для Provider после accept-offer)
const lastTransition = transaction?.attributes?.lastTransition;

// владелец ли сделки (см. isOwnSale чуть выше в файле)
const isProviderOwnSale = isOwnSale;

// ✅ ИЗМЕНЕНО: Теперь ТОЛЬКО Provider (заказчик) может закрывать задание
// Provider закрывает задание после того, как работа выполнена
const canComplete =
  isProviderRole &&
  lastTransition === 'transition/accept-offer' &&
  !isRemovedSpecialistDeal({ listing, customer });

const [isCloseTaskModalOpen, setCloseTaskModalOpen] = useState(false);
const [completeBusy, setCompleteBusy] = useState(false);
const [completeErr, setCompleteErr] = useState(null);

const openCloseTaskModal = () => {
  setCompleteErr(null);
  setCloseTaskModalOpen(true);
};

const onDismissCloseTaskModal = () => {
  if (completeBusy) {
    return;
  }
  setCloseTaskModalOpen(false);
  setCompleteErr(null);
};

const confirmCompleteTask = async () => {
  setCompleteBusy(true);
  setCompleteErr(null);
  try {
    const result = await transitionPrivileged({
      isSpeculative: false,
      bodyParams: {
        id: transaction.id,
        transition: 'transition/complete',
        params: {},
      },
      queryParams: { expand: true },
    });

    trackJobCompleted({
      transactionId: transaction?.id?.uuid,
      listingId: listing?.id?.uuid,
    });

    setCloseTaskModalOpen(false);
    window.location.assign(`${window.location.pathname}?review=1`);
  } catch (e) {
    setCompleteErr(intl.formatMessage({ id: 'TransactionPage.completeTaskError' }));
  } finally {
    setCompleteBusy(false);
  }
};

// --- Выбор исполнителя прямо из переписки (только автор задания = Provider)
const offerInThisChat = transaction?.attributes?.protectedData?.offer;
const offerDecisionParams = {
  isProviderRole,
  processName: stateData.processName,
  lastTransition,
  listing,
};
const canAcceptOffer = canAcceptOfferInChat(offerDecisionParams);
const canDeclineOffer = canDeclineOfferInChat(offerDecisionParams);

const [isAcceptOfferModalOpen, setAcceptOfferModalOpen] = useState(false);
const [acceptOfferBusy, setAcceptOfferBusy] = useState(false);
const [acceptOfferErr, setAcceptOfferErr] = useState(null);
const [isDeclineOfferModalOpen, setDeclineOfferModalOpen] = useState(false);
const [declineOfferBusy, setDeclineOfferBusy] = useState(false);
const [declineOfferErr, setDeclineOfferErr] = useState(null);

const openAcceptOfferModal = () => {
  setAcceptOfferErr(null);
  setAcceptOfferModalOpen(true);
};

const onDismissAcceptOfferModal = () => {
  if (acceptOfferBusy) {
    return;
  }
  setAcceptOfferModalOpen(false);
  setAcceptOfferErr(null);
};

const confirmAcceptOffer = async () => {
  setAcceptOfferBusy(true);
  setAcceptOfferErr(null);
  try {
    await transitionPrivileged({
      isSpeculative: false,
      orderData: {},
      bodyParams: {
        id: transaction.id,
        transition: 'transition/accept-offer',
        params: {},
      },
      queryParams: {},
    });

    if (listing?.id?.uuid) {
      await updateListingStatus(hiredListingUpdate({ listing, transaction, customer }));
    }

    trackProviderSelected({
      listingId: listing?.id?.uuid,
      transactionId: transaction?.id?.uuid,
      priceAmount: offerInThisChat?.price,
      priceCurrency: offerInThisChat?.currency,
    });

    setAcceptOfferModalOpen(false);
    window.location.reload();
  } catch (e) {
    setAcceptOfferErr(intl.formatMessage({ id: 'TransactionPage.acceptOfferError' }));
  } finally {
    setAcceptOfferBusy(false);
  }
};

const openDeclineOfferModal = () => {
  setDeclineOfferErr(null);
  setDeclineOfferModalOpen(true);
};

const onDismissDeclineOfferModal = () => {
  if (declineOfferBusy) {
    return;
  }
  setDeclineOfferModalOpen(false);
  setDeclineOfferErr(null);
};

const confirmDeclineOffer = async () => {
  setDeclineOfferBusy(true);
  setDeclineOfferErr(null);
  try {
    await transitionPrivileged({
      isSpeculative: false,
      orderData: {},
      bodyParams: {
        id: transaction.id,
        transition: 'transition/decline-offer',
        params: {},
      },
      queryParams: {},
    });

    setDeclineOfferModalOpen(false);
    window.location.reload();
  } catch (e) {
    setDeclineOfferErr(intl.formatMessage({ id: 'TransactionPage.declineOfferError' }));
  } finally {
    setDeclineOfferBusy(false);
  }
};

  // TransactionPanel is presentational component
  // that currently handles showing everything inside layout's main view area.
  const panel = isDataAvailable ? (
    <TransactionPanel
      className={detailsClassName}
      currentUser={currentUser}
      transactionId={transaction?.id}
      listing={listing}
      customer={customer}
      provider={provider}
      hasTransitions={txTransitions.length > 0}
      protectedData={transaction?.attributes?.protectedData}
      messages={messages}
      initialMessageFailed={initialMessageFailed}
      savePaymentMethodFailed={savePaymentMethodFailed}
      fetchMessagesError={fetchMessagesError}
      sendMessageInProgress={sendMessageInProgress}
      sendMessageError={sendMessageError}
      onSendMessage={onSendMessage}
      onOpenDisputeModal={onOpenDisputeModal}
      canComplete={canComplete}
      onComplete={openCloseTaskModal}
      completeBusy={completeBusy}
      completeErr={completeErr}
      canAcceptOffer={canAcceptOffer}
      onAcceptOffer={openAcceptOfferModal}
      acceptOfferBusy={acceptOfferBusy}
      acceptOfferErr={acceptOfferErr}
      canDeclineOffer={canDeclineOffer}
      onDeclineOffer={openDeclineOfferModal}
      declineOfferBusy={declineOfferBusy}
      declineOfferErr={declineOfferErr}
      stateData={stateData}
      transactionRole={transactionRole}
      showBookingLocation={showBookingLocation}
      hasViewingRights={hasViewingRights}
      showListingImage={showListingImage}
      activityFeed={
        <>
          <ActivityFeed
            messages={messages}
            transaction={transaction}
            stateData={stateData}
            intl={intl}
            currentUser={currentUser}
            hasOlderMessages={
              totalMessagePages > oldestMessagePageFetched && !fetchMessagesInProgress
            }
            onOpenReviewModal={onOpenReviewModal}
            onShowOlderMessages={() => onShowMoreMessages(transaction.id, config)}
            fetchMessagesInProgress={fetchMessagesInProgress}
            allowFiles={!config.accessControl?.marketplace?.fileUploadAndDownloadDisabled}
            fileDownloads={fileDownloads}
            onDownloadFile={onDownloadFile}
            marketplaceName={config.marketplaceName}
          />
        </>
      }
      isInquiryProcess={processName === INQUIRY_PROCESS_NAME}
      config={config}
      {...orderBreakdownMaybe}
      orderPanel={
        <OrderPanel
          className={css.orderPanel}
          titleClassName={css.orderTitle}
          listing={listing}
          isOwnListing={isOwnSale}
          currentUser={currentUser}
          lineItemUnitType={lineItemUnitType}
          title={listingTitle}
          titleDesktop={
            <H4 as="h2" className={css.orderPanelTitle}>
              {listingDeleted ? (
                listingTitle
              ) : (
                <NamedLink
                  name="ListingPageCanonical"
                  params={{ id: listing.id?.uuid, slug: createSlug(listingTitle) }}
                >
                  {listingTitle}
                </NamedLink>
              )}
            </H4>
          }
          author={provider}
          onSubmit={handleSubmitOrderRequest}
          onManageDisableScrolling={onManageDisableScrolling}
          {...restOfProps}
          validListingTypes={config.listing.listingTypes}
          marketplaceCurrency={config.currency}
          dayCountAvailableForBooking={config.stripe.dayCountAvailableForBooking}
          marketplaceName={config.marketplaceName}
        />
      }
    />
  ) : (
    loadingOrFailedFetching
  );

  return (
    <Page
      title={intl.formatMessage({ id: 'TransactionPage.schemaTitle' }, { title: listingTitle })}
      scrollingDisabled={scrollingDisabled}
    >
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>{panel}</div>
        <Modal
          id="CompleteTaskModal"
          isOpen={isCloseTaskModalOpen}
          onClose={onDismissCloseTaskModal}
          onManageDisableScrolling={onManageDisableScrolling}
          containerClassName={css.closeTaskModal}
          contentClassName={css.closeTaskModalContent}
          usePortal
        >
          <h2 className={css.closeTaskModalTitle}>
            <FormattedMessage id="TransactionPage.confirmCloseTaskTitle" />
          </h2>
          <p className={css.closeTaskModalText}>
            <FormattedMessage id="TransactionPage.confirmCloseTask" />
          </p>
          {completeErr ? (
            <p className={css.closeTaskModalError}>{completeErr}</p>
          ) : null}
          <div className={css.closeTaskModalActions}>
            <SecondaryButton type="button" disabled={completeBusy} onClick={onDismissCloseTaskModal}>
              <FormattedMessage id="TransactionPage.closeTaskCancelButton" />
            </SecondaryButton>
            <PrimaryButton
              type="button"
              inProgress={completeBusy}
              disabled={completeBusy}
              onClick={confirmCompleteTask}
            >
              <FormattedMessage id="TransactionPage.closeTaskConfirmButton" />
            </PrimaryButton>
          </div>
        </Modal>
        <Modal
          id="AcceptOfferModal"
          isOpen={isAcceptOfferModalOpen}
          onClose={onDismissAcceptOfferModal}
          onManageDisableScrolling={onManageDisableScrolling}
          containerClassName={css.closeTaskModal}
          contentClassName={css.closeTaskModalContent}
          usePortal
        >
          <h2 className={css.closeTaskModalTitle}>
            <FormattedMessage id="TransactionPage.confirmAcceptOfferTitle" />
          </h2>
          <p className={css.closeTaskModalText}>
            <FormattedMessage
              id="TransactionPage.confirmAcceptOffer"
              values={{ name: otherUserDisplayName }}
            />
          </p>
          {acceptOfferErr ? <p className={css.closeTaskModalError}>{acceptOfferErr}</p> : null}
          <div className={css.closeTaskModalActions}>
            <SecondaryButton
              type="button"
              disabled={acceptOfferBusy}
              onClick={onDismissAcceptOfferModal}
            >
              <FormattedMessage id="TransactionPage.acceptOfferCancelButton" />
            </SecondaryButton>
            <PrimaryButton
              type="button"
              inProgress={acceptOfferBusy}
              disabled={acceptOfferBusy}
              onClick={confirmAcceptOffer}
            >
              <FormattedMessage id="TransactionPage.acceptOfferConfirmButton" />
            </PrimaryButton>
          </div>
        </Modal>
        <Modal
          id="DeclineOfferModal"
          isOpen={isDeclineOfferModalOpen}
          onClose={onDismissDeclineOfferModal}
          onManageDisableScrolling={onManageDisableScrolling}
          containerClassName={css.closeTaskModal}
          contentClassName={css.closeTaskModalContent}
          usePortal
        >
          <h2 className={css.closeTaskModalTitle}>
            <FormattedMessage id="TransactionPage.confirmDeclineOfferTitle" />
          </h2>
          <p className={css.closeTaskModalText}>
            <FormattedMessage
              id="TransactionPage.confirmDeclineOffer"
              values={{ name: otherUserDisplayName }}
            />
          </p>
          {declineOfferErr ? <p className={css.closeTaskModalError}>{declineOfferErr}</p> : null}
          <div className={css.closeTaskModalActions}>
            <SecondaryButton
              type="button"
              disabled={declineOfferBusy}
              onClick={onDismissDeclineOfferModal}
            >
              <FormattedMessage id="TransactionPage.declineOfferCancelButton" />
            </SecondaryButton>
            <PrimaryButton
              type="button"
              inProgress={declineOfferBusy}
              disabled={declineOfferBusy}
              onClick={confirmDeclineOffer}
            >
              <FormattedMessage id="TransactionPage.declineOfferConfirmButton" />
            </PrimaryButton>
          </div>
        </Modal>
        <ReviewModal
          id="ReviewOrderModal"
          isOpen={isReviewModalOpen}
          onCloseModal={() => setReviewModalOpen(false)}
          onManageDisableScrolling={onManageDisableScrolling}
          onSubmitReview={onSubmitReview}
          revieweeName={otherUserDisplayName}
          reviewSent={reviewSubmitted}
          sendReviewInProgress={sendReviewInProgress}
          sendReviewError={sendReviewError}
          marketplaceName={config.marketplaceName}
        />
        {process?.transitions?.DISPUTE ? (
          <DisputeModal
            id="DisputeOrderModal"
            isOpen={isDisputeModalOpen}
            onCloseModal={() => setDisputeModalOpen(false)}
            onManageDisableScrolling={onManageDisableScrolling}
            onDisputeOrder={onDisputeOrder(
              transaction?.id,
              process.transitions.DISPUTE,
              onTransition,
              setDisputeSubmitted
            )}
            disputeSubmitted={disputeSubmitted}
            disputeInProgress={transitionInProgress === process.transitions.DISPUTE}
            disputeError={transitionError}
          />
        ) : null}
      </LayoutSingleColumn>
    </Page>
  );
};

const mapStateToProps = state => {
  const {
    fetchTransactionError,
    transitionInProgress,
    transitionError,
    transactionRef,
    fetchMessagesInProgress,
    fetchMessagesError,
    totalMessagePages,
    oldestMessagePageFetched,
    messages,
    fileDownloads,
    initialMessageFailedToTransaction,
    savePaymentMethodFailed,
    sendMessageInProgress,
    sendMessageError,
    sendReviewInProgress,
    sendReviewError,
    monthlyTimeSlots,
    timeSlotsForDate,
    processTransitions,
    lineItems,
    fetchLineItemsInProgress,
    fetchLineItemsError,
  } = state.TransactionPage;
  const { currentUser } = state.user;

  const transactions = getMarketplaceEntities(state, transactionRef ? [transactionRef] : []);
  const transaction = transactions.length > 0 ? transactions[0] : null;

  return {
    currentUser,
    fetchTransactionError,
    transitionInProgress,
    transitionError,
    scrollingDisabled: isScrollingDisabled(state),
    transaction,
    fetchMessagesInProgress,
    fetchMessagesError,
    totalMessagePages,
    oldestMessagePageFetched,
    messages,
    fileDownloads,
    initialMessageFailedToTransaction,
    savePaymentMethodFailed,
    sendMessageInProgress,
    sendMessageError,
    sendReviewInProgress,
    sendReviewError,
    nextTransitions: processTransitions,
    monthlyTimeSlots, // for OrderPanel
    timeSlotsForDate, // for OrderPanel
    lineItems, // for OrderPanel
    fetchLineItemsInProgress, // for OrderPanel
    fetchLineItemsError, // for OrderPanel
    updateInProgress: state.ProfileSettingsPage?.updateInProgress || false,
  };
};

const mapDispatchToProps = dispatch => {
  return {
    onTransition: (txId, transitionName, params) =>
      dispatch(makeTransition(txId, transitionName, params)),
    onShowMoreMessages: (txId, config) => dispatch(fetchMoreMessages(txId, config)),
    onDownloadFile: fileAttachmentId => dispatch(downloadFile(fileAttachmentId)),
    onSendMessage: (txId, message, config) => dispatch(sendMessage(txId, message, config)),
    onManageDisableScrolling: (componentId, disableScrolling) =>
      dispatch(manageDisableScrolling(componentId, disableScrolling)),
    onSendReview: (tx, transitionOptions, params, config) =>
      dispatch(sendReview(tx, transitionOptions, params, config)),
    callSetInitialValues: (setInitialValues, values) => dispatch(setInitialValues(values)),
    onInitializeCardPaymentData: () => dispatch(initializeCardPaymentData()),
    onFetchTransactionLineItems: (orderData, listingId, isOwnListing) =>
      dispatch(fetchTransactionLineItems(orderData, listingId, isOwnListing)), // for OrderPanel
    onFetchTimeSlots: (listingId, start, end, timeZone, options) =>
      dispatch(fetchTimeSlots(listingId, start, end, timeZone, options)), // for OrderPanel
    onUpdateNotificationCount: () => dispatch(fetchCurrentUserNotifications()),
  };
};

const TransactionPage = compose(
  withRouter,
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(TransactionPageComponent);

export default TransactionPage;
