/**
 * A message to the operator's Telegram chat about server trouble users do not
 * see straight away, such as background work that stopped.
 */

const TELEGRAM_API = 'https://api.telegram.org';
const MAX_LENGTH = 3500;

// Database errors can carry the connection string, which must not leave the server.
const withoutSecrets = text => String(text).replace(/postgres(?:ql)?:\/\/\S+/gi, '<database url>');

/** @returns {Promise<boolean>} whether Telegram took the message; never throws. */
const sendOperatorAlert = async text => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  const message = withoutSecrets(text).slice(0, MAX_LENGTH);

  if (!token || !chatId) {
    console.error('[alert] Telegram не настроен, сообщение оператору не отправлено:', message);
    return false;
  }

  try {
    const response = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, disable_web_page_preview: true }),
    });
    const data = await response.json();
    if (!data.ok) {
      console.error('[alert] Telegram не принял сообщение оператору:', data.description);
    }
    return data.ok === true;
  } catch (error) {
    console.error('[alert] не удалось отправить сообщение оператору:', error.message);
    return false;
  }
};

module.exports = { sendOperatorAlert, withoutSecrets };
