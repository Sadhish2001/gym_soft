const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QRCode = require('qrcode');

const AUTH_DIR = path.join(__dirname, '..', 'wa_auth');
const SQLITE_PATH = path.join(AUTH_DIR, 'auth.sqlite');
const MAX_TRANSIENT_RETRIES = 3;

const state = {
  status: 'disconnected', // 'disconnected' | 'connecting' | 'qr' | 'pairing' | 'connected' | 'logged_out' | 'error'
  qrDataUrl: null,
  pairingCode: null,
  pairingPhone: null,
  connectedPhone: null,
  connectedName: null,
  lastError: null,
  updatedAt: new Date().toISOString()
};

let sock = null;
let authDbClose = null;
let reconnectTimer = null;
let baileysModule = null;
let manualDisconnect = false;
let isStarting = false;
let transientRetries = 0;

const touch = () => {
  state.updatedAt = new Date().toISOString();
};

const loadBaileys = async () => {
  if (!baileysModule) {
    baileysModule = await import('@whiskeysockets/baileys');
  }
  return baileysModule;
};

const closeSocketAndDb = () => {
  if (sock) {
    try {
      sock.ev.removeAllListeners();
      sock.end(undefined);
    } catch {
      // ignore socket cleanup errors
    }
    sock = null;
  }
  if (typeof authDbClose === 'function') {
    try {
      authDbClose();
    } catch {
      // ignore sqlite close errors
    }
    authDbClose = null;
  }
};

