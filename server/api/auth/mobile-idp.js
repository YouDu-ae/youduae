const http = require('http');
const https = require('https');
const sharetribeSdk = require('sharetribe-flex-sdk');
const sharetribeIntegrationSdk = require('sharetribe-flex-integration-sdk');
const { typeHandlers } = require('../../api-util/sdk');
const { APPLE_PRO_CLIENT_ID } = require('../../api-util/appleRevoke');

const CLIENT_ID = process.env.REACT_APP_SHARETRIBE_SDK_CLIENT_ID;
const CLIENT_SECRET = process.env.SHARETRIBE_SDK_CLIENT_SECRET;
const TRANSIT_VERBOSE = process.env.REACT_APP_SHARETRIBE_SDK_TRANSIT_VERBOSE === 'true';
const BASE_URL = process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL;
const INTEGRATION_CLIENT_ID = process.env.INTEGRATION_API_CLIENT_ID;
const INTEGRATION_CLIENT_SECRET = process.env.INTEGRATION_API_CLIENT_SECRET;

const GOOGLE_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID;
const APPLE_CLIENT_ID = process.env.APPLE_CLIENT_ID || 'com.youdu.mobile';

const ALLOWED_IDP_IDS = new Set(['google', 'apple']);

const httpAgent = new http.Agent({ keepAlive: true });
const httpsAgent = new https.Agent({ keepAlive: true });
const baseUrlMaybe = BASE_URL ? { baseUrl: BASE_URL } : {};

const resolveIdpClientId = (idpId, fromBody, isPro) => {
  if (isPro) return idpId === 'apple' ? APPLE_PRO_CLIENT_ID : GOOGLE_CLIENT_ID;
  if (fromBody) return fromBody;
  if (idpId === 'google') return GOOGLE_CLIENT_ID;
  if (idpId === 'apple') return APPLE_CLIENT_ID;
  return null;
};

const isMissingUserError = err => {
  const status = err?.status || err?.response?.status;
  return status === 401 || status === 404;
};

const isEmailTakenError = err => {
  const status = err?.status || err?.response?.status;
  const errors = err?.data?.errors || err?.response?.data?.errors || [];
  if (errors.some(e => e?.code === 'email-taken')) return true;
  // 409 without a specific code — only treat as email-taken if title says so
  if (status === 409) {
    return errors.some(e =>
      String(e?.code || e?.title || '')
        .toLowerCase()
        .includes('email')
    );
  }
  return false;
};

const isIdpProfileExistsError = err => {
  const errors = err?.data?.errors || err?.response?.data?.errors || [];
  return errors.some(e => e?.code === 'idp-profile-already-exists');
};

const sharetribeErrorSummary = err => {
  const errors = err?.data?.errors || err?.response?.data?.errors || [];
  if (!errors.length) {
    return {
      status: err?.status || err?.response?.status,
      message: err?.statusText || err?.message || 'Unknown error',
    };
  }
  return {
    status: err?.status || err?.response?.status || errors[0]?.status,
    code: errors[0]?.code,
    message: errors[0]?.title || errors[0]?.details || err?.message,
    errors,
  };
};

const roleMismatchMessage = (actualUserType) => {
  if (actualUserType === 'provider') {
    return 'Это приложение для исполнителей. Войдите в приложение YouDu для заказчиков.';
  }
  if (actualUserType === 'customer') {
    return (
      'Это приложение для заказчиков. Аккаунт исполнителя войдёт в отдельном приложении YouDu для специалистов. Пока пользуйтесь сайтом youdu.ae.'
    );
  }
  return (
    'Тип аккаунта не подходит для этого приложения. Войдите через другой аккаунт или сайт youdu.ae.'
  );
};

const emailTakenMessage = () =>
  'Аккаунт с этим email уже существует. Войдите через email и пароль ' +
  '(или убедитесь, что email в профиле подтверждён — тогда вход через Apple/Google подхватит аккаунт).';

