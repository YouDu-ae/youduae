/**
 * This file contains server side endpoints that can be used to perform backend
 * tasks that can not be handled in the browser.
 *
 * The endpoints should not clash with the application routes. Therefore, the
 * endpoints are prefixed in the main server where this file is used.
 */

const express = require('express');
const bodyParser = require('body-parser');
const { deserialize } = require('./api-util/sdk');
const {
  apiLimiter,
  expensiveLimiter,
  writeLimiter,
  placesLimiter,
  voiceSessionLimiter,
  voiceToolLimiter,
} = require('./api-util/rateLimit');

const initiateLoginAs = require('./api/initiate-login-as');
const loginAs = require('./api/login-as');
const transactionLineItems = require('./api/transaction-line-items');
const initiatePrivileged = require('./api/initiate-privileged');
const transitionPrivileged = require('./api/transition-privileged');
const queryOffers = require('./api/query-offers');
const checkMyOffer = require('./api/check-my-offer');
const taskChatSummary = require('./api/task-chat-summary');
const listingOfferCount = require('./api/listing-offer-count');
const updateListingStatus = require('./api/update-listing-status');
const userReviewsStats = require('./api/user-reviews-stats');
const createGuestListing = require('./api/create-guest-listing');
const notifyNewListing = require('./api/notify-new-listing');
const searchExecutors = require('./api/search-executors');
const categoryPrices = require('./api/category-prices');
const taskLinkDraft = require('./api/task-link-draft');
const specialistProfile = require('./api/specialist-profile');
const categorySpecialists = require('./api/category-specialists');
const areaStats = require('./api/area-stats');
const createMyExecutorProfile = require('./api/create-my-executor-profile');
const addPortfolioItem = require('./api/add-portfolio-item');
const userCompletedTransactions = require('./api/user-completed-transactions');
const platformStats = require('./api/platform-stats');
const landingReviews = require('./api/landing-reviews');
const taskOfTheMonth = require('./api/task-of-the-month');
const listingResponses = require('./api/listing-responses');
const acceptOffer = require('./api/accept-offer');
const declineOffer = require('./api/decline-offer');
const completeTransaction = require('./api/complete-transaction');
const registerDeviceToken = require('./api/register-device-token');
const notifyNewMessage = require('./api/notify-new-message');
const notifyNewReview = require('./api/notify-new-review');
const notifyPortfolioModeration = require('./api/notify-portfolio-moderation');
const performerProfile = require('./api/performer-profile');
const notifyVerification = require('./api/notify-verification');
const placesProxy = require('./api/places-proxy');
const voiceAccess = require('./api/voice-access');
const voiceConsent = require('./api/voice-consent');
const voiceSession = require('./api/voice-session');
const voiceTool = require('./api/voice-tool');
const deleteAccount = require('./api/delete-account');
const telegramBot = require('./api/telegram-bot');
const syncTelegramCategories = require('./api/sync-telegram-categories');
const telegramBlogWebhook = require('./api/telegram-blog-webhook');
const { requireTelegramSecret } = require('./api-util/telegramWebhookAuth');
const userSafety = require('./api/user-safety');
const blogArticles = require('./api/blog-articles');
const viewedTransactions = require('./api/viewed-transactions');
const conversations = require('./api/conversations');
const listingId = require('./api/listing-id');
const supportTickets = require('./api/support-tickets');
const blogAdmin = require('./api/blog-admin');
const database = require('./db');

const createUserWithIdp = require('./api/auth/createUserWithIdp');
const createUser = require('./api/auth/createUser');
const login = require('./api/auth/login');
const mobileIdp = require('./api/auth/mobile-idp');
const { sendEmailOtp, verifyEmailOtp, assertEmailVerified } = require('./api/email-otp');

const { authenticateFacebook, authenticateFacebookCallback } = require('./api/auth/facebook');
const { authenticateGoogle, authenticateGoogleCallback } = require('./api/auth/google');
const { authenticateApple, authenticateAppleCallback } = require('./api/auth/apple');

