const db = require('../config/db');
const { saveReceiptPdf } = require('../utils/pdfGenerator');
const whatsappSession = require('./whatsappSession');

const DEFAULT_SETTINGS = {
  provider: 'qr_web',
  gym_name: 'UniversalFitness Studio',
  default_country_code: '91',
  auto_send_expiry: 1,
  expiry_reminder_days: 5,
  reminder_send_time: '12:00',
  auto_send_receipt: 1,
  meta_phone_number_id: '',
  meta_access_token: '',
  meta_api_version: 'v21.0',
  meta_expiry_template: '',
  meta_receipt_template: '',
  webhook_url: '',
  webhook_token: '',
  expiry_message_template:
    'Hello {name}, friendly reminder from {gym_name}: your {plan} membership expires on {expiry_date} ({days_left} day(s) remaining). Please renew to continue uninterrupted workouts!',
  receipt_message_template:
    'Hello {name}, thank you for your payment at {gym_name}! Receipt: {receipt_no} | Plan: {plan} | Paid: Rs. {amount_paid} | Balance: Rs. {balance_due}. Your PDF receipt is attached.'
};

const toDateStr = (d) => {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDisplayDate = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
};

const normalizePhone = (rawPhone, countryCode = '91') => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = String(countryCode || '91').replace(/\D/g, '') || '91';
  if (digits.length === 10) return `${cc}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `${cc}${digits.slice(1)}`;
  return digits;
};

const buildWaLink = (phone, text, countryCode = '91') => {
  const normalized = normalizePhone(phone, countryCode);
  if (!normalized) return '';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text || '')}`;
};