const clearAuthDir = () => {
  closeSocketAndDb();
  try {
    if (fs.existsSync(AUTH_DIR)) {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn('Could not clear wa_auth directory:', err.message);
  }
};

const hasSavedSession = () => {
  return fs.existsSync(SQLITE_PATH);
};

const snapshot = () => ({
  status: state.status,
  qrDataUrl: state.qrDataUrl,
  pairingCode: state.pairingCode,
  pairingPhone: state.pairingPhone,
  connectedPhone: state.connectedPhone,
  connectedName: state.connectedName,
  lastError: state.lastError,
  updatedAt: state.updatedAt,
  hasSavedSession: hasSavedSession()
});

const getStatus = () => {
  const snap = snapshot();
  if (
    state.status === 'disconnected' &&
    snap.hasSavedSession &&
    !manualDisconnect &&
    !sock &&
    !reconnectTimer &&
    !isStarting &&
    !state.lastError
  ) {
    startConnection().catch((e) => console.error('WhatsApp auto-resume error:', e.message));
  }
  return snap;
};

const startConnection = async ({ resetIfStuck = false, forPairingCode = false } = {}) => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (state.status === 'connected' && sock && !resetIfStuck && !forPairingCode) {
    return snapshot();
  }

  if (isStarting && !resetIfStuck && !forPairingCode) {
    return snapshot();
  }

  if (
    (state.status === 'connecting' || state.status === 'qr' || state.status === 'pairing') &&
    sock &&
    !resetIfStuck &&
    !forPairingCode
  ) {
    return snapshot();
  }

  isStarting = true;
  closeSocketAndDb();

  if (resetIfStuck || forPairingCode) {
    clearAuthDir();
    transientRetries = 0;
  }

  manualDisconnect = false;
  state.status = 'connecting';
  state.qrDataUrl = null;
  if (!forPairingCode) {
    state.pairingCode = null;
    state.pairingPhone = null;
  }
  state.lastError = null;
  touch();

  let instance = null;

  try {
    const baileys = await loadBaileys();
    const makeWASocket = baileys.makeWASocket || baileys.default;
    const {
      useSqliteAuthState,
      useMultiFileAuthState,
      DisconnectReason,
      fetchLatestWaWebVersion,
      Browsers
    } = baileys;

    if (!fs.existsSync(AUTH_DIR)) {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }

    let authResult;
    if (typeof useSqliteAuthState === 'function') {
      authResult = await useSqliteAuthState({ dbPath: SQLITE_PATH });
      authDbClose = authResult.close || null;
    } else {
      authResult = await useMultiFileAuthState(AUTH_DIR);
    }

    const { state: authState, saveCreds } = authResult;

    let version;
    if (typeof fetchLatestWaWebVersion === 'function') {
      try {
        const latest = await fetchLatestWaWebVersion({});
        if (latest?.version) version = latest.version;
      } catch {
        // Fallback to Baileys built-in version
      }
    }

    const socketOptions = {
      auth: authState,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      browser: Browsers?.macOS ? Browsers.macOS('Chrome') : ['Mac OS', 'Chrome', '14.4.1']
    };
    if (version) {
      socketOptions.version = version;
    }

    instance = makeWASocket(socketOptions);
    sock = instance;

    instance.ev.on('creds.update', saveCreds);

    instance.ev.on('connection.update', async (update) => {
      if (sock !== instance) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr && !state.pairingCode) {
        transientRetries = 0;
        try {
          state.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
          state.status = 'qr';
          state.lastError = null;
          touch();
          console.log('📱 WhatsApp QR code ready — scan in UniversalFitness Studio → WhatsApp.');
        } catch (err) {
          state.lastError = `Failed to render QR: ${err.message}`;
          touch();
        }
      }

      if (connection === 'open') {
        transientRetries = 0;
        const me = instance.user || authState.creds?.me || {};
        const userId = me.id || '';
        const phone = userId.split(':')[0].split('@')[0] || null;
        state.status = 'connected';
        state.qrDataUrl = null;
        state.pairingCode = null;
        state.pairingPhone = null;
        state.connectedPhone = phone;
        state.connectedName = me.name || me.verifiedName || 'WhatsApp Linked';
        state.lastError = null;
        touch();
        console.log(`✅ WhatsApp linked and ready (${state.connectedPhone || 'connected'}).`);
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const errMsg = lastDisconnect?.error?.message || 'Connection closed';
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isRestartRequired = statusCode === DisconnectReason.restartRequired || statusCode === 515;
        const isHardFailure =
          isLoggedOut ||
          statusCode === DisconnectReason.forbidden ||
          statusCode === DisconnectReason.multideviceMismatch ||
          statusCode === DisconnectReason.connectionReplaced ||
          statusCode === 405;

        closeSocketAndDb();
        state.qrDataUrl = null;

        console.log(`ℹ️ WhatsApp connection closed (code=${statusCode || 'unknown'}, msg=${errMsg})`);

        if (manualDisconnect) {
          state.status = 'disconnected';
          state.pairingCode = null;
          state.pairingPhone = null;
          state.connectedPhone = null;
          state.connectedName = null;
          state.lastError = null;
          clearAuthDir();
          touch();
          return;
        }

        if (isRestartRequired) {
          transientRetries = 0;
          state.status = 'connecting';
          state.lastError = null;
          touch();
          console.log('🔄 Completing WhatsApp link handshake (515 restart)...');
          reconnectTimer = setTimeout(() => {
            startConnection().catch((e) => console.error('WhatsApp 515 reconnect error:', e.message));
          }, 500);
          return;
        }

        if (isHardFailure) {
          transientRetries = 0;
          clearAuthDir();
          state.pairingCode = null;
          state.pairingPhone = null;
          state.connectedPhone = null;
          state.connectedName = null;
          state.status = isLoggedOut ? 'logged_out' : 'error';
          state.lastError = isLoggedOut
            ? 'WhatsApp logged out or session expired. Link again using QR or Pairing Code.'
            : `Connection rejected (code ${statusCode || 'auth'}). Please link again using QR or Pairing Code.`;
          touch();
          return;
        }

        transientRetries += 1;
        if (transientRetries <= MAX_TRANSIENT_RETRIES) {
          state.status = 'connecting';
          state.lastError = `${errMsg} (retrying ${transientRetries}/${MAX_TRANSIENT_RETRIES}...)`;
          touch();
          reconnectTimer = setTimeout(() => {
            startConnection().catch((e) => console.error('WhatsApp reconnect error:', e.message));
          }, 2500);
        } else {
          transientRetries = 0;
          state.status = 'error';
          state.pairingCode = null;
          state.lastError = `${errMsg} (code ${statusCode || 'unknown'}). Try "Link with Phone Number" or "Reset & New QR".`;
          touch();
        }
      }
    });
  } catch (err) {
    state.status = 'error';
    state.lastError = err.message || 'Failed to initialize WhatsApp connection';
    closeSocketAndDb();
    touch();
    console.error('❌ WhatsApp session init error:', err.message);
  } finally {
    isStarting = false;
  }

  return snapshot();
};

