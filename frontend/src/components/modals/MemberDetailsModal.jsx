import React from 'react';
import { X, CheckSquare, LogOut, CreditCard, Printer } from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatTime,
  formatDuration,
  formatMethodLabel,
  getInitials,
  getMemberDisplayStatus,
  formatDaysLeftLabel
} from '../../utils/formatters';

export default function MemberDetailsModal({
  isOpen,
  member,
  checkins = [],
  payments = [],
  paymentSummary = { totalBilled: 0, totalPaid: 0, totalPending: 0 },
  loading = false,
  onClose,
  onCheckIn,
  onCheckOut,
  onRecordPayment,
  onViewReceipt
}) {
  if (!isOpen || !member) return null;

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '760px' }}>
        <div className="modal-header">
          <h2>Member Profile & History</h2>
          <button type="button" onClick={onClose} className="close-btn">
            <X size={20} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Header summary */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div className="avatar" style={{ width: '56px', height: '56px', fontSize: '1.25rem' }}>
                {getInitials(member.full_name)}
              </div>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>{member.full_name}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                  <span className={`badge badge-${getMemberDisplayStatus(member).key}`}>
                    {getMemberDisplayStatus(member).label}
                  </span>
                  {getMemberDisplayStatus(member).key === 'expiring' && (
                    <span className="member-sub" style={{ color: 'var(--warning)', fontWeight: 600 }}>
                      ({formatDaysLeftLabel(getMemberDisplayStatus(member).daysLeft)})
                    </span>
                  )}
                  {member.login_id && <span className="login-id-pill">{member.login_id}</span>}
                  {Boolean(member.is_checked_in) && (
                    <span className="badge badge-inside">
                      <span className="live-dot" /> Currently Inside
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {member.is_checked_in ? (
                <button
                  type="button"
                  onClick={() => onCheckOut(member.id)}
                  className="btn btn-soft-danger btn-sm"
                >
                  <LogOut size={15} /> Check Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onCheckIn(member.id)}
                  className="btn btn-soft-success btn-sm"
                  disabled={member.status !== 'active'}
                >
                  <CheckSquare size={15} /> Check In
                </button>
              )}
              <button
                type="button"
                onClick={() => onRecordPayment(member)}
                className="btn btn-primary btn-sm"
              >
                <CreditCard size={15} /> Record Payment
              </button>
            </div>
          </div>

          {/* Member Details */}
          <div className="info-box">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
              <div>
                <div className="member-sub">MEMBER ID</div>
                <div style={{ fontWeight: 600, color: 'var(--primary)' }}>{member.member_code || member.login_id || 'Not Assigned'}</div>
              </div>
              <div>
                <div className="member-sub">BIOMETRIC ID</div>
                <div style={{ fontWeight: 600, color: member.biometric_id ? 'var(--success)' : 'var(--text-muted)' }}>
                  {member.biometric_id || 'Not Linked'}
                </div>
              </div>
              <div>
                <div className="member-sub">PHONE</div>
                <div style={{ fontWeight: 600 }}>{member.phone}</div>
              </div>
              <div>
                <div className="member-sub">AADHAAR NUMBER</div>
                <div style={{ fontWeight: 600 }} className="tabular-nums">
                  {member.aadhaar_number
                    ? String(member.aadhaar_number).replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3')
                    : 'Not Added'}
                </div>
              </div>
              <div>
                <div className="member-sub">EMAIL</div>
                <div style={{ fontWeight: 600 }}>{member.email || 'None'}</div>
              </div>
              <div>
                <div className="member-sub">PLAN</div>
                <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{member.membership_type}</div>
              </div>
              <div>
                <div className="member-sub">JOIN DATE</div>
                <div style={{ fontWeight: 600 }}>{formatDate(member.join_date)}</div>
              </div>
              <div>
                <div className="member-sub">EXPIRY DATE</div>
                <div style={{ fontWeight: 600 }}>{formatDate(member.expiry_date)}</div>
              </div>
              <div>
                <div className="member-sub">TOTAL CHECK-INS</div>
                <div style={{ fontWeight: 600 }}>{member.total_checkins ?? checkins.length}</div>
              </div>
            </div>
          </div>

          {/* Payment Summary Mini Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            <div className="info-box" style={{ background: 'var(--primary-light)', borderColor: 'var(--primary-border)' }}>
              <div className="member-sub">TOTAL BILLED</div>
              <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--primary)' }}>
                {formatCurrency(paymentSummary.totalBilled)}
              </div>
            </div>
            <div className="info-box" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)' }}>
              <div className="member-sub">TOTAL PAID</div>
              <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--success)' }}>
                {formatCurrency(paymentSummary.totalPaid)}
              </div>
            </div>
            <div className="info-box" style={{
              background: paymentSummary.totalPending > 0 ? 'var(--danger-bg)' : 'var(--bg-tertiary)',
              borderColor: paymentSummary.totalPending > 0 ? 'var(--danger-border)' : 'var(--glass-border)'
            }}>
              <div className="member-sub">BALANCE DUE</div>
              <div className="tabular-nums" style={{
                fontSize: '1.15rem',
                fontWeight: 700,
                color: paymentSummary.totalPending > 0 ? 'var(--danger)' : 'var(--text-primary)'
              }}>
                {formatCurrency(paymentSummary.totalPending)}
              </div>
            </div>
          </div>

          {/* Payment History */}
          <div>
            <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '10px' }}>Payment History</h4>
            <div className="table-wrapper" style={{ maxHeight: '190px' }}>
              {loading ? (
                <div className="empty-state" style={{ padding: '18px' }}>Loading payments...</div>
              ) : payments.length === 0 ? (
                <div className="empty-state" style={{ padding: '18px' }}>No payment records yet.</div>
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
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 600, fontSize: '0.8rem' }}>{p.receipt_no}</td>
                        <td>{formatDate(p.payment_date)}</td>
                        <td>
                          <div>{p.plan_name}</div>
                          {Number(p.admission_fee || 0) > 0 && (
                            <div className="member-sub" style={{ color: 'var(--primary)' }}>
                              + Adm. {formatCurrency(p.admission_fee)}
                            </div>
                          )}
                        </td>
                        <td className="tabular-nums" style={{ color: 'var(--success)', fontWeight: 600 }}>
                          {formatCurrency(p.amount_paid)}
                        </td>
                        <td className="tabular-nums" style={{ color: Number(p.balance_due) > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                          {formatCurrency(p.balance_due)}
                        </td>
                        <td>{formatMethodLabel(p.payment_method)}</td>
                        <td><span className={`badge badge-${p.payment_status}`}>{p.payment_status}</span></td>
                        <td>
                          {onViewReceipt && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="View Receipt"
                              onClick={() => onViewReceipt({ ...p, full_name: member.full_name, phone: member.phone, login_id: member.login_id })}
                            >
                              <Printer size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Attendance History */}
          <div>
            <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '10px' }}>Attendance Logs</h4>
            <div className="table-wrapper" style={{ maxHeight: '190px' }}>
              {loading ? (
                <div className="empty-state" style={{ padding: '18px' }}>Loading logs...</div>
              ) : checkins.length === 0 ? (
                <div className="empty-state" style={{ padding: '18px' }}>No check-in history logged.</div>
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
                    {checkins.map((c) => {
                      const isDone = Boolean(c.check_out_time);
                      const mins = c.check_out_time
                        ? Math.round((new Date(c.check_out_time) - new Date(c.check_in_time)) / 60000)
                        : Math.round((Date.now() - new Date(c.check_in_time)) / 60000);
                      return (
                        <tr key={c.id}>
                          <td>{formatDate(c.check_in_time)}</td>
                          <td>{formatTime(c.check_in_time)}</td>
                          <td>{isDone ? formatTime(c.check_out_time) : '-'}</td>
                          <td>{formatDuration(mins)}</td>
                          <td>
                            <span className={`badge ${isDone ? 'badge-completed' : 'badge-inside'}`}>
                              {isDone ? 'Completed' : 'Inside'}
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

          {/* Audit Metadata */}
          <div className="info-box" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div>Created By: <strong>{member.creator_name || 'System'}</strong></div>
              <div>Created At: <strong>{member.created_at ? new Date(member.created_at).toLocaleString() : '-'}</strong></div>
              <div>Last Edited By: <strong>{member.updater_name || '-'}</strong></div>
              <div>Last Edited At: <strong>{member.updated_at ? new Date(member.updated_at).toLocaleString() : '-'}</strong></div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
