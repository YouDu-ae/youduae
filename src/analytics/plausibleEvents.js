const sanitizeProps = props => {
  if (!props) return undefined;
  return Object.fromEntries(
    Object.entries(props).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        !(typeof value === 'number' && Number.isNaN(value)) &&
        value !== ''
    )
  );
};

export const trackPlausible = (eventName, props) => {
  if (typeof window === 'undefined') {
    return;
  }

  const plausible = window.plausible || window.Plausible;
  if (typeof plausible !== 'function') {
    return;
  }

  const sanitized = sanitizeProps(props);
  if (sanitized) {
    plausible(eventName, { props: sanitized });
  } else {
    plausible(eventName);
  }
};

const listingProps = listingResource => {
  if (!listingResource) {
    return {};
  }

  const attributes = listingResource.attributes || {};
  const publicData = attributes.publicData || {};
  const geolocation = attributes.geolocation || {};
  const price = attributes.price || {};

  // Без названий, адресов и ID пользователей: Plausible запрещает персональные
  // данные в свойствах, а по названию или адресу можно узнать заказчика.
  return sanitizeProps({
    listingId: listingResource.id?.uuid || listingResource.id,
    category: publicData.category,
    subcategory: publicData.subcategory,
    status: attributes.state,
    city: publicData.city || publicData.location?.city,
    priceAmount: typeof price.amount === 'number' ? price.amount : undefined,
    priceCurrency: price.currency,
  });
};

export const trackListingView = (listing, extra = {}) => {
  const props = {
    ...listingProps(listing),
    viewerRole: extra.viewerRole,
  };
  trackPlausible('listing_view', props);
};

export const trackListingCreated = (listing, { stage = 'draft' } = {}) => {
  const props = {
    ...listingProps(listing),
    stage,
  };
  trackPlausible('listing_created', props);
};

export const trackOfferSubmitted = params => {
  const props = sanitizeProps({
    listingId: params?.listingId,
    priceAmount: params?.priceAmount,
    priceCurrency: params?.priceCurrency,
    commentLength: params?.commentLength,
    hasComment: params?.hasComment,
    processAlias: params?.processAlias,
    listingStatus: params?.listingStatus,
    category: params?.category,
    city: params?.city,
  });
  trackPlausible('offer_submitted', props);
};

export const trackProviderSelected = params => {
  const props = sanitizeProps({
    listingId: params?.listingId,
    transactionId: params?.transactionId,
    offerPriceAmount: params?.priceAmount,
    offerPriceCurrency: params?.priceCurrency,
  });
  trackPlausible('provider_selected', props);
};

export const trackMessageSent = params => {
  const props = sanitizeProps({
    transactionId: params?.transactionId,
    listingId: params?.listingId,
    messageLength: params?.messageLength,
    hasAttachment: params?.hasAttachment,
  });
  trackPlausible('message_sent', props);
};

export const trackJobCompleted = params => {
  const props = sanitizeProps({
    transactionId: params?.transactionId,
    listingId: params?.listingId,
  });
  trackPlausible('job_completed', props);
};

export const trackReviewSubmitted = params => {
  const props = sanitizeProps({
    transactionId: params?.transactionId,
    listingId: params?.listingId,
    rating: params?.rating,
    role: params?.role,
  });
  trackPlausible('review_submitted', props);
};

export const trackKycStarted = params => {
  const props = sanitizeProps({
    documentType: params?.documentType,
  });
  trackPlausible('kyc_started', props);
};

export const trackSubscriptionStarted = params => {
  trackPlausible('subscription_started', sanitizeProps(params));
};

export const trackPaymentSucceeded = params => {
  trackPlausible('payment_succeeded', sanitizeProps(params));
};

// Воронка пилота голосового ввода: без неё нельзя сравнить голос с обычным мастером.
export const trackVoiceSessionStarted = () => {
  trackPlausible('voice_session_started');
};

export const trackVoiceDraftReady = params => {
  trackPlausible('voice_draft_ready', sanitizeProps({ category: params?.category }));
};

export const trackVoiceTaskPublished = params => {
  trackPlausible('voice_task_published', sanitizeProps({ state: params?.state }));
};

// Подсказка цены: сколько раз цену назвали ниже обычной и сколько раз после этого
// её подняли. place — 'wizard' (создание задания) или 'task' (страница своего задания).
const priceHintProps = params =>
  sanitizeProps({ place: params?.place, category: params?.category, basis: params?.basis });

export const trackPriceHintWarning = params => {
  trackPlausible('price_hint_warning', priceHintProps(params));
};

export const trackPriceHintApplied = params => {
  trackPlausible('price_hint_applied', priceHintProps(params));
};

