import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  Printer,
  Edit,
  Trash2,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Receipt,
  MessageCircle,
  FileDown,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatMethodLabel,
  todayDateInput,
  downloadCsvWithAuth,
  downloadPdfWithAuth,
} from '../../utils/formatters';
import StudioIcon from '../StudioIcon';
import styles from './PaymentsModule.module.css';

const METHOD_COLORS = ['#f2c25e', '#45d3ae', '#9b94f4', '#6ca9f5', '#f6b954'];

export default function PaymentsModule({
  token,
  API_URL,
  userRole,
  notify,
  onOpenNewPayment,
  onEditPayment,
  onViewReceipt,
  refreshKey = 0,
  onGlobalRefresh,
}) {
  const [subTab, setSubTab] = useState('transactions'); // 'transactions' | 'dues'
  const [summary, setSummary] = useState({
    collectedToday: 0,
    countToday: 0,
    collectedThisMonth: 0,
    countThisMonth: 0,
    totalCollected: 0,
    totalPendingBalance: 0,
    pendingMembersCount: 0,
    overdueCount: 0,
    overdueAmount: 0,
    unpaidActiveMembers: 0,
    methodBreakdown: [],
    monthlyTrend: [],
  });

  // Transactions state
  const [payments, setPayments] = useState([]);
  const [txPagination, setTxPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [txSearch, setTxSearch] = useState('');
  const [txStatus, setTxStatus] = useState('');
  const [txMethod, setTxMethod] = useState('');
  const [txFrom, setTxFrom] = useState('');
  const [txTo, setTxTo] = useState('');
  const [txPage, setTxPage] = useState(1);

  // Dues state
  const [dues, setDues] = useState([]);
  const [duesPagination, setDuesPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1 });
  const [duesSearch, setDuesSearch] = useState('');
  const [duesFilter, setDuesFilter] = useState('due');
  const [duesPage, setDuesPage] = useState(1);

  // Settle Modal
  const [settlingPayment, setSettlingPayment] = useState(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState('cash');
  const [settleRef, setSettleRef] = useState('');
  const [settleNotes, setSettleNotes] = useState('');

  const [loading, setLoading] = useState(false);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/payments/summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setSummary(await res.json());
    } catch (err) {
      console.error('Payment summary error:', err);
    }
  }, [API_URL, token]);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(txPage), limit: '20' });
      if (txSearch) params.set('search', txSearch);
      if (txStatus) params.set('status', txStatus);
      if (txMethod) params.set('method', txMethod);
      if (txFrom) params.set('from', txFrom);
      if (txTo) params.set('to', txTo);

      const res = await fetch(`${API_URL}/payments?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPayments(data.payments || []);
        setTxPagination(data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });
      }
    } catch (err) {
      console.error('Fetch payments error:', err);
    } finally {
      setLoading(false);
    }
  }, [API_URL, token, txPage, txSearch, txStatus, txMethod, txFrom, txTo]);

  const fetchDues = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(duesPage), limit: '25' });
      if (duesSearch) params.set('search', duesSearch);
      if (duesFilter) params.set('filter', duesFilter);

      const res = await fetch(`${API_URL}/payments/dues?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setDues(data.dues || []);
        setDuesPagination(data.pagination || { total: 0, page: 1, limit: 25, totalPages: 1 });
      }
    } catch (err) {
      console.error('Fetch dues error:', err);
    } finally {
      setLoading(false);
    }
  }, [API_URL, token, duesPage, duesSearch, duesFilter]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary, refreshKey]);

  useEffect(() => {
    if (subTab === 'transactions') fetchPayments();
  }, [subTab, fetchPayments, refreshKey]);

  useEffect(() => {
    if (subTab === 'dues') fetchDues();
  }, [subTab, fetchDues, refreshKey]);

  const handleOpenSettle = (p) => {
    setSettlingPayment(p);
    setSettleAmount(String(p.balance_due));
    setSettleMethod(p.payment_method || 'cash');
    setSettleRef('');
    setSettleNotes('');
  };

  const handleSettleSubmit = async (e) => {
    e.preventDefault();
    if (!settlingPayment) return;
    try {
      const res = await fetch(`${API_URL}/payments/${settlingPayment.id}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: Number(settleAmount),
          payment_method: settleMethod,
          reference_no: settleRef || undefined,
          notes: settleNotes || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const waNote =
          data.whatsapp?.status === 'sent'
            ? ' • Updated PDF sent on WhatsApp!'
            : data.whatsapp?.status === 'queued_manual'
              ? ' • Updated PDF ready for WhatsApp!'
              : '';
        notify('success', `${data.message}${waNote}`);
        setSettlingPayment(null);
        fetchSummary();
        fetchPayments();
        if (onGlobalRefresh) onGlobalRefresh();
      } else {
        notify('danger', data.message || 'Settlement failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleDeletePayment = async (id) => {
    if (!window.confirm('Delete this payment receipt permanently?')) return;
    try {
      const res = await fetch(`${API_URL}/payments/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', 'Payment deleted');
        fetchSummary();
        fetchPayments();
        if (onGlobalRefresh) onGlobalRefresh();
      } else {
        notify('danger', data.message || 'Delete failed');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleDownloadPdf = async (p) => {
    try {
      await downloadPdfWithAuth(`${API_URL}/payments/${p.id}/receipt.pdf`, token, `${p.receipt_no}.pdf`);
      notify('success', `Downloaded ${p.receipt_no}.pdf`);
    } catch {
      notify('danger', 'Failed to download PDF');
    }
  };

  const handleSendWhatsAppReceipt = async (p) => {
    try {
      const res = await fetch(`${API_URL}/whatsapp/receipt/send/${p.id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        if (data.result?.status === 'sent') {
          notify('success', data.message);
        } else if (data.result?.status === 'queued_manual') {
          notify('warning', data.message);
        } else {
          notify('danger', data.message || 'WhatsApp send failed');
        }
      } else {
        notify('danger', data.message || 'Failed to send on WhatsApp');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  const handleExportPayments = async () => {
    try {
      const params = new URLSearchParams();
      if (txSearch) params.set('search', txSearch);
      if (txStatus) params.set('status', txStatus);
      if (txMethod) params.set('method', txMethod);
      if (txFrom) params.set('from', txFrom);
      if (txTo) params.set('to', txTo);
      await downloadCsvWithAuth(
        `${API_URL}/payments/export?${params.toString()}`,
        token,
        `payments_${todayDateInput()}.csv`
      );
      notify('success', 'Payments CSV downloaded');
    } catch {
      notify('danger', 'Export failed');
    }
  };

  const handleMonthBarClick = (monthKey) => {
    if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return;
    const [yr, mo] = monthKey.split('-').map(Number);
    const from = `${yr}-${String(mo).padStart(2, '0')}-01`;
    const lastDay = new Date(yr, mo, 0).getDate();
    const to = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    setSubTab('transactions');
    setTxFrom(from);
    setTxTo(to);
    setTxPage(1);
  };

  const maxTrendValue = Math.max(...summary.monthlyTrend.map((m) => Number(m.collected || 0)), 1);
  const sixMonthTotal = summary.monthlyTrend.reduce((s, m) => s + Number(m.collected || 0), 0);
  const methodTotal = summary.methodBreakdown.reduce((s, m) => s + Number(m.total || 0), 0);

  let donutOffset = 0;
  const donutStops = [];
  const methodRows = summary.methodBreakdown.map((m, idx) => {
    const val = Number(m.total || 0);
    const pct = methodTotal > 0 ? (100 * val) / methodTotal : 0;
    const color = METHOD_COLORS[idx % METHOD_COLORS.length];
    if (pct > 0) {
      donutStops.push(`${color} ${donutOffset.toFixed(2)}% ${(donutOffset + pct).toFixed(2)}%`);
      donutOffset += pct;
    }
    return { ...m, val, pct, color };
  });

  const statCards = [
    {
      label: 'Collected Today',
      value: formatCurrency(summary.collectedToday),
      sub: `${summary.countToday} receipt(s) today`,
      tint: '#26cf98',
      pos: '0% 0%',
      onClick: () => {
        const today = todayDateInput();
        setSubTab('transactions');
        setTxFrom(today);
        setTxTo(today);
        setTxStatus('');
        setTxPage(1);
      },
    },
    {
      label: 'This Month',
      value: formatCurrency(summary.collectedThisMonth),
      sub: `${summary.countThisMonth} payment(s)`,
      tint: '#f3bb4a',
      pos: '100% 0%',
      onClick: () => {
        setSubTab('transactions');
        setTxStatus('');
        setTxMethod('');
        setTxFrom('');
        setTxTo('');
        setTxPage(1);
      },
    },
    {
      label: 'Pending Balance',
      value: formatCurrency(summary.totalPendingBalance),
      sub: `${summary.pendingMembersCount} member(s) due`,
      tint: '#efaf48',
      pos: '0% 100%',
      onClick: () => {
        setSubTab('dues');
        setDuesFilter('due');
        setDuesPage(1);
      },
    },
    {
      label: 'Overdue / Unrecorded',
      value: summary.overdueCount,
      sub: `${summary.unpaidActiveMembers} active with no receipt`,
      tint: '#f95652',
      pos: '100% 100%',
      onClick: () => {
        setSubTab('transactions');
        setTxStatus('overdue');
        setTxPage(1);
      },
    },
  ];

  const trendPeriodLabel =
    summary.monthlyTrend.length >= 2
      ? `${summary.monthlyTrend[0].month_label} – ${summary.monthlyTrend[summary.monthlyTrend.length - 1].month_label}`
      : 'Last 6 months';

  return (
    <div className={styles.paymentsView}>
      {/* 4-Card Revenue KPIs */}
      <section className={styles.payStats} aria-label="Payment summary">
        {statCards.map((c) => {
          const isLong = String(c.value).length > 7;
          return (
            <button
              key={c.label}
              type="button"
              className={styles.stat}
              style={{ '--tint': c.tint, '--pos': c.pos }}
              onClick={c.onClick}
            >
              <span className={styles.statLabel}>{c.label}</span>
              <b className={`${styles.metric} ${isLong ? styles.long : ''}`}>{c.value}</b>
              <small className={styles.statSub}>{c.sub}</small>
              <i className={styles.sculpture} aria-hidden="true" />
            </button>
          );
        })}
      </section>

      {/* Revenue Analytics Charts */}
      <div className={styles.billingCharts}>
        <section className={styles.chartCard}>
          <div className={styles.chartHead}>
            <h2>Monthly Revenue Trend</h2>
            <span className={styles.periodLabel}>
              <StudioIcon name="cal" size={15} />
              {trendPeriodLabel}
            </span>
          </div>
          <small className={styles.trendCaption}>
            {summary.monthlyTrend.length}-month collections ·{' '}
            <b>{formatCurrency(sixMonthTotal)}</b> (All-time: {formatCurrency(summary.totalCollected)})
          </small>

          {summary.monthlyTrend.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 0' }}>
              <p>Record payments to see your monthly revenue chart.</p>
            </div>
          ) : (
            <div className={styles.revenueBars}>
              {summary.monthlyTrend.map((m, idx) => {
                const val = Number(m.collected || 0);
                const ratio = maxTrendValue > 0 ? val / maxTrendValue : 0;
                const isCurrent = idx === summary.monthlyTrend.length - 1;
                return (
                  <button
                    key={m.month_key}
                    type="button"
                    className={`${styles.revenueColumn} ${isCurrent ? styles.current : ''} ${val === 0 ? styles.zero : ''}`}
                    style={{ '--amount': ratio }}
                    title={`Filter receipts for ${m.month_label}: ${formatCurrency(val)}`}
                    onClick={() => handleMonthBarClick(m.month_key)}
                  >
                    <b>{formatCurrency(val)}</b>
                    <span className={styles.bar} />
                    <small>{m.month_label}</small>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.chartCard}>
          <div className={styles.chartHead}>
            <h2>Payment Methods</h2>
            <small style={{ color: 'var(--text-muted)' }}>This month</small>
          </div>

          {methodRows.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 0' }}>
              <p>No collections recorded this month yet.</p>
            </div>
          ) : (
            <div className={styles.methodChart}>
              <div
                className={styles.donut}
                style={{
                  '--ring': donutStops.length
                    ? `conic-gradient(${donutStops.join(',')})`
                    : '#333',
                }}
              >
                <span>
                  <small>This month</small>
                  <b>{formatCurrency(methodTotal)}</b>
                </span>
              </div>

              <div className={styles.methodLegend}>
                {methodRows.map((m) => (
                  <button
                    key={m.payment_method}
                    type="button"
                    className={styles.methodRow}
                    style={{ '--c': m.color }}
                    onClick={() => {
                      setSubTab('transactions');
                      setTxMethod(m.payment_method);
                      setTxPage(1);
                    }}
                  >
                    <span className={styles.methodRowTop}>
                      {formatMethodLabel(m.payment_method)}
                      <b>{formatCurrency(m.val)}</b>
                    </span>
                    <small>
                      {Math.round(m.pct)}%
                      {m.count ? ` · ${m.count} payment${m.count === 1 ? '' : 's'}` : ''}
                    </small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Sub-tabs */}
      <div className={styles.billingSwitch}>
        <div className={styles.payTabs} role="group" aria-label="Payment views">
          <button
            type="button"
            aria-pressed={subTab === 'transactions'}
            onClick={() => setSubTab('transactions')}
          >
            <StudioIcon name="bill" size={17} />
            Transactions
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'dues'}
            onClick={() => setSubTab('dues')}
          >
            <StudioIcon name="users" size={17} />
            Member Dues Tracker
          </button>
        </div>

        <button type="button" onClick={() => onOpenNewPayment(null)} className="btn btn-primary">
          <StudioIcon name="plus" size={17} />
          Record Payment
        </button>
      </div>

      {/* TRANSACTIONS TAB */}
      {subTab === 'transactions' && (
        <section className={styles.ledger}>
          <div className={styles.ledgerHead}>
            <div>
              <h2>Payment Transactions &amp; Receipts</h2>
              <small>Complete billing ledger with partial balance settlements</small>
            </div>
            <button type="button" onClick={handleExportPayments} className="btn btn-secondary btn-sm">
              <StudioIcon name="download" size={15} />
              Export CSV
            </button>
          </div>

          <div className={styles.payFilters}>
            <div className={styles.search}>
              <StudioIcon name="search" size={17} />
              <input
                type="search"
                placeholder="Search receipt no, member name, ID, phone, or reference..."
                value={txSearch}
                onChange={(e) => {
                  setTxSearch(e.target.value);
                  setTxPage(1);
                }}
              />
            </div>

            <select
              value={txStatus}
              onChange={(e) => {
                setTxStatus(e.target.value);
                setTxPage(1);
              }}
              aria-label="Payment status"
            >
              <option value="">All Status</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="overdue">Overdue</option>
            </select>

            <select
              value={txMethod}
              onChange={(e) => {
                setTxMethod(e.target.value);
                setTxPage(1);
              }}
              aria-label="Payment method"
            >
              <option value="">All Methods</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI / GPay</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </select>

            <div className={styles.periodPick}>
              <input
                type="date"
                aria-label="From date"
                value={txFrom}
                onChange={(e) => {
                  setTxFrom(e.target.value);
                  setTxPage(1);
                }}
              />
              <span>–</span>
              <input
                type="date"
                aria-label="To date"
                value={txTo}
                onChange={(e) => {
                  setTxTo(e.target.value);
                  setTxPage(1);
                }}
              />
            </div>
          </div>

          <div className="table-wrapper" style={{ border: 'none', borderRadius: 0, borderTop: '1px solid var(--glass-border)' }}>
            {loading ? (
              <div className="empty-state">Loading transactions...</div>
            ) : payments.length === 0 ? (
              <div className="empty-state">
                <Receipt size={40} className="empty-state-icon" />
                <p>No payment transactions match your filters.</p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Receipt</th>
                    <th>Member</th>
                    <th>Plan &amp; Period</th>
                    <th>Due</th>
                    <th>Paid</th>
                    <th>Balance</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--primary)' }}>
                          {p.receipt_no}
                        </div>
                        <div className="member-sub">{formatDate(p.payment_date)}</div>
                      </td>
                      <td>
                        <div className="member-name">{p.full_name}</div>
                        <div className="member-sub">
                          {p.login_id ? `${p.login_id} • ` : ''}
                          {p.phone}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.plan_name}</div>
                        {Number(p.admission_fee || 0) > 0 && (
                          <div className="member-sub" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                            Incl. Admission Fee: {formatCurrency(p.admission_fee)}
                          </div>
                        )}
                        {p.period_start && p.period_end && (
                          <div className="member-sub">
                            {formatDate(p.period_start, { month: 'short', day: 'numeric' })} –{' '}
                            {formatDate(p.period_end, { month: 'short', day: 'numeric', year: 'numeric' })}
                          </div>
                        )}
                      </td>
                      <td className="tabular-nums">{formatCurrency(p.amount_due)}</td>
                      <td className="tabular-nums" style={{ color: 'var(--success)', fontWeight: 600 }}>
                        {formatCurrency(p.amount_paid)}
                      </td>
                      <td
                        className="tabular-nums"
                        style={{
                          color: Number(p.balance_due) > 0 ? 'var(--danger)' : 'var(--text-muted)',
                          fontWeight: Number(p.balance_due) > 0 ? 700 : 400,
                        }}
                      >
                        {formatCurrency(p.balance_due)}
                      </td>
                      <td>
                        <div>{formatMethodLabel(p.payment_method)}</div>
                        {p.reference_no && <div className="member-sub">{p.reference_no}</div>}
                      </td>
                      <td>
                        <span className={`badge ${p.is_overdue ? 'badge-overdue' : `badge-${p.payment_status}`}`}>
                          {p.is_overdue ? 'Overdue' : p.payment_status}
                        </span>
                      </td>
                      <td>
                        <div className="actions-cell">
                          {Number(p.balance_due) > 0 && (
                            <button
                              type="button"
                              onClick={() => handleOpenSettle(p)}
                              className="btn btn-soft-success btn-sm"
                              title="Settle Balance"
                            >
                              <CheckCircle size={13} /> Settle
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleSendWhatsAppReceipt(p)}
                            className="btn btn-soft-success btn-icon"
                            title="Send PDF Receipt on WhatsApp"
                          >
                            <MessageCircle size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(p)}
                            className="btn btn-secondary btn-icon"
                            title="Download PDF Receipt"
                          >
                            <FileDown size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onViewReceipt(p)}
                            className="btn btn-secondary btn-icon"
                            title="View / Print Receipt"
                          >
                            <Printer size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditPayment(p)}
                            className="btn btn-secondary btn-icon"
                            title="Edit Payment"
                          >
                            <Edit size={14} />
                          </button>
                          {userRole === 'owner' && (
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(p.id)}
                              className="btn btn-soft-danger btn-icon"
                              title="Delete Payment"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {txPagination.total > 0 && (
            <div className={styles.ledgerPaging}>
              <div>
                Total receipts: <strong>{txPagination.total}</strong>
              </div>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={txPagination.page <= 1}
                  onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={15} /> Prev
                </button>
                <span style={{ padding: '0 8px', fontWeight: 600 }}>
                  Page {txPagination.page} / {txPagination.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={txPagination.page >= txPagination.totalPages}
                  onClick={() => setTxPage((p) => Math.min(txPagination.totalPages, p + 1))}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* MEMBER DUES TRACKER TAB */}
      {subTab === 'dues' && (
        <section className={styles.ledger}>
          <div className={styles.ledgerHead}>
            <div>
              <h2>Member-Wise Dues &amp; Renewal Tracker</h2>
              <small>Quickly spot pending balances, expiring memberships, and members without payment records</small>
            </div>
          </div>

          <div className={`${styles.payFilters} ${styles.balances}`}>
            <div className={styles.search}>
              <StudioIcon name="search" size={17} />
              <input
                type="search"
                placeholder="Search member name, ID, or phone..."
                value={duesSearch}
                onChange={(e) => {
                  setDuesSearch(e.target.value);
                  setDuesPage(1);
                }}
              />
            </div>
            <select
              value={duesFilter}
              onChange={(e) => {
                setDuesFilter(e.target.value);
                setDuesPage(1);
              }}
              aria-label="Member dues filter"
            >
              <option value="">All Members</option>
              <option value="due">With Balance Due</option>
              <option value="no_payment">No Payment Recorded</option>
              <option value="expiring">Expiring Soon</option>
              <option value="expired">Expired</option>
              <option value="paid">Fully Paid</option>
            </select>
          </div>

          <div className="table-wrapper" style={{ border: 'none', borderRadius: 0, borderTop: '1px solid var(--glass-border)' }}>
            {loading ? (
              <div className="empty-state">Loading dues tracker...</div>
            ) : dues.length === 0 ? (
              <div className="empty-state">
                <CheckCircle size={40} className="empty-state-icon" />
                <p>No members match the selected dues filter.</p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Plan &amp; Expiry</th>
                    <th>Total Paid</th>
                    <th>Pending Balance</th>
                    <th>Last Payment</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {dues.map((d) => (
                    <tr key={d.member_id}>
                      <td>
                        <div className="member-name">{d.full_name}</div>
                        <div className="member-sub">
                          {d.login_id && <span className="login-id-pill">{d.login_id}</span>} {d.phone}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{d.membership_type}</div>
                        <div className="member-sub">Exp: {formatDate(d.expiry_date)}</div>
                      </td>
                      <td className="tabular-nums" style={{ color: 'var(--success)', fontWeight: 600 }}>
                        {formatCurrency(d.total_paid)}
                      </td>
                      <td
                        className="tabular-nums"
                        style={{
                          color: d.pending_balance > 0 ? 'var(--danger)' : 'var(--text-muted)',
                          fontWeight: d.pending_balance > 0 ? 700 : 400,
                        }}
                      >
                        {formatCurrency(d.pending_balance)}
                      </td>
                      <td>{d.last_payment_date ? formatDate(d.last_payment_date) : 'Never'}</td>
                      <td>
                        <span className={`badge badge-${d.overall_status}`}>{d.overall_status}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNewPayment({
                              id: d.member_id,
                              full_name: d.full_name,
                              membership_type: d.membership_type,
                              expiry_date: d.expiry_date,
                              pending_balance: d.pending_balance,
                              payment_count: d.payment_count,
                            })
                          }
                          className="btn btn-primary btn-sm"
                        >
                          <CreditCard size={13} /> Collect / Renew
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {duesPagination.total > 0 && (
            <div className={styles.ledgerPaging}>
              <div>
                Showing <strong>{dues.length}</strong> of <strong>{duesPagination.total}</strong> members
              </div>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={duesPagination.page <= 1}
                  onClick={() => setDuesPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={15} /> Prev
                </button>
                <span style={{ padding: '0 8px', fontWeight: 600 }}>
                  Page {duesPagination.page} / {duesPagination.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={duesPagination.page >= duesPagination.totalPages}
                  onClick={() => setDuesPage((p) => Math.min(duesPagination.totalPages, p + 1))}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Settle Partial Balance Modal */}
      {settlingPayment && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h2>Settle Balance</h2>
              <button type="button" onClick={() => setSettlingPayment(null)} className="close-btn">
                <X size={20} />
              </button>
            </div>
            <div className="info-box" style={{ marginBottom: '16px', fontSize: '0.86rem' }}>
              <div>
                <strong>{settlingPayment.full_name}</strong> ({settlingPayment.receipt_no})
              </div>
              <div style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>
                Remaining balance:{' '}
                <strong style={{ color: 'var(--danger)' }}>
                  {formatCurrency(settlingPayment.balance_due)}
                </strong>
              </div>
            </div>
            <form onSubmit={handleSettleSubmit}>
              <div className="form-group">
                <label>Amount Received *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max={settlingPayment.balance_due}
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Payment Method *</label>
                <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI / GPay</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="form-group">
                <label>Referred By / Reference (Optional)</label>
                <input
                  type="text"
                  value={settleRef}
                  onChange={(e) => setSettleRef(e.target.value)}
                  placeholder="e.g. Name of person who referred"
                />
              </div>
              <div className="form-group">
                <label>Notes</label>
                <input
                  type="text"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  placeholder="Optional remark"
                />
              </div>
              <div className="modal-footer">
                <button type="button" onClick={() => setSettlingPayment(null)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn btn-success">
                  Record Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
