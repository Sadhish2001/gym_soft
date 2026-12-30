const db = require('../config/db');
const whatsappSession = require('../services/whatsappSession');
const {
  getSettings,
  buildWaLink,
  renderTemplate,
  dispatchWhatsAppMessage,
  sendPaymentReceiptPdf,
  sendExpiryReminderToMember,
  runDailyExpiryReminders,
  DEFAULT_SETTINGS
} = require('../services/whatsappService');

const formatDisplayDate = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
};

// @route   GET /api/whatsapp/settings
// @desc    Get WhatsApp automation settings (masks tokens for non-owners)
// @access  Private (Owner/Manager)
exports.getWhatsAppSettings = async (req, res) => {
  try {
    const settings = await getSettings();
    if (req.user.role !== 'owner') {
      return res.json({
        ...settings,
        meta_access_token: settings.meta_access_token ? '••••••••' : '',
        webhook_token: settings.webhook_token ? '••••••••' : ''
      });
    }
    res.json(settings);
  } catch (err) {
    console.error('Get WhatsApp Settings Error:', err);
    res.status(500).json({ message: 'Server error retrieving WhatsApp settings' });
  }
};

// @route   GET /api/whatsapp/session/status
// @desc    Get Linked-Device WhatsApp QR login status
// @access  Private (Owner/Manager)
exports.getSessionStatus = async (req, res) => {
  res.json(whatsappSession.getStatus());
};

// @route   POST /api/whatsapp/session/connect
// @desc    Start WhatsApp Web QR connection (Owner/Manager)
// @access  Private (Owner/Manager)
exports.connectSession = async (req, res) => {
  try {
    const status = await whatsappSession.startConnection({ resetIfStuck: Boolean(req.body?.reset) });
    res.json(status);
  } catch (err) {
    console.error('Connect WhatsApp Error:', err);
    res.status(500).json({ message: 'Failed to start WhatsApp QR login' });
  }
};

// @route   POST /api/whatsapp/session/pair-code
// @desc    Generate 8-character WhatsApp Pairing Code for phone-number linking
// @access  Private (Owner/Manager)
exports.requestPairCode = async (req, res) => {
  const { phone } = req.body;
  if (!phone) {
    return res.status(400).json({ message: 'Please enter your 10-digit WhatsApp mobile number' });
  }
  try {
    const settings = await getSettings();
    const status = await whatsappSession.requestPairingCode(phone, settings.default_country_code || '91');
    res.json({ message: 'Pairing code generated! Enter it on your phone.', ...status });
  } catch (err) {
    console.error('WhatsApp Pair Code Error:', err);
    res.status(400).json({ message: err.message || 'Failed to generate pairing code' });
  }
};

// @route   POST /api/whatsapp/session/disconnect
// @desc    Log out / unlink WhatsApp device (Owner only)
// @access  Private (Owner only)
exports.disconnectSession = async (req, res) => {
  try {
    const status = await whatsappSession.disconnect();
    res.json({ message: 'WhatsApp unlinked successfully', ...status });
  } catch (err) {
    console.error('Disconnect WhatsApp Error:', err);
    res.status(500).json({ message: 'Failed to unlink WhatsApp' });
  }
};

// @route   PUT /api/whatsapp/settings
// @desc    Update WhatsApp automation settings (Owner only)
// @access  Private (Owner only)
exports.updateWhatsAppSettings = async (req, res) => {
  try {
    const {
      provider = 'qr_web',
      gym_name = 'UniversalFitness Studio',
      default_country_code = '91',
      auto_send_expiry = true,
      expiry_reminder_days = 5,
      reminder_send_time = '12:00',
      auto_send_receipt = true,
      meta_phone_number_id = '',
      meta_access_token = '',
      meta_api_version = 'v21.0',
      meta_expiry_template = '',
      meta_receipt_template = '',
      webhook_url = '',
      webhook_token = '',
      expiry_message_template = DEFAULT_SETTINGS.expiry_message_template,
      receipt_message_template = DEFAULT_SETTINGS.receipt_message_template
    } = req.body;

    const validProviders = ['qr_web', 'meta_cloud', 'webhook', 'manual'];
    const cleanProvider = validProviders.includes(provider) ? provider : 'qr_web';
    const cleanDays = Math.min(30, Math.max(1, parseInt(expiry_reminder_days, 10) || 5));
    const cleanTime = /^\d{2}:\d{2}$/.test(reminder_send_time) ? reminder_send_time : '12:00';

    await db.query(
      `INSERT INTO whatsapp_settings (
         id, provider, gym_name, default_country_code,
         auto_send_expiry, expiry_reminder_days, reminder_send_time, auto_send_receipt,
         meta_phone_number_id, meta_access_token, meta_api_version,
         meta_expiry_template, meta_receipt_template,
         webhook_url, webhook_token,
         expiry_message_template, receipt_message_template
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         provider = VALUES(provider),
         gym_name = VALUES(gym_name),
         default_country_code = VALUES(default_country_code),
         auto_send_expiry = VALUES(auto_send_expiry),
         expiry_reminder_days = VALUES(expiry_reminder_days),
         reminder_send_time = VALUES(reminder_send_time),
         auto_send_receipt = VALUES(auto_send_receipt),
         meta_phone_number_id = VALUES(meta_phone_number_id),
         meta_access_token = VALUES(meta_access_token),
         meta_api_version = VALUES(meta_api_version),
         meta_expiry_template = VALUES(meta_expiry_template),
         meta_receipt_template = VALUES(meta_receipt_template),
         webhook_url = VALUES(webhook_url),
         webhook_token = VALUES(webhook_token),
         expiry_message_template = VALUES(expiry_message_template),
         receipt_message_template = VALUES(receipt_message_template)`,
      [
        cleanProvider,
        String(gym_name).trim() || 'UniversalFitness Studio',
        String(default_country_code).replace(/\D/g, '') || '91',
        auto_send_expiry ? 1 : 0,
        cleanDays,
        cleanTime,
        auto_send_receipt ? 1 : 0,
        meta_phone_number_id || null,
        meta_access_token || null,
        meta_api_version || 'v21.0',
        meta_expiry_template || null,
        meta_receipt_template || null,
        webhook_url || null,
        webhook_token || null,
        expiry_message_template || DEFAULT_SETTINGS.expiry_message_template,
        receipt_message_template || DEFAULT_SETTINGS.receipt_message_template
      ]
    );

    const updated = await getSettings();
    res.json({ message: 'WhatsApp settings saved successfully', settings: updated });
  } catch (err) {
    console.error('Update WhatsApp Settings Error:', err);
    res.status(500).json({ message: 'Server error saving WhatsApp settings' });
  }
};

