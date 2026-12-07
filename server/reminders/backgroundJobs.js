/**
 * Starts the reminder sweep and the event poller once the database is ready.
 *
 * The site keeps serving pages without its own database, so a start that
 * failed once would leave offers, chat messages and reminders unannounced until
 * the next restart while everything looked fine. A failed start is retried, and
 * the operator hears about it when it keeps failing and when it recovers.
 */
const { sendOperatorAlert } = require('../api-util/operatorAlert');

const RETRY_DELAYS_MS = [30, 60, 120, 300].map(seconds => seconds * 1000);
const MAX_RETRY_DELAY_MS = 10 * 60 * 1000;
// About four minutes of failures: longer than a database restart takes.
const ALERT_AFTER_FAILURES = 3;

let retryTimer = null;
let stopped = false;

const retryDelay = failures => RETRY_DELAYS_MS[failures - 1] ?? MAX_RETRY_DELAY_MS;

/**
 * @param {Object} jobs
 * @param {() => Promise<void>} jobs.initDatabase
 * @param {Array<() => void>} jobs.start what to start once the database is ready
 * @param {(text: string) => Promise<boolean>} [jobs.alert]
 */
const startBackgroundJobs = ({ initDatabase, start, alert = sendOperatorAlert }) => {
  stopped = false;
  let failures = 0;
  let alerted = false;

  const attempt = async () => {
    retryTimer = null;
    try {
      await initDatabase();
    } catch (error) {
      if (stopped) return;
      failures += 1;
      const delay = retryDelay(failures);
      console.error(
        `Failed to initialize database (attempt ${failures}), retrying in ${delay / 1000} s:`,
        error.message
      );
      if (failures === ALERT_AFTER_FAILURES) {
        alerted = true;
        await alert(
          `⚠️ YouDu: сервер не может подготовить базу данных (${failures} попытки подряд). ` +
            'Пока это так, не уходят уведомления об откликах и сообщениях и напоминания. ' +
            `Сервер повторяет попытки сам. Последняя ошибка: ${error.message}`
        );
      }
      retryTimer = setTimeout(attempt, delay);
      return;
    }

    if (stopped) return;
    console.log('Database initialized successfully');
    start.forEach(job => job());
    if (alerted) {
      await alert('✅ YouDu: база данных снова доступна, уведомления и напоминания работают.');
    }
  };

  return attempt();
};

const stopBackgroundJobs = () => {
  stopped = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
};

module.exports = { startBackgroundJobs, stopBackgroundJobs, ALERT_AFTER_FAILURES };