const missingKeyMessage = () =>
  'Apple не передал имя или email (часто бывает при повторном входе). ' +
  'В iPhone: Настройки → Apple ID → Вход с Apple → YouDu → «Прекратить использование», ' +
  'затем войдите снова и разрешите доступ к имени и email.';

/** Decode claims from JWT without verifying signature (lookup / fallbacks only). */
const claimsFromIdToken = idpToken => {
  try {
    const parts = String(idpToken).split('.');
    if (parts.length < 2) return {};
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) || {};
  } catch {
    return {};
  }
};

const emailFromIdToken = idpToken => claimsFromIdToken(idpToken).email || null;

/** Apple ID tokens never include name — only the first native credential response does. */
const fallbackNameFromEmail = email => {
  if (!email) return null;
  const local = String(email)
    .split('@')[0]
    .replace(/[.+].*$/, '')
    .replace(/[^a-zA-Zа-яА-ЯёЁ0-9_-]/g, '');
  if (!local) return null;
  return local.charAt(0).toUpperCase() + local.slice(1);
};

const isConflictMissingKeyError = err => {
  const errors = err?.data?.errors || err?.response?.data?.errors || [];
  return errors.some(
    e =>
      e?.code === 'conflict-missing-key' ||
      String(e?.title || '')
        .toLowerCase()
        .includes('required key is missing')
  );
};

const getIntegrationSdk = () => {
  if (!INTEGRATION_CLIENT_ID || !INTEGRATION_CLIENT_SECRET) return null;
  return sharetribeIntegrationSdk.createInstance({
    clientId: INTEGRATION_CLIENT_ID,
    clientSecret: INTEGRATION_CLIENT_SECRET,
  });
};

const lookupUserTypeByEmail = async email => {
  if (!email) return null;
  const integrationSdk = getIntegrationSdk();
  if (!integrationSdk) {
    console.warn('⚠️ mobile-idp: Integration API not configured, skip email lookup');
    return null;
  }
  try {
    const res = await integrationSdk.users.show({ email });
    const user = res?.data?.data;
    return user?.attributes?.profile?.publicData?.userType || null;
  } catch (err) {
    const status = err?.status || err?.response?.status;
    if (status === 404) return null;
    console.warn('⚠️ mobile-idp: users.show by email failed:', status, err?.message);
    return null;
  }
};

