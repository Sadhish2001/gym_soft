import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  Eye,
  Edit,
  Trash2,
  CheckSquare,
  LogOut,
  CreditCard,
  Download,
  ChevronLeft,
  ChevronRight,
  Users
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  getInitials,
  exportRowsToCsv,
  getMemberDisplayStatus,
  formatDaysLeftLabel,
  formatPlanLabel
} from '../../utils/formatters';

export default function MembersModule({
  members = [],
  plans = [],
  userRole,
  search,
  onSearchChange,
  filterStatus,
  onFilterStatusChange,
  filterType,
  onFilterTypeChange,
  onAddMember,
  onViewMember,
  onEditMember,
  onDeleteMember,
  onCheckIn,
  onCheckOut,
  onRecordPayment
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [filterPayment, setFilterPayment] = useState('');

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [search, filterStatus, filterType, filterPayment, pageSize]);

  const filteredMembers = members.filter((m) => {
    if (!filterPayment) return true;
    const due = Number(m.pending_balance || 0);
    const count = Number(m.payment_count || 0);
    if (filterPayment === 'due') return due > 0;
    if (filterPayment === 'paid') return count > 0 && due === 0;
    if (filterPayment === 'unrecorded') return count === 0;
    return true;
  });

  const total = filteredMembers.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filteredMembers.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleExport = () => {
    const headers = [
      'Login ID', 'Biometric ID', 'Full Name', 'Phone', 'Aadhaar Number', 'Email', 'Plan', 'Status',
      'Join Date', 'Expiry Date', 'Total Visits', 'Currently Inside',
      'Total Paid', 'Pending Balance'
    ];
    const rows = filteredMembers.map((m) => [
      m.login_id || '',
      m.biometric_id || '',
      m.full_name,
      m.phone,
      m.aadhaar_number || '',
      m.email || '',
      m.membership_type,
      getMemberDisplayStatus(m).label,
      m.join_date ? formatDate(m.join_date) : '',
      m.expiry_date ? formatDate(m.expiry_date) : '',
      m.total_checkins || 0,
      m.is_checked_in ? 'Yes' : 'No',
      m.total_paid || 0,
      m.pending_balance || 0
    ]);
    exportRowsToCsv(headers, rows, `gym_members_${new Date().toISOString().split('T')[0]}.csv`);
  };

  return (
    <div className="panel-card">
      <div className="section-header">
        <div>
          <h2>Members Directory</h2>
          <p>Manage all gym customers, attendance status, and dues ({total} shown)</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" onClick={handleExport} className="btn btn-secondary btn-sm">
            <Download size={15} /> Export CSV
          </button>
          <button type="button" onClick={onAddMember} className="btn btn-primary btn-sm">
            <Plus size={16} /> Add Member
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="toolbar-row">
        <div className="search-input-wrapper">
          <Search size={17} className="search-icon" />
          <input
            type="text"
            placeholder="Search by Member ID, Biometric ID, Aadhaar, name, phone, or email..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
        <select
          className="filter-select"
          value={filterStatus}
          onChange={(e) => onFilterStatusChange(e.target.value)}
        >
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="expiring">Expiring Soon</option>
          <option value="expired">Expired</option>
        </select>
        <select
          className="filter-select"
          value={filterType}
          onChange={(e) => onFilterTypeChange(e.target.value)}
        >
          <option value="">All Plans</option>
          {plans.length > 0 ? (
            plans.map((pl) => (
              <option key={pl.slug} value={pl.slug}>{pl.name}</option>
            ))
          ) : (
            <>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
              <option value="student">Student</option>
            </>
          )}
        </select>
        <select
          className="filter-select"
          value={filterPayment}
          onChange={(e) => setFilterPayment(e.target.value)}
        >
          <option value="">All Payments</option>
          <option value="paid">Paid</option>
          <option value="due">Has Balance Due</option>
          <option value="unrecorded">No Payment Yet</option>
        </select>
        <select
          className="filter-select"
          style={{ minWidth: '105px' }}
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
        >
          <option value={15}>15 / page</option>
          <option value={20}>20 / page</option>
          <option value={50}>50 / page</option>
          <option value={100}>100 / page</option>
        </select>
      </div>

      {/* Table */}
      <div className="table-wrapper">
        {paginated.length === 0 ? (
          <div className="empty-state">
            <Users size={42} className="empty-state-icon" />
            <p>No gym members match your current filters.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Phone</th>
                <th>Plan & Expiry</th>
                <th>Attendance</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((m) => {
                const pending = Number(m.pending_balance || 0);
                const paid = Number(m.total_paid || 0);
                const payCount = Number(m.payment_count || 0);

                return (
                  <tr key={m.id}>
                    <td>
                      <div className="member-profile-cell">
                        <div className="member-initials">{getInitials(m.full_name)}</div>
                        <div>
                          <div className="member-name">{m.full_name}</div>
                          <div className="member-sub">
                            {m.login_id && <span className="login-id-pill">{m.login_id}</span>}
                            {m.biometric_id && (
                              <span
                                className="badge badge-active"
                                style={{ marginLeft: '5px', padding: '1px 6px', fontSize: '0.68rem' }}
                                title="Biometric Machine ID"
                              >
                                BIO: {m.biometric_id}
                              </span>
                            )}
                            {m.email ? <span style={{ marginLeft: '6px' }}>{m.email}</span> : null}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="tabular-nums">{m.phone}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{formatPlanLabel(m.membership_type, plans)}</div>
                      <div className="member-sub">Exp: {formatDate(m.expiry_date)}</div>
                    </td>
                    <td>
                      {m.is_checked_in ? (
                        <span className="badge badge-inside">
                          <span className="live-dot" /> Inside Now
                        </span>
                      ) : (
                        <div className="member-sub">
                          <strong style={{ color: 'var(--text-primary)' }}>{m.total_checkins || 0}</strong> visits
                          {m.last_checkin && <div>Last: {formatDate(m.last_checkin, { month: 'short', day: 'numeric' })}</div>}
                        </div>
                      )}
                    </td>
                    <td>
                      {pending > 0 ? (
                        <div>
                          <span className="badge badge-partial">Due {formatCurrency(pending)}</span>
                          <div className="member-sub" style={{ marginTop: '2px' }}>Paid: {formatCurrency(paid)}</div>
                        </div>
                      ) : payCount > 0 ? (
                        <div>
                          <span className="badge badge-paid">Paid</span>
                          <div className="member-sub" style={{ marginTop: '2px' }}>{formatCurrency(paid)}</div>
                        </div>
                      ) : (
                        <span className="badge badge-unrecorded">No Record</span>
                      )}
                    </td>
                    <td>
                      {(() => {
                        const displayStatus = getMemberDisplayStatus(m);
                        return (
                          <div>
                            <span className={`badge badge-${displayStatus.key}`}>
                              {displayStatus.label}
                            </span>
                            {displayStatus.key === 'expiring' && (
                              <div className="member-sub" style={{ color: 'var(--warning)', fontWeight: 600, marginTop: '3px' }}>
                                {formatDaysLeftLabel(displayStatus.daysLeft)}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <div className="actions-cell">
                        <button
                          type="button"
                          onClick={() => onViewMember(m)}
                          className="btn btn-secondary btn-icon"
                          title="View Details, Payments & Attendance"
                        >
                          <Eye size={15} />
                        </button>
                        {m.is_checked_in ? (
                          <button
                            type="button"
                            onClick={() => onCheckOut(m.id)}
                            className="btn btn-soft-danger btn-icon"
                            title="Check Out"
                          >
                            <LogOut size={15} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onCheckIn(m.id)}
                            className="btn btn-soft-success btn-icon"
                            title="Check In"
                          >
                            <CheckSquare size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRecordPayment(m)}
                          className="btn btn-soft-primary btn-icon"
                          title="Record Payment / Renew"
                        >
                          <CreditCard size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditMember(m)}
                          className="btn btn-secondary btn-icon"
                          title="Edit Member"
                        >
                          <Edit size={15} />
                        </button>
                        {userRole === 'owner' && (
                          <button
                            type="button"
                            onClick={() => onDeleteMember(m.id)}
                            className="btn btn-soft-danger btn-icon"
                            title="Delete Member"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {total > 0 && (
        <div className="pagination-bar">
          <div>
            Showing <strong>{(safePage - 1) * pageSize + 1}</strong>–<strong>{Math.min(safePage * pageSize, total)}</strong> of <strong>{total}</strong> members
          </div>
          <div className="pagination-controls">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={15} /> Prev
            </button>
            <span style={{ padding: '0 8px', fontWeight: 600 }}>
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
