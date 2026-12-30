import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageCircle,
  Send,
  AlertCircle,
  Settings,
  RefreshCw,
  ExternalLink,
  Bell,
  FileText,
  Copy,
  Smartphone,
  QrCode,
  Unlink
} from 'lucide-react';
import waDeviceHero from '../../assets/whatsapp/wa-device.webp';
import {
  formatDate,
  formatTime,
  formatDaysLeftLabel
} from '../../utils/formatters';
import styles from './WhatsAppModule.module.css';

function formatScheduleParts(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return { time: hhmm || '12:00', meridiem: '' };
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return { time: hhmm, meridiem: '' };
  const meridiem = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return {
    time: `${String(h12).padStart(2, '0')}:${mStr}`,
    meridiem
  };
}

export default function WhatsAppModule({ token, API_URL, userRole, notify }) {
  const [subTab, setSubTab] = useState('reminders'); // 'reminders' | 'logs' | 'settings'
  const [expiringData, setExpiringData] = useState({
    settingsSummary: {
      provider: 'manual',
      auto_send_expiry: true,
      expiry_reminder_days: 5,
      reminder_send_time: '12:00',
      auto_send_receipt: true
    },
    stats: { expiringCount: 0, sentToday: 0, queuedToday: 0, failedToday: 0 },
    members: []
  });
  const [logs, setLogs] = useState([]);
  const [settings, setSettings] = useState({
    provider: 'manual',
    gym_name: 'UniversalFitness Studio',
    default_country_code: '91',
    auto_send_expiry: true,
    expiry_reminder_days: 5,
    reminder_send_time: '12:00',
    auto_send_receipt: true,
    meta_phone_number_id: '',
    meta_access_token: '',
    meta_api_version: 'v21.0',
    meta_expiry_template: '',
    meta_receipt_template: '',
    webhook_url: '',
    webhook_token: '',
    expiry_message_template: '',
    receipt_message_template: ''
  });
  const [testPhone, setTestPhone] = useState('');
  const [runningBatch, setRunningBatch] = useState(false);
  const [sendingMemberId, setSendingMemberId] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [session, setSession] = useState({
    status: 'disconnected',
    qrDataUrl: null,
    pairingCode: null,
    pairingPhone: null,
    connectedPhone: null,
    connectedName: null,
    lastError: null
  });
  const [connectingQr, setConnectingQr] = useState(false);
  const [pairPhone, setPairPhone] = useState('');
  const [requestingCode, setRequestingCode] = useState(false);
  const [linkMethod, setLinkMethod] = useState('code'); // 'code' | 'qr'

  const fetchSessionStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/whatsapp/session/status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setSession(await res.json());
    } catch (err) {
      console.error('WhatsApp session status error:', err);
    }
  }, [API_URL, token]);

  const fetchExpiring = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/whatsapp/expiring`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setExpiringData(await res.json());
    } catch (err) {
      console.error('Expiring reminders error:', err);
    }
  }, [API_URL, token]);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/whatsapp/logs?limit=80`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setLogs(await res.json());
    } catch (err) {
      console.error('WhatsApp logs error:', err);
    }
  }, [API_URL, token]);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/whatsapp/settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSettings({
          ...data,
          auto_send_expiry: Boolean(data.auto_send_expiry),
          auto_send_receipt: Boolean(data.auto_send_receipt),
          meta_phone_number_id: data.meta_phone_number_id || '',
          meta_access_token: data.meta_access_token || '',
          meta_expiry_template: data.meta_expiry_template || '',
          meta_receipt_template: data.meta_receipt_template || '',
          webhook_url: data.webhook_url || '',
          webhook_token: data.webhook_token || '',
          expiry_message_template: data.expiry_message_template || '',
          receipt_message_template: data.receipt_message_template || ''
        });
      }
    } catch (err) {
      console.error('WhatsApp settings error:', err);
    }
  }, [API_URL, token]);

  useEffect(() => {
    fetchExpiring();
    fetchSessionStatus();
    if (subTab === 'logs') fetchLogs();
    if (subTab === 'settings') fetchSettings();
  }, [subTab, fetchExpiring, fetchSessionStatus, fetchLogs, fetchSettings]);

  // Poll QR / Pairing Code / connection status while linking
  useEffect(() => {
    const shouldPoll =
      session.status === 'connecting' ||
      session.status === 'qr' ||
      session.status === 'pairing' ||
      (session.status === 'disconnected' && session.hasSavedSession);
    if (!shouldPoll) return undefined;
    const timer = setInterval(fetchSessionStatus, 2000);
    return () => clearInterval(timer);
  }, [session.status, session.hasSavedSession, fetchSessionStatus]);

  // Refresh KPIs / reminders as soon as WhatsApp finishes connecting
  useEffect(() => {
    if (session.status === 'connected') {
      fetchExpiring();
    }
  }, [session.status, fetchExpiring]);

  const handleConnectQr = async (reset = false) => {
    setConnectingQr(true);
    try {
      const res = await fetch(`${API_URL}/whatsapp/session/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reset })
      });
      const data = await res.json();
      if (res.ok) {
        setSession(data);
        notify('success', data.status === 'connected' ? 'WhatsApp is already connected!' : 'Generating QR code — please wait...');
      } else {
        notify('danger', data.message || 'Failed to start WhatsApp QR login');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setConnectingQr(false);
    }
  };

  const handleRequestPairCode = async (e) => {
    e.preventDefault();
    if (!pairPhone.trim()) return;
    setRequestingCode(true);
    try {
      const res = await fetch(`${API_URL}/whatsapp/session/pair-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phone: pairPhone.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        setSession(data);
        notify('success', 'Pairing code ready! Enter it in WhatsApp on your phone.');
      } else {
        notify('danger', data.message || 'Failed to get pairing code');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setRequestingCode(false);
    }
  };

  const handleDisconnectQr = async () => {
    if (!window.confirm('Unlink this WhatsApp account from UniversalFitness Studio?')) return;
    try {
      const res = await fetch(`${API_URL}/whatsapp/session/disconnect`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setSession(data);
        notify('success', 'WhatsApp unlinked successfully');
      } else {
        notify('danger', data.message || 'Failed to unlink WhatsApp');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleRunBatchNow = async () => {
    setRunningBatch(true);
    try {
      const res = await fetch(`${API_URL}/whatsapp/reminders/run`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', data.message);
        fetchExpiring();
        if (subTab === 'logs') fetchLogs();
      } else {
        notify('danger', data.message || 'Failed to run reminder batch');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setRunningBatch(false);
    }
  };

  const handleSendSingle = async (member) => {
    setSendingMemberId(member.id);
    try {
      const res = await fetch(`${API_URL}/whatsapp/reminders/send/${member.id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        if (data.result?.status === 'sent') {
          notify('success', data.message);
        } else if (data.result?.status === 'queued_manual') {
          notify('warning', data.message);
        } else {
          notify('danger', data.message || 'Failed to send reminder');
        }
        fetchExpiring();
      } else {
        notify('danger', data.message || 'Failed to send reminder');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setSendingMemberId(null);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch(`${API_URL}/whatsapp/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', 'WhatsApp automation settings saved!');
        fetchExpiring();
      } else {
        notify('danger', data.message || 'Failed to save settings');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendTest = async (e) => {
    e.preventDefault();
    if (!testPhone.trim()) return;
    try {
      const res = await fetch(`${API_URL}/whatsapp/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phone: testPhone.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', data.message);
        setTestPhone('');
      } else {
        notify('danger', data.message || 'Test failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleCopyPairingCode = async () => {
    if (!session.pairingCode) return;
    try {
      await navigator.clipboard.writeText(session.pairingCode);
      notify('success', 'Pairing code copied!');
    } catch {
      notify('warning', `Pairing code: ${session.pairingCode}`);
    }
  };

  const { settingsSummary, stats, members } = expiringData;
  const providerLabel =
    settingsSummary.provider === 'qr_web'
      ? (session.status === 'connected' ? 'QR Linked (Auto)' : 'QR Not Linked')
      : settingsSummary.provider === 'meta_cloud'
        ? 'Meta Cloud API'
        : settingsSummary.provider === 'webhook'
          ? 'Custom Webhook'
          : 'Manual / Queue';

  const scheduleParts = formatScheduleParts(settingsSummary.reminder_send_time);

  return (
    <div className={styles.waView}>
      {/* KPI Cards */}
      <section className={styles.waStats}>
        <button
          type="button"
          className={styles.stat}
          style={{ '--tint': 'rgba(234, 179, 8, 0.22)' }}
          onClick={() => setSubTab('reminders')}
        >
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Expiring (≤ {settingsSummary.expiry_reminder_days} Days)</span>
            <div className={styles.statValue}>{stats.expiringCount}</div>
            <span className={styles.statSub}>Eligible for daily reminder</span>
          </div>
          <div className={styles.sculpture} style={{ '--pos': '0% 0%' }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.stat}
          style={{ '--tint': 'rgba(34, 197, 94, 0.22)' }}
          onClick={() => setSubTab('logs')}
        >
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Auto-Sent Today</span>
            <div className={styles.statValue}>{stats.sentToday}</div>
            <span className={styles.statSub}>{stats.queuedToday} queued / manual</span>
          </div>
          <div className={styles.sculpture} style={{ '--pos': '100% 0%' }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.stat}
          style={{ '--tint': 'rgba(56, 189, 248, 0.22)' }}
          onClick={() => setSubTab('settings')}
        >
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Daily Schedule</span>
            <div className={styles.statValue}>
              {scheduleParts.time}
              {scheduleParts.meridiem && <em>{scheduleParts.meridiem}</em>}
            </div>
            <span className={styles.statSub}>
              {settingsSummary.auto_send_expiry ? 'Auto-scheduler ON' : 'Auto-scheduler OFF'}
            </span>
          </div>
          <div className={styles.sculpture} style={{ '--pos': '0% 100%' }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.stat}
          style={{ '--tint': 'rgba(239, 68, 68, 0.22)' }}
          onClick={() => setSubTab('logs')}
        >
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Failed Today</span>
            <div className={styles.statValue}>{stats.failedToday}</div>
            <span className={styles.statSub}>Mode: {providerLabel}</span>
          </div>
          <div className={styles.sculpture} style={{ '--pos': '100% 100%' }} aria-hidden="true" />
        </button>
      </section>

      {/* Hero Linked WhatsApp Device Card */}
      <section className={styles.waDevice}>
        <div className={styles.waConnect}>
          <div className={styles.waTopRow}>
            <div className={styles.waTitle}>
              <div className={styles.waTitleBadge}>
                <MessageCircle size={20} />
              </div>
              <div>
                <h3>WhatsApp Linked Device (One-Time Login)</h3>
                <p>
                  {session.status === 'connected'
                    ? `Logged in as ${session.connectedName || 'WhatsApp'} (${session.connectedPhone || 'linked'}). Messages & PDF receipts send automatically in the background.`
                    : 'Link once using either your 10-digit WhatsApp Phone Number (fastest) or QR Code. No browser popups ever.'}
                </p>
              </div>
            </div>

            <span
              className={`${styles.waStatusPill} ${
                session.status === 'connected'
                  ? styles.waStatusConnected
                  : session.status === 'pairing' || session.status === 'qr' || session.status === 'connecting'
                    ? styles.waStatusConnecting
                    : ''
              }`}
            >
              <span className={styles.waStatusDot} />
              {session.status === 'connected'
                ? 'Connected'
                : session.status === 'pairing'
                  ? 'Enter Code on Phone'
                  : session.status === 'qr'
                    ? 'Waiting for QR Scan'
                    : session.status === 'connecting'
                      ? 'Connecting...'
                      : 'Not Connected'}
            </span>
          </div>

          {session.lastError && (
            <div className={styles.waErrorNote}>
              {session.lastError}
            </div>
          )}

          {session.status === 'connected' ? (
            <div className={styles.waConnectedCard}>
              <div className={styles.waConnectedMeta}>
                <strong>{session.connectedName || 'UniversalFitness Studio WhatsApp'}</strong>
                <span>{session.connectedPhone || 'Linked & Ready for Auto-Send'}</span>
              </div>
              <div className={styles.waTools}>
                <button
                  type="button"
                  className={styles.waGhostBtn}
                  onClick={fetchSessionStatus}
                >
                  <RefreshCw size={14} /> Refresh Status
                </button>
                {userRole === 'owner' && (
                  <button
                    type="button"
                    className={styles.waDangerBtn}
                    onClick={handleDisconnectQr}
                  >
                    <Unlink size={14} /> Unlink Device
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className={styles.waModes}>
                <button
                  type="button"
                  className={`${styles.waModeBtn} ${linkMethod === 'code' ? styles.waModeBtnActive : ''}`}
                  onClick={() => setLinkMethod('code')}
                >
                  <Smartphone size={14} /> Link with Phone Number
                </button>
                <button
                  type="button"
                  className={`${styles.waModeBtn} ${linkMethod === 'qr' ? styles.waModeBtnActive : ''}`}
                  onClick={() => setLinkMethod('qr')}
                >
                  <QrCode size={14} /> Scan QR Code
                </button>
              </div>

              {linkMethod === 'code' ? (
                <>
                  <form className={styles.waPhoneRow} onSubmit={handleRequestPairCode}>
                    <div className={styles.waPhone}>
                      <span className={styles.waPhonePrefix}>+{settings.default_country_code || '91'}</span>
                      <input
                        type="tel"
                        placeholder="Enter 10-digit WhatsApp number"
                        value={pairPhone}
                        onChange={(e) => setPairPhone(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      className={styles.waMint}
                      disabled={requestingCode || !pairPhone.trim()}
                    >
                      <Smartphone size={15} />
                      {requestingCode ? 'Requesting...' : 'Get Pairing Code'}
                    </button>
                  </form>

                  {session.pairingCode && (
                    <div className={styles.waPair}>
                      <span className={styles.pin}>{session.pairingCode}</span>
                      <button
                        type="button"
                        className={styles.waGhostBtn}
                        onClick={handleCopyPairingCode}
                      >
                        <Copy size={14} /> Copy Code
                      </button>
                      <div className={styles.waPairSteps}>
                        1. Open WhatsApp on {session.pairingPhone || 'your phone'}<br />
                        2. Go to <strong>Linked Devices → Link a Device → Link with phone number instead</strong><br />
                        3. Enter the 8-character code above.
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className={styles.waQrBox}>
                  {session.qrDataUrl ? (
                    <div className={styles.waQrFrame}>
                      <img src={session.qrDataUrl} alt="WhatsApp Link QR Code" />
                    </div>
                  ) : null}
                  <div className={styles.waPairSteps}>
                    <p style={{ margin: '0 0 10px' }}>
                      {session.qrDataUrl
                        ? 'Open WhatsApp → Linked Devices → Link a Device and scan this QR code.'
                        : 'Generate a fresh QR code to link your gym WhatsApp account.'}
                    </p>
                    <div className={styles.waTools}>
                      <button
                        type="button"
                        className={styles.waMint}
                        disabled={connectingQr}
                        onClick={() => handleConnectQr(false)}
                      >
                        <QrCode size={15} />
                        {connectingQr ? 'Generating...' : session.qrDataUrl ? 'Refresh QR Code' : 'Generate QR Code'}
                      </button>
                      {session.qrDataUrl && (
                        <button
                          type="button"
                          className={styles.waGhostBtn}
                          disabled={connectingQr}
                          onClick={() => handleConnectQr(true)}
                        >
                          <RefreshCw size={14} /> Reset Session
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className={styles.waHero} aria-hidden="true">
          <img src={waDeviceHero} alt="" />
        </div>
      </section>

      {/* Segmented Sub-Tabs */}
      <div className={styles.waTabs}>
        <button
          type="button"
          className={`${styles.waTabBtn} ${subTab === 'reminders' ? styles.waTabBtnActive : ''}`}
          onClick={() => setSubTab('reminders')}
        >
          <Bell size={15} /> Expiry Reminders
          <span className={styles.waTabCount}>{members.length}</span>
        </button>
        <button
          type="button"
          className={`${styles.waTabBtn} ${subTab === 'logs' ? styles.waTabBtnActive : ''}`}
          onClick={() => setSubTab('logs')}
        >
          <FileText size={15} /> Message &amp; PDF Logs
        </button>
        <button
          type="button"
          className={`${styles.waTabBtn} ${subTab === 'settings' ? styles.waTabBtnActive : ''}`}
          onClick={() => setSubTab('settings')}
        >
          <Settings size={15} /> WhatsApp Settings
        </button>
      </div>

      {/* Active Panel */}
      <div className={styles.waPanel}>
        {/* TAB 1: EXPIRY REMINDERS */}
        {subTab === 'reminders' && (
          <>
            <div className={styles.waHeader}>
              <div className={styles.waHeaderTitle}>
                <h3>Members Expiring Within {settingsSummary.expiry_reminder_days} Days</h3>
                <p>Auto-scheduler runs daily at {settingsSummary.reminder_send_time} or click Run Now to dispatch immediately.</p>
              </div>
              <div className={styles.waTools}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={fetchExpiring}
                >
                  <RefreshCw size={15} /> Refresh
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={runningBatch}
                  onClick={handleRunBatchNow}
                >
                  <Send size={15} /> {runningBatch ? 'Running Batch...' : 'Run Daily Reminder Batch Now'}
                </button>
              </div>
            </div>

            {settingsSummary.provider === 'qr_web' && session.status !== 'connected' && (
              <div className={styles.waWarningWrap}>
                <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                  <AlertCircle size={18} />
                  <span>
                    WhatsApp Linked Device is currently <strong>not connected</strong>. Link your WhatsApp above using Phone Number or QR Code so reminders &amp; PDFs send automatically in the background.
                  </span>
                </div>
              </div>
            )}

            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Plan</th>
                    <th>Expiry Date</th>
                    <th>Remaining</th>
                    <th>Today&apos;s Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {members.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                        No members expiring within {settingsSummary.expiry_reminder_days} days.
                      </td>
                    </tr>
                  ) : (
                    members.map((m) => (
                      <tr key={m.id}>
                        <td><strong>{m.name}</strong></td>
                        <td>{m.phone}</td>
                        <td>{m.plan_name || 'Standard'}</td>
                        <td>{formatDate(m.expiry_date)}</td>
                        <td>
                          <span className={`badge ${m.days_left <= 1 ? 'badge-expired' : 'badge-expiring'}`}>
                            {formatDaysLeftLabel(m.days_left)}
                          </span>
                        </td>
                        <td>
                          {m.sent_today ? (
                            <span className="badge badge-active">Sent Today</span>
                          ) : (
                            <span className="badge badge-neutral">Pending</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={sendingMemberId === m.id}
                              onClick={() => handleSendSingle(m)}
                            >
                              <Send size={13} /> {sendingMemberId === m.id ? 'Sending...' : 'Send Reminder'}
                            </button>
                            <a
                              href={m.wa_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-sm"
                              title="Open pre-filled WhatsApp chat"
                            >
                              <ExternalLink size={13} /> Open WhatsApp
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB 2: MESSAGE & PDF LOGS */}
        {subTab === 'logs' && (
          <>
            <div className={styles.waHeader}>
              <div className={styles.waHeaderTitle}>
                <h3>WhatsApp &amp; PDF Receipt Delivery Logs</h3>
                <p>Tracks automated expiry reminders, PDF payment receipts, and test messages.</p>
              </div>
              <div className={styles.waTools}>
                <button type="button" className="btn btn-secondary" onClick={fetchLogs}>
                  <RefreshCw size={15} /> Refresh Logs
                </button>
              </div>
            </div>

            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Type</th>
                    <th>Member / Phone</th>
                    <th>PDF Receipt</th>
                    <th>Provider</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                        No WhatsApp logs yet.
                      </td>
                    </tr>
                  ) : (
                    logs.map((l) => (
                      <tr key={l.id}>
                        <td>{formatDate(l.created_at)} {formatTime(l.created_at)}</td>
                        <td>
                          <span className="badge badge-info">
                            {l.message_type === 'payment_receipt' ? 'PDF Receipt' : l.message_type === 'expiry_reminder' ? 'Expiry Reminder' : 'Test'}
                          </span>
                        </td>
                        <td>
                          <strong>{l.member_name || '—'}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{l.phone}</div>
                        </td>
                        <td>{l.pdf_filename || '—'}</td>
                        <td style={{ textTransform: 'uppercase', fontSize: '0.78rem' }}>{l.provider}</td>
                        <td>
                          <span className={`badge ${
                            l.status === 'sent' ? 'badge-active' :
                              l.status === 'queued_manual' ? 'badge-expiring' : 'badge-expired'
                          }`}>
                            {l.status === 'queued_manual' ? 'Queued (Manual)' : l.status}
                          </span>
                        </td>
                        <td style={{ maxWidth: '280px' }}>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={l.error_message || l.message_body}>
                            {l.error_message || l.message_body}
                          </div>
                          {l.wa_link && (
                            <a href={l.wa_link} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.78rem', color: 'var(--primary)' }}>
                              Open WhatsApp Link
                            </a>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB 3: SETTINGS & TEST */}
        {subTab === 'settings' && (
          <>
            <div className={styles.waHeader}>
              <div className={styles.waHeaderTitle}>
                <h3>WhatsApp Automation Settings</h3>
                <p>Configure delivery provider, daily reminder schedule, and message templates.</p>
              </div>
              {userRole !== 'owner' && (
                <span className="badge badge-neutral">Read-Only (Owner Only)</span>
              )}
            </div>

            <form className={styles.waConfig} onSubmit={handleSaveSettings}>
              <div className={styles.waInputs}>
                <div className={styles.waField}>
                  <label>Delivery Provider</label>
                  <select
                    value={settings.provider}
                    onChange={(e) => setSettings({ ...settings, provider: e.target.value })}
                    disabled={userRole !== 'owner'}
                  >
                    <option value="qr_web">Linked WhatsApp (QR / Phone Code — Auto-Send &amp; PDFs)</option>
                    <option value="meta_cloud">Meta WhatsApp Cloud API (Official Business API)</option>
                    <option value="webhook">Custom Webhook (Twilio / n8n / WATI / Interakt)</option>
                    <option value="manual">Manual / Queue (Click-to-Send Links)</option>
                  </select>
                </div>

                <div className={styles.waField}>
                  <label>Gym Name (in messages)</label>
                  <input
                    type="text"
                    value={settings.gym_name}
                    onChange={(e) => setSettings({ ...settings, gym_name: e.target.value })}
                    disabled={userRole !== 'owner'}
                  />
                </div>

                <div className={styles.waField}>
                  <label>Default Country Code</label>
                  <input
                    type="text"
                    value={settings.default_country_code}
                    onChange={(e) => setSettings({ ...settings, default_country_code: e.target.value })}
                    disabled={userRole !== 'owner'}
                    placeholder="91"
                  />
                </div>

                <div className={styles.waField}>
                  <label>Remind Days Before Expiry</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={settings.expiry_reminder_days}
                    onChange={(e) => setSettings({ ...settings, expiry_reminder_days: Number(e.target.value) })}
                    disabled={userRole !== 'owner'}
                  />
                </div>

                <div className={styles.waField}>
                  <label>Daily Auto-Send Time (24h HH:MM)</label>
                  <input
                    type="time"
                    value={settings.reminder_send_time}
                    onChange={(e) => setSettings({ ...settings, reminder_send_time: e.target.value })}
                    disabled={userRole !== 'owner'}
                  />
                </div>

                {settings.provider === 'meta_cloud' && (
                  <>
                    <div className={styles.waField}>
                      <label>Meta Phone Number ID</label>
                      <input
                        type="text"
                        value={settings.meta_phone_number_id}
                        onChange={(e) => setSettings({ ...settings, meta_phone_number_id: e.target.value })}
                        disabled={userRole !== 'owner'}
                      />
                    </div>
                    <div className={styles.waField}>
                      <label>Meta Permanent Access Token</label>
                      <input
                        type="password"
                        value={settings.meta_access_token}
                        onChange={(e) => setSettings({ ...settings, meta_access_token: e.target.value })}
                        disabled={userRole !== 'owner'}
                      />
                    </div>
                    <div className={styles.waField}>
                      <label>Meta Graph API Version</label>
                      <input
                        type="text"
                        value={settings.meta_api_version}
                        onChange={(e) => setSettings({ ...settings, meta_api_version: e.target.value })}
                        disabled={userRole !== 'owner'}
                      />
                    </div>
                    <div className={styles.waField}>
                      <label>Meta Approved Expiry Template Name (Optional)</label>
                      <input
                        type="text"
                        value={settings.meta_expiry_template}
                        onChange={(e) => setSettings({ ...settings, meta_expiry_template: e.target.value })}
                        disabled={userRole !== 'owner'}
                        placeholder="Leave blank for freeform text"
                      />
                    </div>
                    <div className={styles.waField}>
                      <label>Meta Approved Receipt Template Name (Optional)</label>
                      <input
                        type="text"
                        value={settings.meta_receipt_template}
                        onChange={(e) => setSettings({ ...settings, meta_receipt_template: e.target.value })}
                        disabled={userRole !== 'owner'}
                        placeholder="Leave blank for PDF + text"
                      />
                    </div>
                  </>
                )}

                {settings.provider === 'webhook' && (
                  <>
                    <div className={styles.waField}>
                      <label>Webhook Endpoint URL</label>
                      <input
                        type="url"
                        value={settings.webhook_url}
                        onChange={(e) => setSettings({ ...settings, webhook_url: e.target.value })}
                        disabled={userRole !== 'owner'}
                        placeholder="https://your-webhook.example.com/whatsapp"
                      />
                    </div>
                    <div className={styles.waField}>
                      <label>Webhook Bearer Token (Optional)</label>
                      <input
                        type="password"
                        value={settings.webhook_token}
                        onChange={(e) => setSettings({ ...settings, webhook_token: e.target.value })}
                        disabled={userRole !== 'owner'}
                      />
                    </div>
                  </>
                )}

                <div className={`${styles.waField} ${styles.waFieldFull}`}>
                  <label>Expiry Reminder Template</label>
                  <textarea
                    rows="3"
                    value={settings.expiry_message_template}
                    onChange={(e) => setSettings({ ...settings, expiry_message_template: e.target.value })}
                    disabled={userRole !== 'owner'}
                  />
                  <span className={styles.waFieldHint}>
                    Variables: {'{name}'}, {'{gym_name}'}, {'{plan_name}'}, {'{expiry_date}'}, {'{days_left}'}
                  </span>
                </div>

                <div className={`${styles.waField} ${styles.waFieldFull}`}>
                  <label>Payment Receipt Caption Template</label>
                  <textarea
                    rows="3"
                    value={settings.receipt_message_template}
                    onChange={(e) => setSettings({ ...settings, receipt_message_template: e.target.value })}
                    disabled={userRole !== 'owner'}
                  />
                  <span className={styles.waFieldHint}>
                    Variables: {'{name}'}, {'{gym_name}'}, {'{invoice_no}'}, {'{plan_name}'}, {'{paid_amount}'}, {'{balance_amount}'}, {'{payment_method}'}, {'{expiry_date}'}
                  </span>
                </div>
              </div>

              <div className={styles.waToggles}>
                <label className={styles.waToggle}>
                  <div className={styles.waToggleText}>
                    <strong>Auto-send daily expiry reminders</strong>
                    <span>Dispatch reminders automatically at {settings.reminder_send_time || '12:00'} every day.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.auto_send_expiry}
                    onChange={(e) => setSettings({ ...settings, auto_send_expiry: e.target.checked })}
                    disabled={userRole !== 'owner'}
                  />
                </label>

                <label className={styles.waToggle}>
                  <div className={styles.waToggleText}>
                    <strong>Auto-send PDF receipt on payment</strong>
                    <span>Send official PDF invoice immediately after recording a payment.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.auto_send_receipt}
                    onChange={(e) => setSettings({ ...settings, auto_send_receipt: e.target.checked })}
                    disabled={userRole !== 'owner'}
                  />
                </label>
              </div>

              {userRole === 'owner' && (
                <div className={styles.waSave}>
                  <span className={styles.waFieldHint}>Changes take effect immediately for scheduled &amp; manual sends.</span>
                  <button type="submit" className="btn btn-primary" disabled={savingSettings}>
                    {savingSettings ? 'Saving...' : 'Save WhatsApp Settings'}
                  </button>
                </div>
              )}
            </form>

            {/* Test Message */}
            <form className={styles.waTest} onSubmit={handleSendTest}>
              <h4>Send Test WhatsApp Message</h4>
              <p>Verify your active provider ({providerLabel}) by sending a test WhatsApp message.</p>
              <div className={styles.waTestRow}>
                <input
                  type="text"
                  placeholder="Enter phone number (e.g. 9876543210)"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  required
                />
                <button type="submit" className={styles.waMint}>
                  <Send size={15} /> Send Test Message
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