// The route fixes the role. In Sharetribe the performer is the customer of the task.
const forRole = expectedUserType => async (req, res) => {
  const isPro = expectedUserType === 'customer';
  const {
    idpId,
    idpToken,
    idpClientId: idpClientIdFromBody,
    firstName,
    lastName,
    email: emailFromBody,
    displayName,
    userType = expectedUserType,
    publicData = {},
    protectedData = {},
    privateData = {},
  } = req.body || {};

  if (typeof idpId !== 'string' || typeof idpToken !== 'string' || !idpId || !idpToken) {
    return res.status(400).json({ error: 'idpId and idpToken are required' }).end();
  }
  if ([idpClientIdFromBody, emailFromBody].some(value => value != null && typeof value !== 'string')) {
    return res.status(400).json({ error: 'idpClientId and email must be strings' }).end();
  }

  if (!ALLOWED_IDP_IDS.has(idpId)) {
    return res.status(400).json({ error: 'Unsupported idpId.' }).end();
  }
  if (!isPro && idpId === 'apple' && idpClientIdFromBody === APPLE_PRO_CLIENT_ID) {
    return res.status(400).json({ error: 'Invalid Apple client for this app.' }).end();
  }

  if (userType !== expectedUserType) {
    return res
      .status(403)
      .json({
        error: 'role_mismatch',
        userType,
        message: roleMismatchMessage(userType),
      })
      .end();
  }

  if (!CLIENT_ID || !CLIENT_SECRET) {
    console.error('❌ mobile-idp: missing Sharetribe client credentials');
    return res.status(500).json({ error: 'Server auth is not configured' }).end();
  }

  const idpClientId = resolveIdpClientId(idpId, idpClientIdFromBody, isPro);
  if (!idpClientId) {
    return res.status(500).json({ error: 'IdP client ID is not configured' }).end();
  }

  const tokenEmail = emailFromIdToken(idpToken);
  // Prefer email from IdP token; client-provided email can disagree (Apple Hide My Email)
  // and cause false Conflict on createWithIdp.
  const resolvedEmail = tokenEmail || emailFromBody || null;

  const tokenStore = sharetribeSdk.tokenStore.memoryStore();
  const sdk = sharetribeSdk.createInstance({
    transitVerbose: TRANSIT_VERBOSE,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    httpAgent,
    httpsAgent,
    tokenStore,
    typeHandlers,
    ...baseUrlMaybe,
  });

  const loginParams = {
    idpId,
    idpClientId: String(idpClientId),
    idpToken: String(idpToken),
  };

  console.log('📱 mobile-idp: start', {
    idpId,
    idpClientId,
    expectedUserType,
    tokenEmail: tokenEmail ? `${tokenEmail.slice(0, 3)}…` : null,
    bodyEmail: emailFromBody ? `${String(emailFromBody).slice(0, 3)}…` : null,
  });

  let isNewUser = false;

  try {
    try {
      await sdk.loginWithIdp(loginParams);
      console.log('✅ mobile-idp: loginWithIdp success');
    } catch (loginErr) {
      if (!isMissingUserError(loginErr)) {
        throw loginErr;
      }

      // Don't create a second profile for an account from the other app.
      if (resolvedEmail) {
        const existingType = await lookupUserTypeByEmail(resolvedEmail);
        if (existingType && existingType !== expectedUserType) {
          console.warn('⚠️ mobile-idp: existing account role mismatch', {
            existingType,
          });
          return res
            .status(403)
            .json({
              error: 'role_mismatch',
              userType: existingType,
              message: roleMismatchMessage(existingType),
            })
            .end();
        }
      }

      console.log('📱 mobile-idp: no existing IdP link / verified email match, creating…', {
        status: loginErr?.status,
        message: loginErr?.statusText || loginErr?.message,
      });
      isNewUser = true;

      // Apple only sends name/email in the first native credential response; the ID token
      // never includes name. Sharetribe requires firstName/lastName → supply fallbacks.
      // Prefer token email over client email (Hide My Email mismatch).
      const resolvedFirstName =
        (typeof firstName === 'string' && firstName.trim()) ||
        fallbackNameFromEmail(resolvedEmail) ||
        'YouDu';
      const resolvedLastName =
        (typeof lastName === 'string' && lastName.trim()) || 'User';
      const resolvedDisplayName =
        (typeof displayName === 'string' && displayName.trim()) ||
        `${resolvedFirstName} ${resolvedLastName}`.trim();

      const createParams = {
        ...loginParams,
        firstName: resolvedFirstName,
        lastName: resolvedLastName,
        displayName: resolvedDisplayName,
        // Prefer verified email from IdP token. Client email only if token has none
        // (Apple may omit email after the first authorization).
        ...(tokenEmail
          ? { email: tokenEmail }
          : emailFromBody
          ? { email: String(emailFromBody).trim() }
          : {}),
        publicData: { ...(isPro ? {} : publicData), userType: expectedUserType },
        ...(!isPro && Object.keys(protectedData).length ? { protectedData } : {}),
        ...(!isPro && Object.keys(privateData).length ? { privateData } : {}),
      };

      console.log('📱 mobile-idp: createWithIdp params', {
        hasTokenEmail: !!tokenEmail,
        hasFirstName: typeof firstName === 'string' && !!firstName.trim(),
        hasLastName: typeof lastName === 'string' && !!lastName.trim(),
      });

      try {
        await sdk.currentUser.createWithIdp(createParams);
        console.log('✅ mobile-idp: createWithIdp success');
      } catch (createErr) {
        const summary = sharetribeErrorSummary(createErr);
        console.warn('⚠️ mobile-idp: createWithIdp failed', summary);

        // IdP identity already linked — try login again instead of "email taken"
        if (isIdpProfileExistsError(createErr)) {
          console.log('📱 mobile-idp: idp-profile-already-exists → retry loginWithIdp');
          isNewUser = false;
          await sdk.loginWithIdp(loginParams);
          console.log('✅ mobile-idp: loginWithIdp after idp-profile-exists success');
        } else if (isConflictMissingKeyError(createErr)) {
          console.warn('⚠️ mobile-idp: conflict-missing-key', summary);
          return res
            .status(409)
            .json({
              error: 'conflict_missing_key',
              message: isPro
                ? 'Не удалось получить данные для регистрации. Попробуйте войти по email.'
                : missingKeyMessage(),
              details: summary,
            })
            .end();
        } else if (isEmailTakenError(createErr)) {
          const existingType = resolvedEmail
            ? await lookupUserTypeByEmail(resolvedEmail)
            : null;
          if (existingType && existingType !== expectedUserType) {
            console.warn('⚠️ mobile-idp: conflict + role mismatch', { existingType });
            return res
              .status(403)
              .json({
                error: 'role_mismatch',
                userType: existingType,
                message: roleMismatchMessage(existingType),
              })
              .end();
          }
          // Email taken in API but Integration lookup empty → still show taken message
          // with actual Sharetribe code for support
          console.warn('⚠️ mobile-idp: email-taken', {
            code: summary.code,
            lookupType: existingType,
          });
          return res
            .status(409)
            .json({
              error: 'email_taken',
              userType: existingType || null,
              message: emailTakenMessage(),
              details: summary,
            })
            .end();
        } else {
          const status = summary.status || 500;
          return res
            .status(status >= 400 && status < 600 ? status : 500)
            .json({
              error: 'idp_create_failed',
              message:
                summary.message ||
                'Не удалось создать аккаунт через Apple/Google. Попробуйте ещё раз.',
              details: summary,
            })
            .end();
        }
      }

      // Only needed when create succeeded (idp-exists path already logged in above)
      if (isNewUser) {
        await sdk.loginWithIdp(loginParams);
        console.log('✅ mobile-idp: loginWithIdp after create success');
      }
    }

    const token = tokenStore.getToken();
    if (!token?.access_token) {
      console.error('❌ mobile-idp: no token in store after login');
      return res.status(500).json({ error: 'Authentication succeeded but no token returned' }).end();
    }

    let resolvedUserType = null;
    try {
      const me = await sdk.currentUser.show();
      resolvedUserType = me?.data?.data?.attributes?.profile?.publicData?.userType || null;
    } catch (showErr) {
      console.warn('⚠️ mobile-idp: could not load currentUser:', showErr?.message);
    }

    if (isPro && !resolvedUserType) {
      tokenStore.setToken(null);
      return res.status(503).json({
        error: 'role_unavailable',
        message: 'Не удалось проверить тип аккаунта. Попробуйте ещё раз.',
      }).end();
    }
    if (resolvedUserType && resolvedUserType !== expectedUserType) {
      console.warn('⚠️ mobile-idp: rejecting login — role mismatch', { resolvedUserType });
      tokenStore.setToken(null);
      return res
        .status(403)
        .json({
          error: 'role_mismatch',
          userType: resolvedUserType,
          message: roleMismatchMessage(resolvedUserType),
        })
        .end();
    }

    return res
      .status(200)
      .json({
        access_token: token.access_token,
        refresh_token: token.refresh_token || null,
        expires_in: token.expires_in || null,
        token_type: token.token_type || 'bearer',
        scope: token.scope || 'user',
        isNewUser,
        userType: resolvedUserType || expectedUserType,
      })
      .end();
  } catch (e) {
    const status = e?.status || e?.response?.status || 500;
    const data = e?.data || e?.response?.data || null;
    const errors = data?.errors || [];
    const message =
      errors[0]?.title || e?.statusText || e?.message || 'Unknown error';
    console.error('❌ mobile-idp error:', status, message, data);

    return res
      .status(status >= 400 && status < 600 ? status : 500)
      .json({
        error: 'IdP authentication failed',
        message,
        details: data,
      })
      .end();
  }
};

module.exports = forRole('provider');
module.exports.performer = forRole('customer');
