import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import {
  Dumbbell,
  LogOut,
  Calendar,
  Clock,
  Award,
  AlertCircle,
  CheckCircle,
  Loader2,
  CreditCard,
  IndianRupee
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatTime,
  formatDuration,
  formatMethodLabel,
  getInitials
} from '../utils/formatters';

export default function MemberPortal() {
  const { user, token, loading: authLoading, logout, API_URL } = useContext(AuthContext);
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState({ type: '', message: '' });

  useEffect(() => {
    if (!authLoading && !token) {
      navigate('/login');
    }
  }, [token, authLoading, navigate]);

  const fetchMemberStats = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/members/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Error fetching member stats:', err);
    } finally {
      setLoading(false);
    }
  }, [API_URL, token]);

  useEffect(() => {
    if (token) {
      fetchMemberStats();
    }
  }, [token, fetchMemberStats]);

  const triggerNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: '', message: '' }), 5000);
  };

  const handleSelfCheckIn = async () => {
    if (!stats?.member) return;
    try {
      const res = await fetch(`${API_URL}/members/${stats.member.id}/checkin`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        triggerNotification('success', 'Check-in recorded! Have a great workout.');
        fetchMemberStats();
      } else {
        triggerNotification('danger', data.message || 'Check-in failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  const handleSelfCheckOut = async () => {
    if (!stats?.member) return;
    try {
      const res = await fetch(`${API_URL}/members/${stats.member.id}/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        triggerNotification('success', 'Check-out recorded! See you next session.');
        fetchMemberStats();
      } else {
        triggerNotification('danger', data.message || 'Check-out failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  if (authLoading || loading) {
    return (
      <div className="auth-wrapper">
        <div style={{ textAlign: 'center' }}>
          <Loader2 size={40} style={{ animation: 'spin 1s linear infinite', color: 'var(--primary)' }} />
          <p style={{ marginTop: '12px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Loading your member portal...
          </p>
        </div>
      </div>
    );
  }

  const member = stats?.member;
  const payments = stats?.payments || [];

  return (
    <div className="app-container">
      <div className="main-content">
        <header className="dashboard-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src="/logo.jpg"
              alt="UniversalFitness Studio"
              className="brand-logo-img sidebar-logo-img"
            />
            <div className="dashboard-title">
              <h1>UniversalFitness Studio</h1>
              <p>Welcome back, {member?.full_name || user?.username}</p>
            </div>
          </div>

          <button onClick={logout} className="btn btn-secondary btn-sm" title="Sign Out">
            <LogOut size={16} /> Sign Out
          </button>
        </header>

        {notification.message && (
          <div className={`alert alert-${notification.type}`}>
            {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
            <span>{notification.message}</span>
          </div>
        )}

        <div className="dashboard-section" style={{ gridTemplateColumns: '320px 1fr' }}>
          {/* Left Profile Card */}
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: '18px', alignSelf: 'start' }}>
            <div style={{ textAlign: 'center' }}>
              <div className="avatar" style={{ width: '72px', height: '72px', fontSize: '1.6rem', margin: '0 auto 12px' }}>
                {getInitials(member?.full_name)}
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>{member?.full_name}</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{member?.email || member?.phone}</p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                {member?.login_id && <span className="login-id-pill">{member.login_id}</span>}
                <span className={`badge badge-${member?.status}`}>{member?.status}</span>
              </div>
            </div>

            <div className="info-box" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Award size={17} color="var(--primary)" />
                <div>
                  <div className="member-sub">MEMBERSHIP PLAN</div>
                  <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{member?.membership_type} Plan</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Calendar size={17} color="var(--accent)" />
                <div>
                  <div className="member-sub">JOIN DATE</div>
                  <div style={{ fontWeight: 600 }}>{formatDate(member?.join_date)}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Clock size={17} color="var(--warning)" />
                <div>
                  <div className="member-sub">EXPIRY DATE</div>
                  <div style={{ fontWeight: 600 }}>{formatDate(member?.expiry_date)}</div>
                </div>
              </div>
            </div>

            {member?.status === 'active' && stats?.daysLeft > 0 ? (
              stats?.isCheckedIn ? (
                <button onClick={handleSelfCheckOut} className="btn btn-danger" style={{ width: '100%' }}>
                  <LogOut size={17} /> Tap to Check Out
                </button>
              ) : (
                <button onClick={handleSelfCheckIn} className="btn btn-primary" style={{ width: '100%' }}>
                  <Dumbbell size={17} /> Tap to Check In
                </button>
              )
            ) : (
              <div className="alert alert-danger" style={{ margin: 0, fontSize: '0.82rem' }}>
                <AlertCircle size={16} />
                <span>Membership expired. Please contact the front desk to renew.</span>
              </div>
            )}
          </div>

          {/* Right Summary, Attendance & Payments */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="stats-grid" style={{ marginBottom: 0 }}>
              <div className="stat-card">
                <div className="stat-info">
                  <h3>Days Remaining</h3>
                  <div className="stat-value" style={{ color: stats?.daysLeft > 7 ? 'var(--primary)' : 'var(--danger)' }}>
                    {stats?.daysLeft || 0}
                  </div>
                </div>
                <div className="stat-icon"><Calendar size={20} /></div>
              </div>

              <div className="stat-card accent">
                <div className="stat-info">
                  <h3>Total Workouts</h3>
                  <div className="stat-value">{stats?.checkinCount || 0}</div>
                </div>
                <div className="stat-icon"><Dumbbell size={20} /></div>
              </div>

              <div className="stat-card active">
                <div className="stat-info">
                  <h3>Total Paid</h3>
                  <div className="stat-value">{formatCurrency(stats?.totalPaid || 0)}</div>
                </div>
                <div className="stat-icon"><IndianRupee size={20} /></div>
              </div>

              <div className="stat-card danger">
                <div className="stat-info">
                  <h3>Balance Due</h3>
                  <div className="stat-value" style={{ color: Number(stats?.totalPending) > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
                    {formatCurrency(stats?.totalPending || 0)}
                  </div>
                </div>
                <div className="stat-icon"><CreditCard size={20} /></div>
              </div>
            </div>

            {/* Attendance History */}
            <div className="panel-card">
              <div className="section-header">
                <h3>Attendance Log</h3>
              </div>
              <div className="table-wrapper" style={{ maxHeight: '280px' }}>
                {!stats?.recentCheckins || stats.recentCheckins.length === 0 ? (
                  <div className="empty-state">
                    <Clock size={32} className="empty-state-icon" />
                    <p>No check-in history yet. Start your first workout today!</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Check In</th>
                        <th>Check Out</th>
                        <th>Duration</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.recentCheckins.map((c) => {
                        const isDone = Boolean(c.check_out_time);
                        return (
                          <tr key={c.id}>
                            <td>{formatDate(c.check_in_time)}</td>
                            <td className="tabular-nums">{formatTime(c.check_in_time)}</td>
                            <td className="tabular-nums">{isDone ? formatTime(c.check_out_time) : '-'}</td>
                            <td className="tabular-nums">{formatDuration(c.duration_minutes)}</td>
                            <td>
                              <span className={`badge ${isDone ? 'badge-completed' : 'badge-inside'}`}>
                                {isDone ? 'Completed' : 'Checked In'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Payment History */}
            <div className="panel-card">
              <div className="section-header">
                <h3>Payment Receipts</h3>
              </div>
              <div className="table-wrapper" style={{ maxHeight: '240px' }}>
                {payments.length === 0 ? (
                  <div className="empty-state" style={{ padding: '24px' }}>
                    <CreditCard size={32} className="empty-state-icon" />
                    <p>No payment receipts recorded yet.</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Receipt</th>
                        <th>Date</th>
                        <th>Plan</th>
                        <th>Paid</th>
                        <th>Balance</th>
                        <th>Method</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td style={{ fontWeight: 600, color: 'var(--primary)', fontSize: '0.82rem' }}>{p.receipt_no}</td>
                          <td>{formatDate(p.payment_date)}</td>
                          <td>{p.plan_name}</td>
                          <td className="tabular-nums" style={{ color: 'var(--success)', fontWeight: 600 }}>{formatCurrency(p.amount_paid)}</td>
                          <td className="tabular-nums" style={{ color: Number(p.balance_due) > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                            {formatCurrency(p.balance_due)}
                          </td>
                          <td>{formatMethodLabel(p.payment_method)}</td>
                          <td><span className={`badge badge-${p.payment_status}`}>{p.payment_status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