const { requireUser, attachUser } = require('./api-util/auth');
const { rejectCrossSiteRequests } = require('./api-util/crossSiteRequests');
const { forwardAsyncErrors, respondToUnexpectedErrors } = require('./api-util/asyncRoutes');

// Операторские маршруты закрыты той же сессией, что и админка блога: это
// единственная в проекте аутентификация сотрудника (пароль + подтверждение
// в Telegram), заводить вторую параллельную было бы хуже.
const requireOperator = blogAdmin.checkSession;

const router = forwardAsyncErrors(express.Router());

// ================ API router middleware: ================ //

// Applied before the body parsers so a flood is rejected without paying the
// cost of reading and parsing large payloads.
router.use(apiLimiter);
router.use(rejectCrossSiteRequests);

// Guest listing creation reads its large body itself, after its write limit.
const GUEST_LISTING_PATH = '/create-guest-listing';
const parseJson = bodyParser.json({ limit: '1mb', type: 'application/json' });
router.use((req, res, next) =>
  req.path === GUEST_LISTING_PATH ? next() : parseJson(req, res, next)
);

// Parse Transit body first to a string
router.use(
  bodyParser.text({
    type: 'application/transit+json',
    limit: '1mb',
  })
);

// Deserialize Transit body string to JS data
router.use((req, res, next) => {
  if (req.get('Content-Type') === 'application/transit+json' && typeof req.body === 'string') {
    try {
      req.body = deserialize(req.body);
    } catch (e) {
      console.error('Failed to parse request body as Transit:');
      console.error(e);
      res.status(400).send('Invalid Transit in request body.');
      return;
    }
  }
  next();
});

// ================ API router endpoints: ================ //

router.get('/initiate-login-as', initiateLoginAs);
router.get('/login-as', loginAs);
router.post('/transaction-line-items', transactionLineItems);
router.post('/initiate-privileged', initiatePrivileged);
router.post('/transition-privileged', transitionPrivileged);
router.get('/query-offers', queryOffers);
router.get('/check-my-offer', checkMyOffer);
router.get('/task-chat-summary', requireUser, taskChatSummary);
router.get('/listing-offer-count', expensiveLimiter, requireUser, listingOfferCount);
router.post('/update-listing-status', updateListingStatus);
router.get('/user-reviews-stats', userReviewsStats);
// Guest listing creation sends up to 8 client-compressed photos as base64 in
// one JSON request. Compressed photos are a few hundred KB each, so 12MB leaves
// generous headroom while the write limit keeps uploads from exhausting the dyno.
router.post(
  GUEST_LISTING_PATH,
  writeLimiter,
  bodyParser.json({ limit: '12mb', type: 'application/json' }),
  createGuestListing
);
router.post('/notify-new-listing', writeLimiter, notifyNewListing);
router.get('/search-executors', expensiveLimiter, searchExecutors);
router.get('/category-prices', categoryPrices);
router.get('/task-drafts/:token', expensiveLimiter, taskLinkDraft);
router.get('/specialist-profile', expensiveLimiter, specialistProfile);
router.get('/category-specialists', categorySpecialists);
// Same reasoning as /landing-reviews: heavily cached, called by everyone filling
// in a task, so the router-wide apiLimiter is the right ceiling here.
router.get('/area-stats', areaStats);
router.post('/create-my-executor-profile', createMyExecutorProfile);
router.post('/add-portfolio-item', addPortfolioItem);
router.get('/user-completed-transactions', expensiveLimiter, userCompletedTransactions);
router.get('/platform-stats', expensiveLimiter, platformStats);
// Every landing page visitor calls this, and the response is cached for 15
// minutes, so it relies on the router-wide apiLimiter rather than the stricter
// expensiveLimiter: UAE carrier NAT puts many visitors on one address.
router.get('/landing-reviews', landingReviews);
// Same reasoning as /landing-reviews: cached for an hour, and /cooperation
// requests it while rendering on the server for every visitor.
router.get('/task-of-the-month', taskOfTheMonth);
router.get('/listing-responses', expensiveLimiter, attachUser, listingResponses);
router.post('/accept-offer', acceptOffer);
router.post('/decline-offer', declineOffer);
router.post('/complete-transaction', completeTransaction);
router.post('/register-device-token', attachUser, registerDeviceToken);
router.post('/notify-new-message', notifyNewMessage);
router.post('/notify-new-review', notifyNewReview);
router.post('/notify-portfolio-moderation', writeLimiter, requireUser, notifyPortfolioModeration);
router.post('/performer-profile', writeLimiter, performerProfile);
router.post('/notify-verification', requireUser, notifyVerification);