const renderTemplate = (tpl, vars) => {
  return String(tpl || '').replace(/\{(\w+)\}/g, (_, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ''
  );
};

const getSettings = async () => {
  try {
    const [rows] = await db.query('SELECT * FROM whatsapp_settings WHERE id = 1 LIMIT 1');
    if (rows.length > 0) return { ...DEFAULT_SETTINGS, ...rows[0] };
  } catch (err) {
    console.warn('Could not read whatsapp_settings, using defaults:', err.message);
  }
  return { ...DEFAULT_SETTINGS };
};

// Deliver text or PDF document via Meta WhatsApp Cloud API
const sendViaMetaCloud = async ({ settings, toPhone, messageBody, pdfBuffer, pdfFilename, templateName }) => {
  const version = settings.meta_api_version || 'v21.0';
  const phoneId = settings.meta_phone_number_id;
  const token = settings.meta_access_token;

  if (!phoneId || !token) {
    throw new Error('Meta Cloud API Phone Number ID or Access Token is missing.');
  }

  const baseUrl = `https://graph.facebook.com/${version}/${phoneId}`;

  // If sending PDF receipt document
  if (pdfBuffer && pdfFilename) {
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    formData.append('type', 'application/pdf');
    formData.append('file', new Blob([pdfBuffer], { type: 'application/pdf' }), pdfFilename);

    const uploadRes = await fetch(`${baseUrl}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    const uploadData = await uploadRes.json();
    if (!uploadRes.ok || !uploadData.id) {
      throw new Error(uploadData.error?.message || 'Failed to upload PDF to WhatsApp Cloud API');
    }

    const msgPayload = {
      messaging_product: 'whatsapp',
      to: toPhone,
      type: 'document',
      document: {
        id: uploadData.id,
        filename: pdfFilename,
        caption: messageBody.slice(0, 1024)
      }
    };

    const msgRes = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(msgPayload)
    });
    const msgData = await msgRes.json();
    if (!msgRes.ok) {
      throw new Error(msgData.error?.message || 'Failed to send PDF document on WhatsApp');
    }
    return { providerMessageId: msgData.messages?.[0]?.id || null };
  }

  // Text or Template message (expiry reminder / test)
  const msgPayload = templateName
    ? {
        messaging_product: 'whatsapp',
        to: toPhone,
        type: 'template',
        template: {
          name: templateName,
          language: { code: 'en' }
        }
      }
    : {
        messaging_product: 'whatsapp',
        to: toPhone,
        type: 'text',
        text: { body: messageBody }
      };

  const msgRes = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(msgPayload)
  });
  const msgData = await msgRes.json();
  if (!msgRes.ok) {
    throw new Error(msgData.error?.message || 'Failed to send WhatsApp message');
  }
  return { providerMessageId: msgData.messages?.[0]?.id || null };
};

// Deliver text or base64 PDF via custom Webhook gateway (WATI / Evolution API / UltraMsg / n8n)
const sendViaWebhook = async ({ settings, toPhone, messageBody, pdfBuffer, pdfFilename, messageType, meta }) => {
  if (!settings.webhook_url) {
    throw new Error('Webhook URL is not configured.');
  }
  const headers = { 'Content-Type': 'application/json' };
  if (settings.webhook_token) {
    headers.Authorization = `Bearer ${settings.webhook_token}`;
  }
  const payload = {
    to: toPhone,
    message: messageBody,
    message_type: messageType,
    filename: pdfFilename || null,
    pdf_base64: pdfBuffer ? pdfBuffer.toString('base64') : null,
    meta: meta || {}
  };

  const res = await fetch(settings.webhook_url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Webhook HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  let data = {};
  try {
    data = await res.json();
  } catch {
    // Allow non-JSON 200 responses
  }
  return { providerMessageId: data.id || data.message_id || 'webhook_ok' };
};

const dispatchWhatsAppMessage = async ({
  settings,
  memberId = null,
  paymentId = null,
  rawPhone,
  messageType,
  reminderDate = null,
  messageBody,
  pdfBuffer = null,
  pdfFilename = null,
  templateName = null,
  sentBy = null,
  meta = null
}) => {
  const toPhone = normalizePhone(rawPhone, settings.default_country_code);
  const waLink = buildWaLink(rawPhone, messageBody, settings.default_country_code);

  if (!toPhone) {
    await db.query(
      `INSERT INTO whatsapp_logs
         (member_id, payment_id, phone, message_type, reminder_date, provider, status, message_body, pdf_filename, error_message, sent_by)
       VALUES (?, ?, ?, ?, ?, ?, 'failed', ?, ?, ?, ?)`,
      [memberId, paymentId, String(rawPhone || ''), messageType, reminderDate, settings.provider, messageBody, pdfFilename, 'Invalid or missing phone number', sentBy]
    );
    return { status: 'failed', error: 'Invalid or missing phone number', wa_link: '' };
  }

  let status = 'queued_manual';
  let providerMessageId = null;
  let errorMessage = null;

  try {
    if (settings.provider === 'qr_web') {
      const result = pdfBuffer && pdfFilename
        ? await whatsappSession.sendDocument(toPhone, pdfBuffer, pdfFilename, messageBody)
        : await whatsappSession.sendText(toPhone, messageBody);
      status = 'sent';
      providerMessageId = result.providerMessageId;
    } else if (settings.provider === 'meta_cloud') {
      const result = await sendViaMetaCloud({
        settings,
        toPhone,
        messageBody,
        pdfBuffer,
        pdfFilename,
        templateName
      });
      status = 'sent';
      providerMessageId = result.providerMessageId;
    } else if (settings.provider === 'webhook') {
      const result = await sendViaWebhook({
        settings,
        toPhone,
        messageBody,
        pdfBuffer,
        pdfFilename,
        messageType,
        meta
      });
      status = 'sent';
      providerMessageId = result.providerMessageId;
    } else {
      status = 'queued_manual';
    }
  } catch (err) {
    status = 'failed';
    errorMessage = String(err.message || 'WhatsApp delivery error').slice(0, 250);
  }

  await db.query(
    `INSERT INTO whatsapp_logs
       (member_id, payment_id, phone, message_type, reminder_date, provider, status, message_body, pdf_filename, provider_message_id, error_message, sent_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      memberId,
      paymentId,
      toPhone,
      messageType,
      reminderDate,
      settings.provider,
      status,
      messageBody,
      pdfFilename,
      providerMessageId,
      errorMessage,
      sentBy
    ]
  );

  return {
    status,
    phone: toPhone,
    pdf_filename: pdfFilename,
    provider_message_id: providerMessageId,
    error: errorMessage,
    message_body: messageBody,
    wa_link: waLink
  };
};

// Build & send payment receipt PDF over WhatsApp
const sendPaymentReceiptPdf = async (payment, { sentBy = null, force = false } = {}) => {
  const settings = await getSettings();
  if (!force && !settings.auto_send_receipt) {
    return { status: 'skipped', reason: 'Auto-send receipt disabled in WhatsApp settings' };
  }

  const { filename, filePath, buffer } = saveReceiptPdf(payment, settings.gym_name);
  const messageBody = renderTemplate(settings.receipt_message_template || DEFAULT_SETTINGS.receipt_message_template, {
    name: payment.full_name || 'Member',
    gym_name: settings.gym_name || 'UniversalFitness Studio',
    receipt_no: payment.receipt_no || '',
    plan: payment.plan_name || '',
    amount_due: Number(payment.amount_due || 0).toLocaleString('en-IN'),
    amount_paid: Number(payment.amount_paid || 0).toLocaleString('en-IN'),
    balance_due: Number(payment.balance_due || 0).toLocaleString('en-IN'),
    payment_date: formatDisplayDate(payment.payment_date)
  });

  const outcome = await dispatchWhatsAppMessage({
    settings,
    memberId: payment.member_id,
    paymentId: payment.id,
    rawPhone: payment.phone,
    messageType: 'payment_receipt',
    messageBody,
    pdfBuffer: buffer,
    pdfFilename: filename,
    templateName: settings.meta_receipt_template || null,
    sentBy,
    meta: { receipt_no: payment.receipt_no, amount_paid: payment.amount_paid, balance_due: payment.balance_due }
  });

  return { ...outcome, filePath };
};

// Build & send single member expiry reminder
const sendExpiryReminderToMember = async (member, { sentBy = null } = {}) => {
  const settings = await getSettings();
  const daysLeft = member.days_left !== undefined ? Number(member.days_left) : 0;
  const planLabel = member.membership_type
    ? `${member.membership_type.charAt(0).toUpperCase()}${member.membership_type.slice(1)}`
    : 'Gym';

  const messageBody = renderTemplate(settings.expiry_message_template || DEFAULT_SETTINGS.expiry_message_template, {
    name: member.full_name || 'Member',
    gym_name: settings.gym_name || 'UniversalFitness Studio',
    plan: planLabel,
    expiry_date: formatDisplayDate(member.expiry_date),
    days_left: Math.max(0, daysLeft)
  });

  return dispatchWhatsAppMessage({
    settings,
    memberId: member.id,
    rawPhone: member.phone,
    messageType: 'expiry_reminder',
    reminderDate: toDateStr(new Date()),
    messageBody,
    templateName: settings.meta_expiry_template || null,
    sentBy,
    meta: { expiry_date: member.expiry_date, days_left: daysLeft }
  });
};

// Run daily batch of 5-day expiry reminders (idempotent per member per day)
const runDailyExpiryReminders = async ({ sentBy = null, ignoreToggle = false } = {}) => {
  const settings = await getSettings();
  if (!ignoreToggle && !settings.auto_send_expiry) {
    return { skipped: true, reason: 'Automatic expiry reminders are disabled', sent: 0, queued: 0, failed: 0, alreadySent: 0 };
  }

  const windowDays = Math.max(1, Number(settings.expiry_reminder_days || 5));
  const todayStr = toDateStr(new Date());

  const [members] = await db.query(
    `SELECT
       m.*,
       DATEDIFF(m.expiry_date, CURDATE()) AS days_left,
       (
         SELECT COUNT(*)
         FROM whatsapp_logs wl
         WHERE wl.member_id = m.id
           AND wl.message_type = 'expiry_reminder'
           AND wl.reminder_date = CURDATE()
           AND wl.status IN ('sent', 'queued_manual')
       ) AS already_reminded_today
     FROM members m
     WHERE m.status = 'active'
       AND DATEDIFF(m.expiry_date, CURDATE()) BETWEEN 0 AND ?
     ORDER BY m.expiry_date ASC`,
    [windowDays]
  );

  let sent = 0;
  let queued = 0;
  let failed = 0;
  let alreadySent = 0;
  const details = [];

  for (const m of members) {
    if (Number(m.already_reminded_today) > 0) {
      alreadySent += 1;
      continue;
    }
    const res = await sendExpiryReminderToMember(m, { sentBy });
    if (res.status === 'sent') sent += 1;
    else if (res.status === 'queued_manual') queued += 1;
    else failed += 1;

    details.push({
      member_id: m.id,
      full_name: m.full_name,
      phone: m.phone,
      days_left: m.days_left,
      ...res
    });
  }

  return {
    skipped: false,
    date: todayStr,
    windowDays,
    provider: settings.provider,
    eligible: members.length,
    sent,
    queued,
    failed,
    alreadySent,
    details
  };
};

module.exports = {
  DEFAULT_SETTINGS,
  getSettings,
  normalizePhone,
  buildWaLink,
  renderTemplate,
  dispatchWhatsAppMessage,
  sendPaymentReceiptPdf,
  sendExpiryReminderToMember,
  runDailyExpiryReminders
};
