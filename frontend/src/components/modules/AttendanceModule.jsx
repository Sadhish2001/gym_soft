import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  Users,
  CheckSquare,
  LogOut,
  Search,
  Download,
  BarChart3,
  ListChecks,
  Activity,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Fingerprint,
  Copy,
  Upload,
  Plus,
  Trash2,
  KeyRound,
  X
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatTime,
  formatDuration,
  getInitials,
  todayDateInput,
  downloadCsvWithAuth,
  getMemberDisplayStatus,
  formatDaysLeftLabel
} from '../../utils/formatters';

export default function AttendanceModule({
  token,
  API_URL,
  userRole,
  members = [],
  notify,
  onGlobalRefresh
}) {
  const [subTab, setSubTab] = useState('live'); // 'live' | 'logs' | 'report' | 'biometric'
  const [summary, setSummary] = useState({
    currentlyInside: 0,
    totalCheckinsToday: 0,
    uniqueMembersToday: 0,
    avgDurationMinutesToday: 0,
    peakHourToday: null,
    activeMembers: 0,
    attendanceRateToday: 0,
    totalThisMonth: 0
  });
  const [activeFloor, setActiveFloor] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logsPagination, setLogsPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [report, setReport] = useState([]);
  const [reportPagination, setReportPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1 });

  // Biometric state
  const [devices, setDevices] = useState([]);
  const [bioLogs, setBioLogs] = useState([]);
  const [simBioId, setSimBioId] = useState('');
  const [simMode, setSimMode] = useState('auto');
  const [simulating, setSimulating] = useState(false);
  const [importRows, setImportRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [isAddDeviceOpen, setIsAddDeviceOpen] = useState(false);
  const [deviceForm, setDeviceForm] = useState({ device_name: '', serial_number: '', location: '' });

  // Filters
  const [deskQuery, setDeskQuery] = useState('');
  const [deskNotes, setDeskNotes] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const [logFrom, setLogFrom] = useState(todayDateInput());
  const [logTo, setLogTo] = useState(todayDateInput());
  const [logPage, setLogPage] = useState(1);

  const [reportSearch, setReportSearch] = useState('');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportPage, setReportPage] = useState(1);

  const [loading, setLoading] = useState(false);

  const webhookUrl = `${API_URL}/attendance/biometric/punch`;

  const fetchSummaryAndActive = useCallback(async () => {
    try {
      const [sumRes, actRes] = await Promise.all([
        fetch(`${API_URL}/attendance/summary`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/attendance/active`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (sumRes.ok) setSummary(await sumRes.json());
      if (actRes.ok) setActiveFloor(await actRes.json());
    } catch (err) {
      console.error('Attendance summary error:', err);
    }
  }, [API_URL, token]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(logPage),
        limit: '20'
      });
      if (logSearch) params.set('search', logSearch);
      if (logStatus) params.set('status', logStatus);
      if (logFrom) params.set('from', logFrom);
      if (logTo) params.set('to', logTo);

      const res = await fetch(`${API_URL}/attendance/logs?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setLogsPagination(data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });
      }
    } catch (err) {
      console.error('Attendance logs error:', err);
    } finally {
      setLoading(false);
    }
  }, [API_URL, token, logPage, logSearch, logStatus, logFrom, logTo]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(reportPage),
        limit: '25'
      });
      if (reportSearch) params.set('search', reportSearch);
      if (reportFrom) params.set('from', reportFrom);
      if (reportTo) params.set('to', reportTo);

      const res = await fetch(`${API_URL}/attendance/report?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setReport(data.report || []);
        setReportPagination(data.pagination || { total: 0, page: 1, limit: 25, totalPages: 1 });
      }
    } catch (err) {
      console.error('Attendance report error:', err);
    } finally {
      setLoading(false);
    }
  }, [API_URL, token, reportPage, reportSearch, reportFrom, reportTo]);

  const fetchBiometricData = useCallback(async () => {
    try {
      const [devRes, logRes] = await Promise.all([
        fetch(`${API_URL}/attendance/biometric/devices`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/attendance/biometric/logs?limit=50`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (devRes.ok) setDevices(await devRes.json());
      if (logRes.ok) setBioLogs(await logRes.json());
    } catch (err) {
      console.error('Biometric data fetch error:', err);
    }
  }, [API_URL, token]);

  useEffect(() => {
    fetchSummaryAndActive();
  }, [fetchSummaryAndActive]);

  useEffect(() => {
    if (subTab === 'logs') fetchLogs();
    if (subTab === 'report') fetchReport();
    if (subTab === 'biometric') fetchBiometricData();
  }, [subTab, fetchLogs, fetchReport, fetchBiometricData]);

  const refreshAll = () => {
    fetchSummaryAndActive();
    if (subTab === 'logs') fetchLogs();
    if (subTab === 'report') fetchReport();
    if (subTab === 'biometric') fetchBiometricData();
    if (onGlobalRefresh) onGlobalRefresh();
  };

  const handleCheckIn = async (memberId, notes = '') => {
    try {
      const res = await fetch(`${API_URL}/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ member_id: memberId, notes: notes || undefined })
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', data.message || 'Checked in successfully!');
        setDeskQuery('');
        setDeskNotes('');
        refreshAll();
      } else {
        notify('danger', data.message || 'Check-in failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleDeskSubmit = async (e) => {
    e.preventDefault();
    if (!deskQuery.trim()) return;
    try {
      const res = await fetch(`${API_URL}/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: deskQuery.trim(), notes: deskNotes || undefined })
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', data.message || 'Checked in!');
        setDeskQuery('');
        setDeskNotes('');
        refreshAll();
      } else {
        notify('danger', data.message || 'Could not check in member');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleCheckOut = async ({ checkin_id, member_id }) => {
    try {
      const res = await fetch(`${API_URL}/attendance/check-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ checkin_id, member_id })
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', `${data.message} (${formatDuration(data.duration_minutes)})`);
        refreshAll();
      } else {
        notify('danger', data.message || 'Check-out failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleBulkCheckout = async () => {
    if (!window.confirm(`Check out all ${activeFloor.length} member(s) currently inside?`)) return;
    try {
      const res = await fetch(`${API_URL}/attendance/bulk-checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', data.message);
        refreshAll();
      } else {
        notify('danger', data.message || 'Bulk check-out failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleExportLogs = async () => {
    try {
      const params = new URLSearchParams();
      if (logSearch) params.set('search', logSearch);
      if (logStatus) params.set('status', logStatus);
      if (logFrom) params.set('from', logFrom);
      if (logTo) params.set('to', logTo);
      await downloadCsvWithAuth(
        `${API_URL}/attendance/export?${params.toString()}`,
        token,
        `attendance_logs_${todayDateInput()}.csv`
      );
      notify('success', 'Attendance CSV downloaded');
    } catch {
      notify('danger', 'Failed to export attendance CSV');
    }
  };

  // --- Biometric Handlers ---
  const copyText = (text, label) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      notify('success', `${label} copied to clipboard`);
    }
  };

  const handleSimulatePunch = async (e) => {
    e.preventDefault();
    if (!simBioId.trim()) return;
    setSimulating(true);
    try {
      const res = await fetch(`${API_URL}/attendance/biometric/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ biometric_id: simBioId.trim(), punch_type: simMode })
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', data.message || 'Biometric scan processed!');
      } else {
        notify('danger', data.message || 'Biometric scan failed');
      }
      refreshAll();
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setSimulating(false);
    }
  };

  const handleFileParse = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const parsed = [];
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        // Skip header row
        if (i === 0 && /biometric|user|enroll|pin|time|date/i.test(line)) continue;
        // Support comma, tab, or semicolon separated biometric exports (ZKTeco/eSSL/CSV)
        const parts = line.split(/[,\t;]/).map((p) => p.replace(/^"|"$/g, '').trim());
        if (parts.length >= 2 && parts[0] && parts[1]) {
          parsed.push({
            biometric_id: parts[0],
            punch_time: parts[1],
            punch_type: parts[2] || 'auto'
          });
        }
      }
      setImportRows(parsed);
      if (parsed.length === 0) {
        notify('warning', 'No valid punch rows found. Expected format: biometric_id, punch_time [, in|out|auto]');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportSubmit = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch(`${API_URL}/attendance/biometric/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ punches: importRows })
      });
      const data = await res.json();
      if (res.ok) {
        const s = data.summary || {};
        notify(
          'success',
          `Imported ${s.total || 0}: ${s.checked_in || 0} IN, ${s.checked_out || 0} OUT, ${s.duplicates || 0} dup, ${s.unmatched || 0} unmatched`
        );
        setImportRows([]);
        refreshAll();
      } else {
        notify('danger', data.message || 'Import failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setImporting(false);
    }
  };

  const handleAddDevice = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_URL}/attendance/biometric/devices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(deviceForm)
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', 'Biometric device added');
        setIsAddDeviceOpen(false);
        setDeviceForm({ device_name: '', serial_number: '', location: '' });
        fetchBiometricData();
      } else {
        notify('danger', data.message || 'Failed to add device');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleRegenerateKey = async (id) => {
    if (!window.confirm('Regenerate API key? Your biometric machine/bridge will need the new key.')) return;
    try {
      const res = await fetch(`${API_URL}/attendance/biometric/devices/${id}/regenerate-key`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        notify('success', 'Device API key regenerated');
        fetchBiometricData();
      }
    } catch {
      notify('danger', 'Failed to regenerate key');
    }
  };

  const handleDeleteDevice = async (id) => {
    if (!window.confirm('Remove this biometric device configuration?')) return;
    try {
      const res = await fetch(`${API_URL}/attendance/biometric/devices/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        notify('success', 'Device removed');
        fetchBiometricData();
      }
    } catch {
      notify('danger', 'Failed to delete device');
    }
  };

  const trimmed = deskQuery.trim().toLowerCase();
  const deskMatches = trimmed
    ? members
        .filter(
          (m) =>
            m.full_name?.toLowerCase().includes(trimmed) ||
            m.phone?.toLowerCase().includes(trimmed) ||
            m.login_id?.toLowerCase().includes(trimmed) ||
            m.biometric_id?.toLowerCase().includes(trimmed)
        )
        .slice(0, 7)
    : [];

  const formatHour = (h) => {
    if (h === null || h === undefined) return '-';
    const period = h >= 12 ? 'PM' : 'AM';
    const hr = h % 12 || 12;
    return `${hr}:00 ${period}`;
  };

  const bioBadgeClass = (status) => {
    if (status === 'checked_in' || status === 'checked_out') return 'badge-active';
    if (status === 'ignored_duplicate') return 'badge-warning badge-inactive';
    return 'badge-expired';
  };

  return (
    <div>
      {/* KPI Cards */}
      <section className="stats-grid">
        <div className="stat-card active">
          <div className="stat-info">
            <h3>Currently Inside</h3>
            <div className="stat-value">{summary.currentlyInside}</div>
            <div className="stat-sub">Live floor count</div>
          </div>
          <div className="stat-icon"><Activity size={22} /></div>
        </div>

        <div className="stat-card">
          <div className="stat-info">
            <h3>Check-ins Today</h3>
            <div className="stat-value">{summary.totalCheckinsToday}</div>
            <div className="stat-sub">{summary.uniqueMembersToday} unique members</div>
          </div>
          <div className="stat-icon"><CheckSquare size={22} /></div>
        </div>

        <div className="stat-card accent">
          <div className="stat-info">
            <h3>Attendance Rate</h3>
            <div className="stat-value">{summary.attendanceRateToday}%</div>
            <div className="stat-sub">of {summary.activeMembers} active members</div>
          </div>
          <div className="stat-icon"><Users size={22} /></div>
        </div>

        <div className="stat-card info">
          <div className="stat-info">
            <h3>Avg Workout Time</h3>
            <div className="stat-value">{formatDuration(summary.avgDurationMinutesToday)}</div>
            <div className="stat-sub">Peak hour: {formatHour(summary.peakHourToday)}</div>
          </div>
          <div className="stat-icon"><Clock size={22} /></div>
        </div>
      </section>

      {/* Quick Front-Desk Check-in Form */}
      {subTab !== 'biometric' && (
        <div className="quick-checkin-card">
          <form onSubmit={handleDeskSubmit}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>Quick Attendance Desk (Manual Override)</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Enter Biometric ID, Member ID, or phone to manually mark attendance if needed.
                </p>
              </div>
              <button type="button" onClick={refreshAll} className="btn btn-secondary btn-sm">
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
            <div className="toolbar-row" style={{ marginBottom: 0 }}>
              <div className="search-input-wrapper" style={{ flex: 2 }}>
                <Search size={17} className="search-icon" />
                <input
                  type="text"
                  placeholder="Search Biometric ID, Member ID, name, or phone..."
                  value={deskQuery}
                  onChange={(e) => setDeskQuery(e.target.value)}
                  style={{ background: '#ffffff' }}
                />
              </div>
              <input
                type="text"
                placeholder="Optional note (e.g. Morning batch)"
                value={deskNotes}
                onChange={(e) => setDeskNotes(e.target.value)}
                style={{ flex: 1, minWidth: '180px', background: '#ffffff' }}
              />
              <button type="submit" className="btn btn-primary">
                <CheckSquare size={16} /> Check In
              </button>
            </div>
          </form>

          {trimmed && (
            <div className="quick-results-dropdown">
              {deskMatches.length === 0 ? (
                <div style={{ padding: '14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No member found matching &ldquo;{deskQuery}&rdquo;
                </div>
              ) : (
                deskMatches.map((m) => (
                  <div key={m.id} className="quick-result-item">
                    <div className="member-profile-cell">
                      <div className="member-initials">{getInitials(m.full_name)}</div>
                      <div>
                        <div className="member-name">
                          {m.full_name} {m.login_id && <span className="login-id-pill">{m.login_id}</span>}
                          {m.biometric_id && (
                            <span className="badge badge-active" style={{ marginLeft: '6px', padding: '1px 6px', fontSize: '0.68rem' }}>
                              BIO: {m.biometric_id}
                            </span>
                          )}
                        </div>
                        <div className="member-sub">
                          {m.phone} • Exp: {formatDate(m.expiry_date)} •{' '}
                          {(() => {
                            const ds = getMemberDisplayStatus(m);
                            return (
                              <span style={{
                                color: ds.key === 'active' ? 'var(--success)' : ds.key === 'expiring' ? 'var(--warning)' : 'var(--danger)',
                                fontWeight: 600
                              }}>
                                {ds.key === 'expiring' ? `${ds.label} (${formatDaysLeftLabel(ds.daysLeft)})` : ds.label}
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                    {m.is_checked_in ? (
                      <button
                        type="button"
                        onClick={() => handleCheckOut({ member_id: m.id })}
                        className="btn btn-soft-danger btn-sm"
                      >
                        <LogOut size={14} /> Check Out
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCheckIn(m.id, deskNotes)}
                        className="btn btn-soft-success btn-sm"
                        disabled={m.status !== 'active'}
                      >
                        <CheckSquare size={14} /> Check In
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="subtabs-bar">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'live' ? 'active' : ''}`}
          onClick={() => setSubTab('live')}
        >
          <Activity size={15} /> Live Inside ({activeFloor.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'logs' ? 'active' : ''}`}
          onClick={() => setSubTab('logs')}
        >
          <ListChecks size={15} /> Attendance Log
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'report' ? 'active' : ''}`}
          onClick={() => setSubTab('report')}
        >
          <BarChart3 size={15} /> Member Report
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'biometric' ? 'active' : ''}`}
          onClick={() => setSubTab('biometric')}
        >
          <Fingerprint size={15} /> Biometric Sync
        </button>
      </div>

      {/* LIVE FLOOR BOARD */}
      {subTab === 'live' && (
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>Members Currently Inside the Gym</h3>
              <p>Track active workout sessions and record check-outs</p>
            </div>
            {activeFloor.length > 0 && (
              <button type="button" onClick={handleBulkCheckout} className="btn btn-soft-danger btn-sm">
                <LogOut size={15} /> End-of-Day: Check Out All ({activeFloor.length})
              </button>
            )}
          </div>

          {activeFloor.length === 0 ? (
            <div className="empty-state">
              <Clock size={42} className="empty-state-icon" />
              <p>No members are currently checked in.</p>
            </div>
          ) : (
            <div className="live-grid">
              {activeFloor.map((row) => (
                <div key={row.checkin_id} className="live-member-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div className="member-profile-cell">
                      <div className="member-initials">{getInitials(row.full_name)}</div>
                      <div>
                        <div className="member-name">{row.full_name}</div>
                        <div className="member-sub">
                          {row.login_id && <span className="login-id-pill">{row.login_id}</span>}
                          {row.source === 'biometric' && (
                            <span className="badge badge-info" style={{ marginLeft: '4px', padding: '1px 5px', fontSize: '0.65rem' }}>
                              BIO
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="badge badge-inside">
                      <span className="live-dot" /> {formatDuration(row.elapsed_minutes)}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                    <span>In: <strong>{formatTime(row.check_in_time)}</strong></span>
                    <span style={{ textTransform: 'capitalize' }}>{row.membership_type}</span>
                    {Number(row.pending_balance) > 0 && (
                      <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                        Due {formatCurrency(row.pending_balance)}
                      </span>
                    )}
                  </div>

                  {row.notes && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', background: '#f8fafc', padding: '6px 8px', borderRadius: '6px' }}>
                      {row.notes}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleCheckOut({ checkin_id: row.checkin_id })}
                    className="btn btn-soft-danger btn-sm"
                    style={{ width: '100%' }}
                  >
                    <LogOut size={14} /> Check Out
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ATTENDANCE LOG */}
      {subTab === 'logs' && (
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>Attendance History Log</h3>
              <p>Includes biometric auto-calculated scans, CSV imports, and manual entries</p>
            </div>
            <button type="button" onClick={handleExportLogs} className="btn btn-secondary btn-sm">
              <Download size={15} /> Export CSV
            </button>
          </div>

          <div className="toolbar-row">
            <div className="search-input-wrapper">
              <Search size={17} className="search-icon" />
              <input
                type="text"
                placeholder="Search member name, Member ID, Biometric ID, or phone..."
                value={logSearch}
                onChange={(e) => { setLogSearch(e.target.value); setLogPage(1); }}
              />
            </div>
            <input
              type="date"
              className="date-filter"
              value={logFrom}
              onChange={(e) => { setLogFrom(e.target.value); setLogPage(1); }}
            />
            <input
              type="date"
              className="date-filter"
              value={logTo}
              onChange={(e) => { setLogTo(e.target.value); setLogPage(1); }}
            />
            <select
              className="filter-select"
              value={logStatus}
              onChange={(e) => { setLogStatus(e.target.value); setLogPage(1); }}
            >
              <option value="">All Status</option>
              <option value="inside">Inside Now</option>
              <option value="completed">Completed</option>
            </select>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setLogFrom(''); setLogTo(''); setLogSearch(''); setLogStatus(''); setLogPage(1); }}
            >
              Clear Dates
            </button>
          </div>

          <div className="table-wrapper">
            {loading ? (
              <div className="empty-state">Loading attendance records...</div>
            ) : logs.length === 0 ? (
              <div className="empty-state">
                <ListChecks size={40} className="empty-state-icon" />
                <p>No attendance logs found for the selected filters.</p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Date</th>
                    <th>Check In</th>
                    <th>Check Out</th>
                    <th>Duration</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => {
                    const isInside = !l.check_out_time;
                    return (
                      <tr key={l.id}>
                        <td>
                          <div className="member-name">{l.full_name}</div>
                          <div className="member-sub">
                            {l.login_id && <span className="login-id-pill">{l.login_id}</span>}{' '}
                            {l.biometric_id ? `BIO: ${l.biometric_id}` : l.phone}
                          </div>
                        </td>
                        <td>{formatDate(l.check_in_time)}</td>
                        <td className="tabular-nums">{formatTime(l.check_in_time)}</td>
                        <td className="tabular-nums">{isInside ? '-' : formatTime(l.check_out_time)}</td>
                        <td className="tabular-nums" style={{ fontWeight: 600 }}>{formatDuration(l.duration_minutes)}</td>
                        <td>
                          <span className={`badge ${l.source === 'biometric' ? 'badge-info' : l.source === 'import' ? 'badge-accent' : 'badge-neutral'}`}>
                            {l.source || 'manual'}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${isInside ? 'badge-inside' : 'badge-completed'}`}>
                            {isInside ? 'Inside' : 'Completed'}
                          </span>
                        </td>
                        <td>
                          {isInside ? (
                            <button
                              type="button"
                              onClick={() => handleCheckOut({ checkin_id: l.id })}
                              className="btn btn-soft-danger btn-sm"
                            >
                              <LogOut size={13} /> Out
                            </button>
                          ) : (
                            <span className="member-sub">{l.notes || '-'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {logsPagination.total > 0 && (
            <div className="pagination-bar">
              <div>Total records: <strong>{logsPagination.total}</strong></div>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={logsPagination.page <= 1}
                  onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={15} /> Prev
                </button>
                <span style={{ padding: '0 8px', fontWeight: 600 }}>
                  Page {logsPagination.page} / {logsPagination.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={logsPagination.page >= logsPagination.totalPages}
                  onClick={() => setLogPage((p) => Math.min(logsPagination.totalPages, p + 1))}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MEMBER-WISE ATTENDANCE REPORT */}
      {subTab === 'report' && (
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>Member-Wise Attendance Report</h3>
              <p>Automatically aggregated visit totals and average duration across all 100+ members</p>
            </div>
          </div>

          <div className="toolbar-row">
            <div className="search-input-wrapper">
              <Search size={17} className="search-icon" />
              <input
                type="text"
                placeholder="Search member name, ID, or phone..."
                value={reportSearch}
                onChange={(e) => { setReportSearch(e.target.value); setReportPage(1); }}
              />
            </div>
            <input
              type="date"
              className="date-filter"
              value={reportFrom}
              onChange={(e) => { setReportFrom(e.target.value); setReportPage(1); }}
            />
            <input
              type="date"
              className="date-filter"
              value={reportTo}
              onChange={(e) => { setReportTo(e.target.value); setReportPage(1); }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setReportFrom(''); setReportTo(''); setReportSearch(''); setReportPage(1); }}
            >
              All Time
            </button>
          </div>

          <div className="table-wrapper">
            {loading ? (
              <div className="empty-state">Loading member attendance report...</div>
            ) : report.length === 0 ? (
              <div className="empty-state">
                <BarChart3 size={40} className="empty-state-icon" />
                <p>No members found.</p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Plan</th>
                    <th>Days Attended</th>
                    <th>Total Visits</th>
                    <th>Avg Session</th>
                    <th>Last Check-In</th>
                    <th>Status</th>
                    <th>Quick Action</th>
                  </tr>
                </thead>
                <tbody>
                  {report.map((r) => (
                    <tr key={r.member_id}>
                      <td>
                        <div className="member-name">{r.full_name}</div>
                        <div className="member-sub">
                          {r.login_id && <span className="login-id-pill">{r.login_id}</span>} {r.phone}
                        </div>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{r.membership_type}</td>
                      <td className="tabular-nums" style={{ fontWeight: 600 }}>{r.days_attended}</td>
                      <td className="tabular-nums" style={{ fontWeight: 700, color: 'var(--primary)' }}>{r.total_visits}</td>
                      <td className="tabular-nums">{r.avg_duration_minutes ? formatDuration(r.avg_duration_minutes) : '-'}</td>
                      <td>{r.last_check_in ? formatDate(r.last_check_in) : 'Never'}</td>
                      <td>
                        {r.is_checked_in ? (
                          <span className="badge badge-inside">Inside Now</span>
                        ) : (
                          (() => {
                            const ds = getMemberDisplayStatus(r);
                            return (
                              <div>
                                <span className={`badge badge-${ds.key}`}>{ds.label}</span>
                                {ds.key === 'expiring' && (
                                  <div className="member-sub" style={{ color: 'var(--warning)', fontWeight: 600, marginTop: '2px' }}>
                                    {formatDaysLeftLabel(ds.daysLeft)}
                                  </div>
                                )}
                              </div>
                            );
                          })()
                        )}
                      </td>
                      <td>
                        {r.is_checked_in ? (
                          <button
                            type="button"
                            onClick={() => handleCheckOut({ member_id: r.member_id })}
                            className="btn btn-soft-danger btn-sm"
                          >
                            <LogOut size={13} /> Out
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCheckIn(r.member_id)}
                            className="btn btn-soft-success btn-sm"
                            disabled={r.member_status !== 'active'}
                          >
                            <CheckSquare size={13} /> In
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {reportPagination.total > 0 && (
            <div className="pagination-bar">
              <div>Showing <strong>{report.length}</strong> of <strong>{reportPagination.total}</strong> members</div>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={reportPagination.page <= 1}
                  onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={15} /> Prev
                </button>
                <span style={{ padding: '0 8px', fontWeight: 600 }}>
                  Page {reportPagination.page} / {reportPagination.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={reportPagination.page >= reportPagination.totalPages}
                  onClick={() => setReportPage((p) => Math.min(reportPagination.totalPages, p + 1))}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BIOMETRIC SYNC & AUTO-ATTENDANCE TAB */}
      {subTab === 'biometric' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Test Biometric Simulator + CSV Log Import */}
          <div className="equal-col-grid">
            {/* Simulator */}
            <div className="panel-card">
              <div className="section-header" style={{ marginBottom: '12px' }}>
                <div>
                  <h3>Test Biometric Scan (Auto IN/OUT)</h3>
                  <p>1st scan automatically checks IN; 2nd scan checks OUT and calculates duration</p>
                </div>
              </div>
              <form onSubmit={handleSimulatePunch}>
                <div className="form-group">
                  <label>Select Member or Enter Biometric ID *</label>
                  <input
                    list="biometric-members-list"
                    type="text"
                    required
                    value={simBioId}
                    onChange={(e) => setSimBioId(e.target.value)}
                    placeholder="e.g. 101, BIO-101, A0001, or phone"
                  />
                  <datalist id="biometric-members-list">
                    {members.map((m) => (
                      <option
                        key={m.id}
                        value={m.biometric_id || m.login_id || m.phone}
                      >
                        {m.full_name} {m.biometric_id ? `(BIO: ${m.biometric_id})` : `(${m.login_id || m.phone})`}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div className="toolbar-row" style={{ marginBottom: 0 }}>
                  <select
                    className="filter-select"
                    value={simMode}
                    onChange={(e) => setSimMode(e.target.value)}
                    style={{ flex: 1 }}
                  >
                    <option value="auto">Auto Detect (IN / OUT)</option>
                    <option value="in">Force Check In</option>
                    <option value="out">Force Check Out</option>
                  </select>
                  <button type="submit" className="btn btn-primary" disabled={simulating}>
                    <Fingerprint size={16} /> {simulating ? 'Scanning...' : 'Simulate Scan'}
                  </button>
                </div>
              </form>
            </div>

            {/* USB / CSV Log Import */}
            <div className="panel-card">
              <div className="section-header" style={{ marginBottom: '12px' }}>
                <div>
                  <h3>Import Biometric Machine Logs</h3>
                  <p>Upload CSV/TXT export from ZKTeco, eSSL, Hikvision, etc.</p>
                </div>
              </div>
              <div className="info-box" style={{ marginBottom: '12px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Format per line: <code>biometric_id, YYYY-MM-DD HH:MM:SS [, auto|in|out]</code><br />
                Supports comma, tab, or semicolon separated files.
              </div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="btn btn-secondary btn-sm" style={{ margin: 0, cursor: 'pointer', textTransform: 'none', letterSpacing: 0 }}>
                  <Upload size={15} /> Choose CSV / TXT File
                  <input type="file" accept=".csv,.txt,.dat,.log" onChange={handleFileParse} style={{ display: 'none' }} />
                </label>
                {importRows.length > 0 && (
                  <>
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--primary)' }}>
                      {importRows.length} punch(es) ready
                    </span>
                    <button
                      type="button"
                      onClick={handleImportSubmit}
                      className="btn btn-success btn-sm"
                      disabled={importing}
                    >
                      {importing ? 'Importing...' : 'Import & Auto-Calculate'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Connected Devices & Webhook Endpoint */}
          <div className="panel-card">
            <div className="section-header">
              <div>
                <h3>Biometric Machine Webhook &amp; Connected Devices</h3>
                <p>Configure your biometric machine or sync software to push real-time scans automatically</p>
              </div>
              {userRole === 'owner' && (
                <button type="button" onClick={() => setIsAddDeviceOpen(true)} className="btn btn-primary btn-sm">
                  <Plus size={15} /> Add Device
                </button>
              )}
            </div>

            <div className="info-box" style={{ marginBottom: '16px' }}>
              <div className="member-sub" style={{ marginBottom: '6px' }}>REAL-TIME PUSH WEBHOOK URL (HTTP POST)</div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ flex: 1, fontSize: '0.84rem', color: 'var(--primary)', wordBreak: 'break-all' }}>
                  {webhookUrl}
                </code>
                <button type="button" onClick={() => copyText(webhookUrl, 'Webhook URL')} className="btn btn-secondary btn-sm">
                  <Copy size={13} /> Copy URL
                </button>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                Header: <code>x-api-key: &lt;Device API Key&gt;</code> &nbsp;|&nbsp; JSON Body:{' '}
                <code>{`{ "biometric_id": "101", "punch_time": "2026-12-26T07:30:00", "punch_type": "auto" }`}</code>
              </div>
            </div>

            <div className="table-wrapper">
              {devices.length === 0 ? (
                <div className="empty-state" style={{ padding: '20px' }}>No biometric devices configured yet.</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Device Name</th>
                      <th>Serial No.</th>
                      <th>Location</th>
                      <th>API Key</th>
                      <th>Last Sync</th>
                      {userRole === 'owner' && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map((d) => (
                      <tr key={d.id}>
                        <td style={{ fontWeight: 600 }}>{d.device_name}</td>
                        <td><span className="login-id-pill">{d.serial_number}</span></td>
                        <td>{d.location || '-'}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <code style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                              {d.api_key}
                            </code>
                            <button
                              type="button"
                              onClick={() => copyText(d.api_key, 'API Key')}
                              className="btn btn-ghost btn-icon"
                              title="Copy API Key"
                            >
                              <Copy size={13} />
                            </button>
                          </div>
                        </td>
                        <td className="member-sub">
                          {d.last_sync_at ? new Date(d.last_sync_at).toLocaleString() : 'Never'}
                        </td>
                        {userRole === 'owner' && (
                          <td>
                            <div className="actions-cell">
                              <button
                                type="button"
                                onClick={() => handleRegenerateKey(d.id)}
                                className="btn btn-secondary btn-icon"
                                title="Regenerate API Key"
                              >
                                <KeyRound size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDevice(d.id)}
                                className="btn btn-soft-danger btn-icon"
                                title="Remove Device"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Raw Biometric Punch Feed */}
          <div className="panel-card">
            <div className="section-header">
              <div>
                <h3>Recent Biometric Punch Feed</h3>
                <p>Shows every scan received, duplicates ignored, expired rejections, and unmatched IDs</p>
              </div>
              <button type="button" onClick={fetchBiometricData} className="btn btn-secondary btn-sm">
                <RefreshCw size={14} /> Refresh Feed
              </button>
            </div>
            <div className="table-wrapper" style={{ maxHeight: '300px' }}>
              {bioLogs.length === 0 ? (
                <div className="empty-state" style={{ padding: '24px' }}>
                  <Fingerprint size={36} className="empty-state-icon" />
                  <p>No biometric scans received yet. Try the simulator above or push a webhook scan.</p>
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Punch Time</th>
                      <th>Biometric ID</th>
                      <th>Matched Member</th>
                      <th>Device</th>
                      <th>Result</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bioLogs.map((bl) => (
                      <tr key={bl.id}>
                        <td className="tabular-nums" style={{ fontSize: '0.82rem' }}>
                          {formatDate(bl.punch_time)} {formatTime(bl.punch_time)}
                        </td>
                        <td><span className="login-id-pill">{bl.biometric_id}</span></td>
                        <td>{bl.full_name ? <strong>{bl.full_name}</strong> : <span style={{ color: 'var(--danger)' }}>Unmatched</span>}</td>
                        <td className="member-sub">{bl.device_id || '-'}</td>
                        <td>
                          <span className={`badge ${bioBadgeClass(bl.status)}`}>
                            {bl.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="member-sub">{bl.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Biometric Device Modal (Owner only) */}
      {isAddDeviceOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h2>Add Biometric Device</h2>
              <button type="button" onClick={() => setIsAddDeviceOpen(false)} className="close-btn">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAddDevice}>
              <div className="form-group">
                <label>Device Name *</label>
                <input
                  type="text"
                  required
                  value={deviceForm.device_name}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, device_name: e.target.value }))}
                  placeholder="e.g. Cardio Floor ZKTeco"
                />
              </div>
              <div className="form-group">
                <label>Serial Number *</label>
                <input
                  type="text"
                  required
                  value={deviceForm.serial_number}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, serial_number: e.target.value }))}
                  placeholder="e.g. ZKT-2026-002"
                />
              </div>
              <div className="form-group">
                <label>Location</label>
                <input
                  type="text"
                  value={deviceForm.location}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, location: e.target.value }))}
                  placeholder="e.g. Main Entrance / 1st Floor"
                />
              </div>
              <div className="modal-footer">
                <button type="button" onClick={() => setIsAddDeviceOpen(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Register Device</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