// Google Places (для мобильного приложения — ключ на сервере, без referrer с телефона)
router.get('/places/autocomplete', placesLimiter, placesProxy.autocomplete);
router.get('/places/details', placesLimiter, placesProxy.details);
router.get('/voice/access', requireUser, voiceAccess);
router.post('/voice/consent', writeLimiter, requireUser, voiceConsent);
router.post('/voice/session', voiceSessionLimiter, requireUser, voiceSession);
router.post('/voice/tool', voiceToolLimiter, requireUser, voiceTool);
// Authenticates itself: the site sends a session cookie, the iOS app a Bearer token.
router.post('/account/delete', writeLimiter, deleteAccount);

// Telegram Bot
router.post('/telegram/webhook', requireTelegramSecret, telegramBot.handleWebhook);
router.post('/telegram/generate-code', writeLimiter, telegramBot.generateCode);
router.get('/telegram/status', telegramBot.checkTelegramStatus);
router.post('/telegram/unlink', telegramBot.unlinkTelegram);
router.post('/telegram/sync-categories', writeLimiter, syncTelegramCategories);

// Telegram Blog integration
router.post('/telegram/blog-webhook', requireTelegramSecret, telegramBlogWebhook.handleBlogWebhook);
router.get('/blog/pending', requireOperator, telegramBlogWebhook.getPendingPosts);
router.post('/blog/approve', requireOperator, telegramBlogWebhook.approvePost);
router.post('/blog/reject', requireOperator, telegramBlogWebhook.rejectPost);

// Blog articles API
router.get('/blog/articles', blogArticles.getArticles);
router.get('/blog/articles/:slug', blogArticles.getArticleBySlug);

// Blog Admin API (with 2FA)
router.post('/blog/admin/auth', blogAdmin.authenticate);
router.post('/blog/admin/verify-2fa', blogAdmin.verify2FA);
router.get('/blog/admin/covers', blogAdmin.checkSession, blogAdmin.getCovers);
router.get('/blog/admin/articles', blogAdmin.checkSession, blogAdmin.getArticles(database));
router.post('/blog/admin/articles', blogAdmin.checkSession, blogAdmin.createArticle(database));
router.put('/blog/admin/articles/:id', blogAdmin.checkSession, blogAdmin.updateArticle(database));
router.delete(
  '/blog/admin/articles/:id',
  blogAdmin.checkSession,
  blogAdmin.deleteArticle(database)
);
router.post(
  '/blog/admin/articles/:id/publish',
  blogAdmin.checkSession,
  blogAdmin.publishArticle(database)
);

// Viewed transactions (for syncing read/unread state across devices)
// Reporting and blocking users (App Store rule 1.2).
router.post('/moderation/report', writeLimiter, requireUser, userSafety.reportUser);
router.get('/moderation/blocks', requireUser, userSafety.getBlocks);
router.post('/moderation/blocks', writeLimiter, requireUser, userSafety.setBlock);

router.get('/viewed-transactions', requireUser, viewedTransactions.getViewedTransactions);
router.post('/viewed-transactions', requireUser, viewedTransactions.markTransactionViewed);
router.post(
  '/viewed-transactions/batch',
  requireUser,
  viewedTransactions.markTransactionsBatchViewed
);

