import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageCircle,
  Send,
  Clock,
  CheckCircle,
  AlertCircle,
  Settings,
  RefreshCw,
  ExternalLink,
  Bell,
  FileText,
  Copy,
  Smartphone,
  QrCode
} from 'lucide-react';
import {
  formatDate,
  formatTime,
  formatDaysLeftLabel
} from '../../utils/formatters';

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

  const { settingsSummary, stats, members } = expiringData;
  const providerLabel =
    settingsSummary.provider === 'qr_web'
      ? (session.status === 'connected' ? 'QR Linked (Auto)' : 'QR Not Linked')
      : settingsSummary.provider === 'meta_cloud'
        ? 'Meta Cloud API'
        : settingsSummary.provider === 'webhook'
          ? 'Custom Webhook'
          : 'Manual / Queue';

  return (
    <div>
      {/* KPI Cards */}
      <section className="stats-grid">
        <div className="stat-card warning">
          <div className="stat-info">
            <h3>Expiring (≤ {settingsSummary.expiry_reminder_days} Days)</h3>
            <div className="stat-value">{stats.expiringCount}</div>
            <div className="stat-sub">Eligible for daily reminder</div>
          </div>
          <div className="stat-icon"><Bell size={22} /></div>
        </div>

        <div className="stat-card active">
          <div className="stat-info">
            <h3>Auto-Sent Today</h3>
            <div className="stat-value">{stats.sentToday}</div>
            <div className="stat-sub">{stats.queuedToday} queued / manual</div>
          </div>
          <div className="stat-icon"><CheckCircle size={22} /></div>
        </div>

        <div className="stat-card info">
          <div className="stat-info">
            <h3>Daily Schedule</h3>
            <div className="stat-value">{settingsSummary.reminder_send_time}</div>
            <div className="stat-sub">
              {settingsSummary.auto_send_expiry ? 'Auto-scheduler ON' : 'Auto-scheduler OFF'}
            </div>
          </div>
          <div className="stat-icon"><Clock size={22} /></div>
        </div>

        <div className="stat-card danger">
          <div className="stat-info">
            <h3>Failed Today</h3>
            <div className="stat-value">{stats.failedToday}</div>
            <div className="stat-sub">Mode: {providerLabel}</div>
          </div>
          <div className="stat-icon"><AlertCircle size={22} /></div>
        </div>
      </section>

      {/* Linked WhatsApp One-Time Login Card (Pairing Code OR QR Code) */}
      <div className="panel-card" style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div className="stat-icon" style={{
              background: session.status === 'connected' ? 'var(--success-bg)' : 'var(--primary-light)',
              color: session.status === 'connected' ? 'var(--success)' : 'var(--primary)'
            }}>
              <MessageCircle size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>WhatsApp Linked Device (One-Time Login)</h3>
                {session.status === 'connected' ? (
                  <span className="badge badge-active">
                    <span className="live-dot" /> Connected
                  </span>
                ) : session.status === 'pairing' ? (
                  <span className="badge badge-expiring">Enter Code on Phone</span>
                ) : session.status === 'qr' ? (
                  <span className="badge badge-expiring">Waiting for QR Scan</span>
                ) : session.status === 'connecting' ? (
                  <span className="badge badge-info">Connecting...</span>
                ) : (
                  <span className="badge badge-expired">Not Connected</span>
                )}
              </div>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {session.status === 'connected'
                  ? `Logged in as ${session.connectedName || 'WhatsApp'} (${session.connectedPhone || 'linked'}). Messages & PDF receipts send automatically in the background.`
                  : 'Link once using either your 10-digit WhatsApp Phone Number (fastest) or QR Code. No browser popups ever.'}
              </p>
              {session.lastError && session.status !== 'connected' && (
                <div style={{ fontSize: '0.78rem', color: 'var(--danger)', marginTop: '4px' }}>
                  {session.lastError}
                </div>
              )}
            </div>
          </div>

          {session.status === 'connected' && userRole === 'owner' && (
            <button type="button" onClick={handleDisconnectQr} className="btn btn-soft-danger btn-sm">
              Unlink WhatsApp
            </button>
          )}
        </div>

        {session.status !== 'connected' && (
          <div style={{ marginTop: '16px', borderTop: '1px solid var(--glass-border)', paddingTop: '16px' }}>
            <div className="subtabs-bar" style={{ marginBottom: '14px' }}>
              <button
                type="button"
                className={`subtab-btn ${linkMethod === 'code' ? 'active' : ''}`}
                onClick={() => setLinkMethod('code')}
              >
                <Smartphone size={14} /> Link with Phone Number (Recommended)
              </button>
              <button
                type="button"
                className={`subtab-btn ${linkMethod === 'qr' ? 'active' : ''}`}
                onClick={() => setLinkMethod('qr')}
              >
                <QrCode size={14} /> Scan QR Code
              </button>
            </div>

            {linkMethod === 'code' ? (
              <div style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--glass-border)', borderRadius: '12px', padding: '16px' }}>
                <form onSubmit={handleRequestPairCode} className="toolbar-row" style={{ marginBottom: session.pairingCode ? '16px' : 0 }}>
                  <input
                    type="tel"
                    required
                    value={pairPhone}
                    onChange={(e) => setPairPhone(e.target.value)}
                    placeholder="Enter your WhatsApp mobile number (e.g. 9876543210)"
                    style={{ flex: 1, minWidth: '240px' }}
                  />
                  <button type="submit" disabled={requestingCode} className="btn btn-success btn-sm">
                    <Smartphone size={15} /> {requestingCode ? 'Generating...' : 'Get 8-Digit Code'}
                  </button>
                  <button type="button" onClick={() => handleConnectQr(true)} className="btn btn-secondary btn-sm">
                    <RefreshCw size={14} /> Reset
                  </button>
                </form>

                {session.pairingCode && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                    <div style={{
                      background: 'var(--bg-secondary)',
                      border: '2px solid var(--primary)',
                      borderRadius: '10px',
                      padding: '12px 22px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '12px'
                    }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '1.75rem', fontWeight: 800, letterSpacing: '0.15em', color: 'var(--primary)' }}>
                        {session.pairingCode}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        title="Copy Pairing Code"
                        onClick={() => {
                          navigator.clipboard?.writeText(session.pairingCode.replace('-', ''));
                          notify('success', 'Pairing code copied');
                        }}
                      >
                        <Copy size={16} />
                      </button>
                    </div>
                    <ol style={{ paddingLeft: '18px', fontSize: '0.84rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <li>Open <strong>WhatsApp</strong> on phone <strong>{session.pairingPhone}</strong>.</li>
                      <li>Go to <strong>Menu (⋮) / Settings → Linked Devices → Link a Device</strong>.</li>
                      <li>Tap <strong>&ldquo;Link with phone number instead&rdquo;</strong> at the bottom.</li>
                      <li>Type <strong>{session.pairingCode}</strong> — it connects in seconds!</li>
                    </ol>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--glass-border)', borderRadius: '12px', padding: '16px' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: session.qrDataUrl ? '14px' : 0 }}>
                  <button type="button" onClick={() => handleConnectQr(true)} disabled={connectingQr} className="btn btn-success btn-sm">
                    <QrCode size={15} /> {connectingQr ? 'Generating QR...' : session.qrDataUrl ? 'Generate Fresh QR' : 'Show QR Code'}
                  </button>
                  <button type="button" onClick={fetchSessionStatus} className="btn btn-secondary btn-sm">
                    <RefreshCw size={14} /> Refresh Status
                  </button>
                </div>

                {session.status === 'qr' && session.qrDataUrl && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
                    <div style={{ background: '#ffffff', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                      <img src={session.qrDataUrl} alt="WhatsApp Login QR Code" style={{ width: '210px', height: '210px', display: 'block' }} />
                    </div>
                    <ol style={{ paddingLeft: '18px', fontSize: '0.86rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <li>Open <strong>WhatsApp</strong> on your phone.</li>
                      <li>Tap <strong>Menu (⋮) / Settings → Linked Devices → Link a Device</strong>.</li>
                      <li>Point your phone camera at this QR code.</li>
                      <li>Wait 2–3 seconds — status flips to <strong>Connected</strong> automatically!</li>
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="subtabs-bar">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'reminders' ? 'active' : ''}`}
          onClick={() => setSubTab('reminders')}
        >
          <Bell size={15} /> Expiry Reminders ({members.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'logs' ? 'active' : ''}`}
          onClick={() => setSubTab('logs')}
        >
          <FileText size={15} /> Message &amp; PDF Logs
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'settings' ? 'active' : ''}`}
          onClick={() => setSubTab('settings')}
        >
          <Settings size={15} /> WhatsApp Settings
        </button>
      </div>

      {/* EXPIRY REMINDERS TAB */}
      {subTab === 'reminders' && (
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>Daily {settingsSummary.reminder_send_time} Expiry Reminders ({settingsSummary.expiry_reminder_days}-Day Window)</h3>
              <p>
                Automatically reminds active members every day at {settingsSummary.reminder_send_time} for {settingsSummary.expiry_reminder_days} days before expiry.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" onClick={fetchExpiring} className="btn btn-secondary btn-sm">
                <RefreshCw size={14} /> Refresh
              </button>
              <button type="button" onClick={handleRunBatchNow} className="btn btn-success btn-sm" disabled={runningBatch}>
                <Send size={14} /> {runningBatch ? 'Sending...' : `Run ${settingsSummary.reminder_send_time} Reminders Now`}
              </button>
            </div>
          </div>

          {settingsSummary.provider === 'qr_web' && session.status !== 'connected' && (
            <div className="alert alert-warning" style={{ marginBottom: '16px' }}>
              <AlertCircle size={18} />
              <span>
                Click <strong>Connect WhatsApp (Scan QR)</strong> above and scan once with your phone. Once linked, all daily 12:00 PM reminders and PDF receipts send automatically without opening any browser tab.
              </span>
            </div>
          )}

          <div className="table-wrapper">
            {members.length === 0 ? (
              <div className="empty-state">
                <CheckCircle size={40} className="empty-state-icon" />
                <p>No active members are expiring within the next {settingsSummary.expiry_reminder_days} days.</p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Plan &amp; Expiry</th>
                    <th>Days Left</th>
                    <th>Today&apos;s Status</th>
                    <th>Total Sent</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="member-name">{m.full_name}</div>
                        {m.member_code && <span className="login-id-pill">{m.member_code}</span>}
                      </td>
                      <td className="tabular-nums">{m.phone}</td>
                      <td>
                        <div style={{ textTransform: 'capitalize', fontWeight: 600 }}>{m.membership_type}</div>
                        <div className="member-sub">{formatDate(m.expiry_date)}</div>
                      </td>
                      <td>
                        <span className="badge badge-expiring">
                          {formatDaysLeftLabel(Number(m.days_left))}
                        </span>
                      </td>
                      <td>
                        {m.today_status === 'sent' ? (
                          <span className="badge badge-active">Sent Today</span>
                        ) : m.today_status === 'queued_manual' ? (
                          <span className="badge badge-inactive">Queued Today</span>
                        ) : m.today_status === 'failed' ? (
                          <span className="badge badge-expired">Failed</span>
                        ) : (
                          <span className="badge badge-neutral">Pending</span>
                        )}
                      </td>
                      <td className="tabular-nums" style={{ fontWeight: 600 }}>{m.total_reminders_sent || 0}</td>
                      <td>
                        <div className="actions-cell">
                          <button
                            type="button"
                            onClick={() => handleSendSingle(m)}
                            disabled={sendingMemberId === m.id}
                            className="btn btn-soft-success btn-sm"
                            title="Send WhatsApp Reminder"
                          >
                            <MessageCircle size={14} /> {sendingMemberId === m.id ? '...' : 'Send'}
                          </button>
                          {m.wa_link && (
                            <a
                              href={m.wa_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-icon"
                              title="Open WhatsApp Web Directly"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* MESSAGE LOGS TAB */}
      {subTab === 'logs' && (
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>WhatsApp Delivery &amp; PDF Receipt Logs</h3>
              <p>Complete history of daily expiry reminders and payment PDF receipts</p>
            </div>
            <button type="button" onClick={fetchLogs} className="btn btn-secondary btn-sm">
              <RefreshCw size={14} /> Refresh Logs
            </button>
          </div>
          <div className="table-wrapper">
            {logs.length === 0 ? (
              <div className="empty-state">
                <MessageCircle size={40} className="empty-state-icon" />
                <p>No WhatsApp messages logged yet.</p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Type</th>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Attachment / Details</th>
                    <th>Open</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="tabular-nums" style={{ fontSize: '0.8rem' }}>
                        {formatDate(l.created_at)}<br />
                        <span className="member-sub">{formatTime(l.created_at)}</span>
                      </td>
                      <td>
                        <span className={`badge ${l.message_type === 'payment_receipt' ? 'badge-info' : l.message_type === 'expiry_reminder' ? 'badge-expiring' : 'badge-neutral'}`}>
                          {l.message_type.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{l.full_name || '-'}</td>
                      <td className="tabular-nums">{l.phone}</td>
                      <td>
                        <span className={`badge ${l.status === 'sent' ? 'badge-active' : l.status === 'queued_manual' ? 'badge-inactive' : 'badge-expired'}`}>
                          {l.status === 'queued_manual' ? 'Queued' : l.status}
                        </span>
                      </td>
                      <td className="member-sub" style={{ maxWidth: '280px' }}>
                        {l.pdf_filename && <div style={{ color: 'var(--primary)', fontWeight: 600 }}>PDF: {l.pdf_filename}</div>}
                        {l.error_message ? (
                          <span style={{ color: 'var(--danger)' }}>{l.error_message}</span>
                        ) : (
                          <span>{String(l.message_body || '').slice(0, 90)}...</span>
                        )}
                      </td>
                      <td>
                        {l.wa_link && (
                          <a
                            href={l.wa_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-icon"
                            title="Open in WhatsApp"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS TAB */}
      {subTab === 'settings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <form onSubmit={handleSaveSettings} className="panel-card">
            <div className="section-header">
              <div>
                <h3>WhatsApp Automation Configuration</h3>
                <p>Configure daily 12:00 PM expiry reminders and automatic PDF receipt delivery</p>
              </div>
              {userRole !== 'owner' && <span className="badge badge-neutral">Owner Only</span>}
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label>Gym Name (PDF &amp; WhatsApp)</label>
                <input
                  type="text"
                  disabled={userRole !== 'owner'}
                  value={settings.gym_name}
                  onChange={(e) => setSettings((s) => ({ ...s, gym_name: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label>Default Country Code</label>
                <input
                  type="text"
                  disabled={userRole !== 'owner'}
                  value={settings.default_country_code}
                  onChange={(e) => setSettings((s) => ({ ...s, default_country_code: e.target.value }))}
                  placeholder="91"
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label>Reminder Window (Days Before Expiry)</label>
                <input
                  type="number"
                  min="1"
                  max="30"
                  disabled={userRole !== 'owner'}
                  value={settings.expiry_reminder_days}
                  onChange={(e) => setSettings((s) => ({ ...s, expiry_reminder_days: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label>Daily Auto-Send Time (24h HH:MM)</label>
                <input
                  type="time"
                  disabled={userRole !== 'owner'}
                  value={settings.reminder_send_time}
                  onChange={(e) => setSettings((s) => ({ ...s, reminder_send_time: e.target.value }))}
                />
              </div>
            </div>

            <div className="info-box" style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  disabled={userRole !== 'owner'}
                  checked={settings.auto_send_expiry}
                  onChange={(e) => setSettings((s) => ({ ...s, auto_send_expiry: e.target.checked }))}
                />
                <span>Enable daily automatic expiry reminders</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  disabled={userRole !== 'owner'}
                  checked={settings.auto_send_receipt}
                  onChange={(e) => setSettings((s) => ({ ...s, auto_send_receipt: e.target.checked }))}
                />
                <span>Auto-send PDF receipt on WhatsApp after every payment</span>
              </label>
            </div>

            <div className="form-group">
              <label>WhatsApp Delivery Provider</label>
              <select
                disabled={userRole !== 'owner'}
                value={settings.provider}
                onChange={(e) => setSettings((s) => ({ ...s, provider: e.target.value }))}
              >
                <option value="qr_web">Linked WhatsApp QR (Scan Once — Auto Background Send + PDF)</option>
                <option value="meta_cloud">Meta WhatsApp Business Cloud API (Official Auto + PDF)</option>
                <option value="webhook">Custom Webhook Gateway (WATI / Evolution API / UltraMsg / n8n)</option>
                <option value="manual">Manual / Queue Mode (Log Only)</option>
              </select>
            </div>

            {settings.provider === 'meta_cloud' && (
              <div className="info-box" style={{ marginBottom: '16px' }}>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Meta Phone Number ID</label>
                    <input
                      type="text"
                      disabled={userRole !== 'owner'}
                      value={settings.meta_phone_number_id}
                      onChange={(e) => setSettings((s) => ({ ...s, meta_phone_number_id: e.target.value }))}
                      placeholder="e.g. 123456789012345"
                    />
                  </div>
                  <div className="form-group">
                    <label>API Version</label>
                    <input
                      type="text"
                      disabled={userRole !== 'owner'}
                      value={settings.meta_api_version}
                      onChange={(e) => setSettings((s) => ({ ...s, meta_api_version: e.target.value }))}
                      placeholder="v21.0"
                    />
                  </div>
                </div>
                <div className="form-group" style={{ marginTop: '12px' }}>
                  <label>Permanent Access Token</label>
                  <input
                    type="password"
                    disabled={userRole !== 'owner'}
                    value={settings.meta_access_token}
                    onChange={(e) => setSettings((s) => ({ ...s, meta_access_token: e.target.value }))}
                    placeholder="EAA..."
                  />
                </div>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Expiry Template Name (Optional)</label>
                    <input
                      type="text"
                      disabled={userRole !== 'owner'}
                      value={settings.meta_expiry_template}
                      onChange={(e) => setSettings((s) => ({ ...s, meta_expiry_template: e.target.value }))}
                      placeholder="Leave blank for direct text"
                    />
                  </div>
                  <div className="form-group">
                    <label>Receipt Template Name (Optional)</label>
                    <input
                      type="text"
                      disabled={userRole !== 'owner'}
                      value={settings.meta_receipt_template}
                      onChange={(e) => setSettings((s) => ({ ...s, meta_receipt_template: e.target.value }))}
                      placeholder="Leave blank for PDF caption"
                    />
                  </div>
                </div>
              </div>
            )}

            {settings.provider === 'webhook' && (
              <div className="info-box" style={{ marginBottom: '16px' }}>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Webhook POST URL</label>
                    <input
                      type="url"
                      disabled={userRole !== 'owner'}
                      value={settings.webhook_url}
                      onChange={(e) => setSettings((s) => ({ ...s, webhook_url: e.target.value }))}
                      placeholder="https://your-gateway/send"
                    />
                  </div>
                  <div className="form-group">
                    <label>Bearer Token (Optional)</label>
                    <input
                      type="password"
                      disabled={userRole !== 'owner'}
                      value={settings.webhook_token}
                      onChange={(e) => setSettings((s) => ({ ...s, webhook_token: e.target.value }))}
                    />
                  </div>
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                  Receives JSON: <code>{`{ to, message, message_type, filename, pdf_base64, meta }`}</code>
                </div>
              </div>
            )}

            <div className="form-group">
              <label>Expiry Reminder Message Template</label>
              <textarea
                rows={3}
                disabled={userRole !== 'owner'}
                value={settings.expiry_message_template}
                onChange={(e) => setSettings((s) => ({ ...s, expiry_message_template: e.target.value }))}
              />
              <div className="member-sub" style={{ marginTop: '4px' }}>
                Variables: <code>{'{name}'}</code>, <code>{'{gym_name}'}</code>, <code>{'{plan}'}</code>, <code>{'{expiry_date}'}</code>, <code>{'{days_left}'}</code>
              </div>
            </div>

            <div className="form-group">
              <label>Payment Receipt Message Template</label>
              <textarea
                rows={3}
                disabled={userRole !== 'owner'}
                value={settings.receipt_message_template}
                onChange={(e) => setSettings((s) => ({ ...s, receipt_message_template: e.target.value }))}
              />
              <div className="member-sub" style={{ marginTop: '4px' }}>
                Variables: <code>{'{name}'}</code>, <code>{'{gym_name}'}</code>, <code>{'{receipt_no}'}</code>, <code>{'{plan}'}</code>, <code>{'{amount_paid}'}</code>, <code>{'{balance_due}'}</code>, <code>{'{payment_date}'}</code>
              </div>
            </div>

            {userRole === 'owner' && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={savingSettings}>
                  {savingSettings ? 'Saving...' : 'Save WhatsApp Settings'}
                </button>
              </div>
            )}
          </form>

          {userRole === 'owner' && (
            <div className="panel-card">
              <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '10px' }}>Send Test WhatsApp Message</h3>
              <form onSubmit={handleSendTest} className="toolbar-row" style={{ marginBottom: 0 }}>
                <input
                  type="tel"
                  required
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="Enter 10-digit WhatsApp number (e.g. 9876543210)"
                  style={{ flex: 1, minWidth: '240px' }}
                />
                <button type="submit" className="btn btn-success">
                  <MessageCircle size={15} /> Send Test
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
