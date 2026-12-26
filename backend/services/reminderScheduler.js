const { getSettings, runDailyExpiryReminders } = require('./whatsappService');

let lastRunDate = null;
let schedulerTimer = null;

const getLocalTimeParts = () => {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return { dateStr, hhmm };
};

const tick = async () => {
  try {
    const { dateStr, hhmm } = getLocalTimeParts();
    if (lastRunDate === dateStr) return;

    const settings = await getSettings();
    if (!settings.auto_send_expiry) return;

    const targetTime = settings.reminder_send_time || '12:00';
    if (hhmm === targetTime) {
      lastRunDate = dateStr;
      console.log(`⏰ [${hhmm}] Running daily WhatsApp expiry reminder job (${settings.expiry_reminder_days}-day window)...`);
      const summary = await runDailyExpiryReminders({ sentBy: null, ignoreToggle: false });
      console.log(
        `✅ WhatsApp reminder job finished: eligible=${summary.eligible}, sent=${summary.sent}, queued=${summary.queued}, failed=${summary.failed}, skipped=${summary.alreadySent}`
      );
    }
  } catch (err) {
    console.error('⚠️ WhatsApp reminder scheduler error:', err.message);
  }
};

/**
 * Starts the daily WhatsApp reminder scheduler (defaults to 12:00 PM local server time).
 * Safe to restart: whatsapp_logs prevents duplicate reminders for the same member on the same date.
 */
const startReminderScheduler = () => {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(tick, 30 * 1000);
  console.log('🕛 WhatsApp daily expiry reminder scheduler started (default 12:00 PM).');
};

module.exports = { startReminderScheduler };