// The app's chat list: hidden and deleted conversations, and the unread count.
router.get('/conversations/hidden', requireUser, conversations.getHidden);
router.post('/conversations/hide', requireUser, conversations.hide);
router.post('/conversations/unhide', requireUser, conversations.unhide);
router.get('/conversations/deleted', requireUser, conversations.getDeleted);
router.post('/conversations/delete', requireUser, conversations.deleteHistory);
router.get('/conversations/unread', requireUser, conversations.getUnread);

// Email OTP verification endpoints
router.post('/otp/email/send', writeLimiter, sendEmailOtp);
router.post('/otp/email/verify', verifyEmailOtp);
router.post('/otp/email/assert', assertEmailVerified);

// Create user with identity provider (e.g. Facebook or Google)
// This endpoint is called to create a new user after user has confirmed
// they want to continue with the data fetched from IdP (e.g. name and email)
router.post('/auth/create-user-with-idp', createUserWithIdp);
router.post('/auth/create-user', createUser);
router.post('/auth/login', login);

// Mobile Google / Apple Sign-In: native ID token → Sharetribe tokens (JSON)
router.post('/auth/mobile-idp', mobileIdp);
router.post('/auth/performer-idp', mobileIdp.performer);

// Facebook authentication endpoints

// This endpoint is called when user wants to initiate authenticaiton with Facebook
router.get('/auth/facebook', authenticateFacebook);

// This is the route for callback URL the user is redirected after authenticating
// with Facebook. In this route a Passport.js custom callback is used for calling
// loginWithIdp endpoint in Sharetribe Auth API to authenticate user to the marketplace
router.get('/auth/facebook/callback', authenticateFacebookCallback);

// Google authentication endpoints

// This endpoint is called when user wants to initiate authenticaiton with Google
router.get('/auth/google', authenticateGoogle);

// This is the route for callback URL the user is redirected after authenticating
// with Google. In this route a Passport.js custom callback is used for calling
// loginWithIdp endpoint in Sharetribe Auth API to authenticate user to the marketplace
router.get('/auth/google/callback', authenticateGoogleCallback);

// Apple authentication endpoints

// This endpoint is called when user wants to initiate authentication with Apple
router.get('/auth/apple', authenticateApple);

// This is the route for callback URL the user is redirected after authenticating
// with Apple. Note: Apple sends a POST request to the callback URL, as a form.
router.post(
  '/auth/apple/callback',
  bodyParser.urlencoded({ extended: false }),
  authenticateAppleCallback
);

// Listing public ID endpoints (YD-00001 format)
router.post('/listing/generate-id', listingId.generateId);
router.post('/listing/save-mapping', listingId.saveMapping);
router.get('/listing/by-public-id/:publicId', listingId.getByPublicId);
router.get('/listing/public-id/:sharetribeUuid', listingId.getPublicId);
router.get('/listing/stats', listingId.getStats);

// Support tickets endpoints
router.post('/support/create', writeLimiter, attachUser, supportTickets.createTicket);
router.get('/support/ticket/:ticketId', requireUser, supportTickets.getTicket);
router.get('/support/my-tickets', requireUser, supportTickets.getMyTickets);
router.post('/support/reply', writeLimiter, requireUser, supportTickets.addUserReply);
router.post('/support/admin/reply', requireOperator, supportTickets.addAdminReply);
router.post('/support/admin/close', requireOperator, supportTickets.closeTicket);
router.get('/support/admin/open', requireOperator, supportTickets.getOpenTickets);
router.get('/support/stats', requireOperator, supportTickets.getStats);

// body-parser rejects oversized payloads before any route runs. Without this the
// client gets an HTML error page it cannot parse.
router.use((err, req, res, next) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    console.warn(`🚫 Payload too large: ${req.method} ${req.originalUrl}`);
    return res.status(413).json({
      error: 'Слишком большой запрос. Уменьшите количество или размер фотографий.',
    });
  }
  return next(err);
});
router.use(respondToUnexpectedErrors);

module.exports = router;