const requestPairingCode = async (rawPhone, countryCode = '91') => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  const cc = String(countryCode || '91').replace(/\D/g, '') || '91';
  const normalized = digits.length === 10 ? `${cc}${digits}` : digits.length === 11 && digits.startsWith('0') ? `${cc}${digits.slice(1)}` : digits;

  if (!normalized || normalized.length < 10) {
    throw new Error('Please enter a valid 10-digit WhatsApp mobile number.');
  }

  state.pairingCode = null;
  state.pairingPhone = normalized;
  await startConnection({ forPairingCode: true });

  // Give the socket a brief moment to complete Noise init before requesting pairing code
  await new Promise((resolve) => setTimeout(resolve, 1800));

  if (!sock) {
    throw new Error(state.lastError || 'WhatsApp socket failed to initialize. Please try again.');
  }

  const rawCode = await sock.requestPairingCode(normalized);
  const formatted = String(rawCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/(.{4})(?=.)/g, '$1-');

  state.pairingCode = formatted;
  state.pairingPhone = normalized;
  state.qrDataUrl = null;
  state.status = 'pairing';
  state.lastError = null;
  touch();
  console.log(`🔑 WhatsApp pairing code generated for ${normalized}: ${formatted}`);
  return snapshot();
};

const autoRestoreSession = async () => {
  if (hasSavedSession()) {
    console.log('🔄 Saved WhatsApp SQLite session found — reconnecting automatically...');
    await startConnection();
  }
};

const disconnect = async () => {
  manualDisconnect = true;
  transientRetries = 0;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (sock) {
    try {
      await sock.logout();
    } catch {
      // ignore logout error if socket already dropped
    }
  }

  clearAuthDir();
  state.status = 'disconnected';
  state.qrDataUrl = null;
  state.pairingCode = null;
  state.pairingPhone = null;
  state.connectedPhone = null;
  state.connectedName = null;
  state.lastError = null;
  touch();
  return snapshot();
};

const resolveJid = async (phoneDigits) => {
  if (!sock || state.status !== 'connected') {
    throw new Error('WhatsApp is not linked yet. Please link via Pairing Code or QR code first.');
  }
  const cleanDigits = String(phoneDigits || '').replace(/\D/g, '');
  if (!cleanDigits) {
    throw new Error('Invalid phone number.');
  }

  try {
    const check = await sock.onWhatsApp(cleanDigits);
    if (Array.isArray(check) && check.length > 0 && check[0].exists && check[0].jid) {
      return check[0].jid;
    }
  } catch {
    // Fallback to direct jid
  }
  return `${cleanDigits}@s.whatsapp.net`;
};

const sendText = async (phoneDigits, text) => {
  const jid = await resolveJid(phoneDigits);
  const res = await sock.sendMessage(jid, { text: String(text || '') });
  return { providerMessageId: res?.key?.id || 'qr_sent' };
};

const sendDocument = async (phoneDigits, buffer, filename, caption = '') => {
  const jid = await resolveJid(phoneDigits);
  const res = await sock.sendMessage(jid, {
    document: buffer,
    mimetype: 'application/pdf',
    fileName: filename || 'receipt.pdf',
    caption: String(caption || '')
  });
  return { providerMessageId: res?.key?.id || 'qr_pdf_sent' };
};

module.exports = {
  getStatus,
  startConnection,
  requestPairingCode,
  autoRestoreSession,
  disconnect,
  sendText,
  sendDocument
};