// @route   GET /api/whatsapp/expiring
// @desc    Get members expiring within configured reminder window (default 5 days) + today's send status
// @access  Private (Owner/Manager)
exports.getExpiringMembersForReminder = async (req, res) => {
  try {
    const settings = await getSettings();
    const windowDays = Math.max(1, Number(settings.expiry_reminder_days || 5));

    const [members] = await db.query(
      `SELECT
         m.id,
         m.full_name,
         m.phone,
         m.membership_type,
         m.expiry_date,
         COALESCE(m.member_code, u.username) AS member_code,
         DATEDIFF(m.expiry_date, CURDATE()) AS days_left,
         (
           SELECT wl.status
           FROM whatsapp_logs wl
           WHERE wl.member_id = m.id
             AND wl.message_type = 'expiry_reminder'
             AND wl.reminder_date = CURDATE()
           ORDER BY wl.created_at DESC
           LIMIT 1
         ) AS today_status,
         (
           SELECT COUNT(*)
           FROM whatsapp_logs wl
           WHERE wl.member_id = m.id
             AND wl.message_type = 'expiry_reminder'
             AND wl.status IN ('sent', 'queued_manual')
         ) AS total_reminders_sent
       FROM members m
       LEFT JOIN users u ON m.user_id = u.id
       WHERE m.status = 'active'
         AND DATEDIFF(m.expiry_date, CURDATE()) BETWEEN 0 AND ?
       ORDER BY m.expiry_date ASC`,
      [windowDays]
    );

    const [[todayCounts]] = await db.query(
      `SELECT
         SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent_today,
         SUM(CASE WHEN status = 'queued_manual' THEN 1 ELSE 0 END) AS queued_today,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_today
       FROM whatsapp_logs
       WHERE DATE(created_at) = CURDATE()`
    );

    const enriched = members.map((m) => {
      const planLabel = m.membership_type
        ? `${m.membership_type.charAt(0).toUpperCase()}${m.membership_type.slice(1)}`
        : 'Gym';
      const preview = renderTemplate(
        settings.expiry_message_template || DEFAULT_SETTINGS.expiry_message_template,
        {
          name: m.full_name,
          gym_name: settings.gym_name || 'UniversalFitness Studio',
          plan: planLabel,
          expiry_date: formatDisplayDate(m.expiry_date),
          days_left: Math.max(0, Number(m.days_left))
        }
      );
      return {
        ...m,
        preview_message: preview,
        wa_link: buildWaLink(m.phone, preview, settings.default_country_code)
      };
    });

    res.json({
      settingsSummary: {
        provider: settings.provider,
        auto_send_expiry: Boolean(settings.auto_send_expiry),
        expiry_reminder_days: windowDays,
        reminder_send_time: settings.reminder_send_time || '12:00',
        auto_send_receipt: Boolean(settings.auto_send_receipt),
        session: whatsappSession.getStatus()
      },
      stats: {
        expiringCount: enriched.length,
        sentToday: Number(todayCounts?.sent_today || 0),
        queuedToday: Number(todayCounts?.queued_today || 0),
        failedToday: Number(todayCounts?.failed_today || 0)
      },
      members: enriched
    });
  } catch (err) {
    console.error('Get Expiring Reminders Error:', err);
    res.status(500).json({ message: 'Server error loading expiry reminders' });
  }
};

