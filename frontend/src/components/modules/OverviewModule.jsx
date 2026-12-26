import React, { useState } from 'react';
import {
  Users,
  CheckCircle,
  Clock,
  AlertTriangle,
  Calendar,
  CreditCard,
  Search,
  CheckSquare,
  LogOut,
  Plus,
  ArrowRight,
  IndianRupee
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatTime,
  formatDuration,
  getInitials,
  formatMethodLabel,
  getMemberDisplayStatus,
  formatDaysLeftLabel
} from '../../utils/formatters';

export default function OverviewModule({
  stats,
  members = [],
  onNavigate,
  onQuickCheckIn,
  onQuickCheckOut,
  onAddMember,
  onRecordPayment,
  onFilterMembers
}) {
  const [quickQuery, setQuickQuery] = useState('');

  const trimmed = quickQuery.trim().toLowerCase();
  const quickMatches = trimmed
    ? members
        .filter(
          (m) =>
            m.full_name?.toLowerCase().includes(trimmed) ||
            m.phone?.toLowerCase().includes(trimmed) ||
            m.login_id?.toLowerCase().includes(trimmed)
        )
        .slice(0, 6)
    : [];

  return (
    <div>
      {/* Quick Front-Desk Check-in / Check-out Bar */}
      <div className="quick-checkin-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
          <div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Front-Desk Quick Check-In / Check-Out
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Search by Member ID (e.g. A0001), name, or phone number to mark attendance in one click.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" onClick={onAddMember} className="btn btn-secondary btn-sm">
              <Plus size={15} /> Add Member
            </button>
            <button type="button" onClick={() => onRecordPayment(null)} className="btn btn-primary btn-sm">
              <CreditCard size={15} /> Record Payment
            </button>
          </div>
        </div>

        <div className="search-input-wrapper">
          <Search size={17} className="search-icon" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Type Member ID, name, or phone number..."
            style={{ background: '#ffffff' }}
          />
        </div>

        {trimmed && (
          <div className="quick-results-dropdown">
            {quickMatches.length === 0 ? (
              <div style={{ padding: '14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                No matching member found for &ldquo;{quickQuery}&rdquo;
              </div>
            ) : (
              quickMatches.map((m) => (
                <div key={m.id} className="quick-result-item">
                  <div className="member-profile-cell">
                    <div className="member-initials">{getInitials(m.full_name)}</div>
                    <div>
                      <div className="member-name">
                        {m.full_name}{' '}
                        {m.login_id && <span className="login-id-pill">{m.login_id}</span>}
                      </div>
                      <div className="member-sub">
                        {m.phone} • <span style={{ textTransform: 'capitalize' }}>{m.membership_type}</span> •{' '}
                        <span style={{
                          color: (() => {
                            const ds = getMemberDisplayStatus(m);
                            return ds.key === 'active' ? 'var(--success)' : ds.key === 'expiring' ? 'var(--warning)' : 'var(--danger)';
                          })(),
                          fontWeight: 600
                        }}>
                          {(() => {
                            const ds = getMemberDisplayStatus(m);
                            return ds.key === 'expiring' ? `${ds.label} (${formatDaysLeftLabel(ds.daysLeft)})` : ds.label;
                          })()}
                        </span>
                        {Number(m.pending_balance) > 0 && (
                          <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                            {' '}• Due {formatCurrency(m.pending_balance)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="actions-cell">
                    {m.is_checked_in ? (
                      <button
                        type="button"
                        onClick={() => {
                          onQuickCheckOut(m.id);
                          setQuickQuery('');
                        }}
                        className="btn btn-soft-danger btn-sm"
                      >
                        <LogOut size={14} /> Check Out
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onQuickCheckIn(m.id);
                          setQuickQuery('');
                        }}
                        className="btn btn-soft-success btn-sm"
                        disabled={m.status !== 'active'}
                      >
                        <CheckSquare size={14} /> Check In
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRecordPayment(m)}
                      className="btn btn-secondary btn-sm"
                    >
                      Pay
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Primary KPI Grid */}
      <section className="stats-grid">
        <div className="stat-card clickable" onClick={() => onFilterMembers('')}>
          <div className="stat-info">
            <h3>Total Members</h3>
            <div className="stat-value">{stats.totalMembers}</div>
            <div className="stat-sub">{stats.activeMembers} currently active</div>
          </div>
          <div className="stat-icon"><Users size={22} /></div>
        </div>

        <div className="stat-card active clickable" onClick={() => onNavigate('attendance')}>
          <div className="stat-info">
            <h3>Currently Inside</h3>
            <div className="stat-value">{stats.currentlyInside || 0}</div>
            <div className="stat-sub">{stats.checkinsToday} visited today</div>
          </div>
          <div className="stat-icon"><Clock size={22} /></div>
        </div>

        <div className="stat-card info clickable" onClick={() => onNavigate('payments')}>
          <div className="stat-info">
            <h3>This Month Revenue</h3>
            <div className="stat-value">{formatCurrency(stats.collectedThisMonth || 0)}</div>
            <div className="stat-sub">Today: {formatCurrency(stats.collectedToday || 0)}</div>
          </div>
          <div className="stat-icon"><IndianRupee size={22} /></div>
        </div>

        <div className="stat-card danger clickable" onClick={() => onNavigate('payments')}>
          <div className="stat-info">
            <h3>Pending Dues</h3>
            <div className="stat-value">{formatCurrency(stats.pendingBalance || 0)}</div>
            <div className="stat-sub">{stats.pendingMembersCount || 0} member(s) with balance</div>
          </div>
          <div className="stat-icon"><CreditCard size={22} /></div>
        </div>

        <div className="stat-card expiring clickable" onClick={() => onFilterMembers('expiring')}>
          <div className="stat-info">
            <h3>Expiring Soon</h3>
            <div className="stat-value">{stats.expiringSoon}</div>
            <div className="stat-sub">Within next 7 days</div>
          </div>
          <div className="stat-icon"><Calendar size={22} /></div>
        </div>

        <div className="stat-card expired clickable" onClick={() => onFilterMembers('expired')}>
          <div className="stat-info">
            <h3>Expired Members</h3>
            <div className="stat-value">{stats.expiredMembers || 0}</div>
            <div className="stat-sub">Need renewal</div>
          </div>
          <div className="stat-icon"><AlertTriangle size={22} /></div>
        </div>
      </section>

      {/* Two Column Activity Snapshot */}
      <div className="equal-col-grid">
        {/* Recent Check-ins */}
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>Recent Attendance Activity</h3>
              <p>Latest member check-ins and check-outs</p>
            </div>
            <button type="button" onClick={() => onNavigate('attendance')} className="btn btn-ghost btn-sm">
              View All <ArrowRight size={14} />
            </button>
          </div>
          <div className="activity-list">
            {(!stats.recentCheckins || stats.recentCheckins.length === 0) ? (
              <div className="empty-state" style={{ padding: '24px 0' }}>
                <CheckCircle size={32} className="empty-state-icon" />
                <p>No check-ins recorded yet today.</p>
              </div>
            ) : (
              stats.recentCheckins.slice(0, 8).map((c) => {
                const isInside = !c.check_out_time;
                return (
                  <div key={c.id} className="activity-item">
                    <div className={`activity-icon ${isInside ? 'success' : ''}`}>
                      {isInside ? <CheckSquare size={15} /> : <LogOut size={15} />}
                    </div>
                    <div className="activity-details">
                      <div className="activity-text">
                        <strong>{c.full_name}</strong>{' '}
                        <span style={{ color: 'var(--text-secondary)' }}>
                          {isInside ? 'checked in' : 'checked out'}
                        </span>
                      </div>
                      <div className="activity-time">
                        In: {formatTime(c.check_in_time)}
                        {c.check_out_time && ` • Out: ${formatTime(c.check_out_time)} (${formatDuration(c.duration_minutes)})`}
                        {` • `}
                        <span style={{ textTransform: 'capitalize' }}>{c.membership_type}</span>
                      </div>
                    </div>
                    <span className={`badge ${isInside ? 'badge-inside' : 'badge-completed'}`}>
                      {isInside ? 'Inside' : 'Done'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Recent Payments */}
        <div className="panel-card">
          <div className="section-header">
            <div>
              <h3>Recent Payments</h3>
              <p>Latest fee collections and receipts</p>
            </div>
            <button type="button" onClick={() => onNavigate('payments')} className="btn btn-ghost btn-sm">
              View All <ArrowRight size={14} />
            </button>
          </div>
          <div className="activity-list">
            {(!stats.recentPayments || stats.recentPayments.length === 0) ? (
              <div className="empty-state" style={{ padding: '24px 0' }}>
                <CreditCard size={32} className="empty-state-icon" />
                <p>No payments recorded yet.</p>
                <button type="button" onClick={() => onRecordPayment(null)} className="btn btn-soft-primary btn-sm" style={{ marginTop: '10px' }}>
                  Record First Payment
                </button>
              </div>
            ) : (
              stats.recentPayments.map((p) => (
                <div key={p.id} className="activity-item">
                  <div className="activity-icon success">
                    <IndianRupee size={15} />
                  </div>
                  <div className="activity-details">
                    <div className="activity-text">
                      <strong>{p.full_name}</strong>{' '}
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>({p.receipt_no})</span>
                    </div>
                    <div className="activity-time">
                      {p.plan_name} • {formatMethodLabel(p.payment_method)} • {formatDate(p.payment_date)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--success)' }}>
                      {formatCurrency(p.amount_paid)}
                    </div>
                    {Number(p.balance_due) > 0 && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--danger)', fontWeight: 600 }}>
                        Due {formatCurrency(p.balance_due)}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
