const express = require('express');
const { openIdConfiguration, jwksUri } = require('./api-util/idToken');

const rsaPrivateKey = process.env.RSA_PRIVATE_KEY;
const rsaPublicKey = process.env.RSA_PUBLIC_KEY;
const keyId = process.env.KEY_ID;

const router = express.Router();

// These .well-known/* endpoints will be enabled if you are using this template as OIDC proxy
// https://www.sharetribe.com/docs/cookbook-social-logins-and-sso/setup-open-id-connect-proxy/
if (rsaPublicKey && rsaPrivateKey) {
  router.get('/openid-configuration', openIdConfiguration);
  router.get('/jwks.json', jwksUri([{ alg: 'RS256', rsaPublicKey, keyId }]));
}

// OpenAI checks that we own the domain before it lists the YouDu plugin in
// ChatGPT: the token from its dashboard, exactly and nothing else.
router.get('/openai-apps-challenge', (req, res) => {
  const token = (process.env.OPENAI_APPS_CHALLENGE || '').trim();
  if (!token) {
    return res.status(404).end();
  }
  res.set('Cache-Control', 'no-store');
  return res.type('text/plain').send(token);
});

module.exports = router;