// @route   GET /api/whatsapp/logs
// @desc    Get WhatsApp delivery history logs
// @access  Private (Owner/Manager)
exports.getWhatsAppLogs = async (req, res) => {
  try {
    const settings = await getSettings();
    const limitNum = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const [logs] = await db.query(
      `SELECT wl.*, m.full_name, p.receipt_no
       FROM whatsapp_logs wl
       LEFT JOIN members m ON wl.member_id = m.id
       LEFT JOIN payments p ON wl.payment_id = p.id
       ORDER BY wl.created_at DESC
       LIMIT ?`,
      [limitNum]
    );
    res.json(
      logs.map((l) => ({
        ...l,
        wa_link: buildWaLink(l.phone, l.message_body, settings.default_country_code)
      }))
    );
  } catch (err) {
    console.error('Get WhatsApp Logs Error:', err);
    res.status(500).json({ message: 'Server error retrieving WhatsApp logs' });
  }
};

// @route   POST /api/whatsapp/reminders/run
// @desc    Manually trigger the daily 12:00 PM expiry reminder batch right now
// @access  Private (Owner/Manager)
exports.runRemindersNow = async (req, res) => {
  try {
    const summary = await runDailyExpiryReminders({ sentBy: req.user.id, ignoreToggle: true });
    res.json({
      message:
        summary.eligible === 0
          ? `No active members expiring within ${summary.windowDays} days.`
          : `Processed ${summary.eligible} expiring member(s): ${summary.sent} sent, ${summary.queued} queued for WhatsApp, ${summary.failed} failed, ${summary.alreadySent} already reminded today.`,
      summary
    });
  } catch (err) {
    console.error('Run Reminders Now Error:', err);
    res.status(500).json({ message: 'Server error running expiry reminder job' });
  }
};

// @route   POST /api/whatsapp/reminders/send/:memberId
// @desc    Send or resend expiry reminder to a specific member
// @access  Private (Owner/Manager)
exports.sendSingleExpiryReminder = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT m.*, DATEDIFF(m.expiry_date, CURDATE()) AS days_left
       FROM members m
       WHERE m.id = ? LIMIT 1`,
      [req.params.memberId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }
    const result = await sendExpiryReminderToMember(rows[0], { sentBy: req.user.id });
    res.status(result.status === 'failed' ? 400 : 200).json({
      message:
        result.status === 'sent'
          ? `WhatsApp reminder sent automatically to ${rows[0].full_name}!`
          : result.status === 'queued_manual'
            ? `Reminder queued for ${rows[0].full_name} (switch to QR Link mode for automatic background send).`
            : result.error || 'Failed to send reminder',
      result
    });
  } catch (err) {
    console.error('Send Single Reminder Error:', err);
    res.status(500).json({ message: 'Server error sending reminder' });
  }
};

// @route   POST /api/whatsapp/receipt/send/:paymentId
// @desc    Generate PDF receipt and send/resend via WhatsApp
// @access  Private (Owner/Manager)
exports.sendPaymentReceipt = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT p.*, m.full_name, m.phone, m.email, COALESCE(m.member_code, u.username) AS login_id, ur.username AS recorded_by_name
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       WHERE p.id = ? LIMIT 1`,
      [req.params.paymentId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Payment record not found' });
    }
    const payment = rows[0];
    const result = await sendPaymentReceiptPdf(payment, { sentBy: req.user.id, force: true });
    res.status(result.status === 'failed' ? 400 : 200).json({
      message:
        result.status === 'sent'
          ? `PDF receipt (${result.pdf_filename}) sent automatically to ${payment.full_name} on WhatsApp!`
          : result.status === 'queued_manual'
            ? `PDF receipt (${result.pdf_filename}) queued (link WhatsApp QR for automatic background send).`
            : result.error || 'Failed to send receipt on WhatsApp',
      result
    });
  } catch (err) {
    console.error('Send Payment Receipt Error:', err);
    res.status(500).json({ message: 'Server error sending WhatsApp receipt' });
  }
};

// @route   POST /api/whatsapp/test
// @desc    Send a test WhatsApp message to verify API settings (Owner only)
// @access  Private (Owner only)
exports.sendTestMessage = async (req, res) => {
  const { phone } = req.body;
  if (!phone) {
    return res.status(400).json({ message: 'Please enter a WhatsApp phone number to test' });
  }
  try {
    const settings = await getSettings();
    const result = await dispatchWhatsAppMessage({
      settings,
      rawPhone: phone,
      messageType: 'test',
      messageBody: `Test message from ${settings.gym_name || 'UniversalFitness Studio'} — WhatsApp automation is connected successfully!`,
      sentBy: req.user.id
    });
    res.status(result.status === 'failed' ? 400 : 200).json({
      message:
        result.status === 'sent'
          ? 'Test message sent via WhatsApp API!'
          : result.status === 'queued_manual'
            ? 'Manual mode active — use the generated WhatsApp link to preview.'
            : `Test failed: ${result.error}`,
      result
    });
  } catch (err) {
    console.error('Send Test Message Error:', err);
    res.status(500).json({ message: 'Server error sending test WhatsApp message' });
  }
};
