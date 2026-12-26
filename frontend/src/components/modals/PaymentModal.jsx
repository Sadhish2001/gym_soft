import React, { useState, useEffect, useCallback } from 'react';
import { X, AlertCircle, CheckCircle } from 'lucide-react';
import {
  todayDateInput,
  addDaysToDateInput,
  formatDateInput,
  formatDate,
  formatCurrency
} from '../../utils/formatters';

export default function PaymentModal({
  isOpen,
  members = [],
  plans = [],
  token,
  API_URL,
  notify,
  initialMember = null,
  editingPayment = null,
  onSettled,
  onClose,
  onSubmit
}) {
  const [mode, setMode] = useState('new'); // 'settle' | 'new'
  const [pendingInvoices, setPendingInvoices] = useState([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [loadingDues, setLoadingDues] = useState(false);
  const [settling, setSettling] = useState(false);

  const [settleForm, setSettleForm] = useState({
    amount: '',
    payment_method: 'cash',
    reference_no: '',
    notes: ''
  });

  const [form, setForm] = useState({
    member_id: '',
    plan_slug: 'monthly',
    plan_name: 'Monthly Plan',
    amount_due: 1000,
    amount_paid: 1000,
    payment_method: 'cash',
    payment_date: todayDateInput(),
    due_date: '',
    period_start: todayDateInput(),
    period_end: addDaysToDateInput(todayDateInput(), 30),
    reference_no: '',
    notes: '',
    renew_membership: true
  });

  const loadMemberPendingDues = useCallback(async (memberId, preferSettle = true) => {
    if (!memberId || !token || !API_URL) {
      setPendingInvoices([]);
      setSelectedInvoiceId('');
      setMode('new');
      return;
    }
    setLoadingDues(true);
    try {
      const res = await fetch(`${API_URL}/payments/member/${memberId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const openInvoices = (data.payments || []).filter((p) => Number(p.balance_due) > 0);
        setPendingInvoices(openInvoices);
        if (openInvoices.length > 0) {
          const first = openInvoices[0];
          setSelectedInvoiceId(String(first.id));
          setSettleForm({
            amount: String(Number(first.balance_due)),
            payment_method: first.payment_method || 'cash',
            reference_no: '',
            notes: ''
          });
          if (preferSettle) setMode('settle');
        } else {
          setSelectedInvoiceId('');
          setMode('new');
        }
      } else {
        setPendingInvoices([]);
        setSelectedInvoiceId('');
        setMode('new');
      }
    } catch {
      setPendingInvoices([]);
      setSelectedInvoiceId('');
      setMode('new');
    } finally {
      setLoadingDues(false);
    }
  }, [API_URL, token]);

  useEffect(() => {
    if (!isOpen) return;

    if (editingPayment) {
      setMode('new');
      setPendingInvoices([]);
      setSelectedInvoiceId('');
      setForm({
        member_id: String(editingPayment.member_id),
        plan_slug: editingPayment.plan_slug || 'monthly',
        plan_name: editingPayment.plan_name || 'Monthly Plan',
        amount_due: Number(editingPayment.amount_due || 0),
        amount_paid: Number(editingPayment.amount_paid || 0),
        payment_method: editingPayment.payment_method || 'cash',
        payment_date: formatDateInput(editingPayment.payment_date) || todayDateInput(),
        due_date: formatDateInput(editingPayment.due_date) || '',
        period_start: formatDateInput(editingPayment.period_start) || '',
        period_end: formatDateInput(editingPayment.period_end) || '',
        reference_no: editingPayment.reference_no || '',
        notes: editingPayment.notes || '',
        renew_membership: false
      });
      return;
    }

    const memberId = initialMember ? String(initialMember.id || initialMember.member_id) : '';
    const planSlug = initialMember?.membership_type || 'monthly';
    const plan = plans.find((p) => p.slug === planSlug) || plans[0];
    const today = todayDateInput();
    const start =
      initialMember?.expiry_date && formatDateInput(initialMember.expiry_date) > today
        ? formatDateInput(initialMember.expiry_date)
        : today;
    const days = plan ? Number(plan.duration_days) : 30;
    const price = plan ? Number(plan.price) : 1000;

    setForm({
      member_id: memberId,
      plan_slug: planSlug,
      plan_name: plan ? plan.name : `${planSlug.charAt(0).toUpperCase() + planSlug.slice(1)} Plan`,
      amount_due: price,
      amount_paid: price,
      payment_method: 'cash',
      payment_date: today,
      due_date: '',
      period_start: start,
      period_end: addDaysToDateInput(start, days),
      reference_no: '',
      notes: '',
      renew_membership: true
    });

    if (memberId) {
      loadMemberPendingDues(memberId, true);
    } else {
      setPendingInvoices([]);
      setSelectedInvoiceId('');
      setMode('new');
    }
  }, [isOpen, initialMember, editingPayment, plans, loadMemberPendingDues]);

  if (!isOpen) return null;

  const selectedInvoice = pendingInvoices.find((p) => String(p.id) === String(selectedInvoiceId)) || null;
  const totalPendingForMember = pendingInvoices.reduce((s, p) => s + Number(p.balance_due || 0), 0);

  const handlePlanChange = (slug) => {
    const plan = plans.find((p) => p.slug === slug);
    const days = plan ? Number(plan.duration_days) : slug === 'quarterly' ? 90 : slug === 'yearly' ? 365 : 30;
    const price = plan ? Number(plan.price) : form.amount_due;
    const start = form.period_start || todayDateInput();
    setForm((p) => ({
      ...p,
      plan_slug: slug,
      plan_name: plan ? plan.name : p.plan_name,
      amount_due: price,
      amount_paid: price,
      period_end: addDaysToDateInput(start, days)
    }));
  };

  const handlePeriodStartChange = (newStart) => {
    const plan = plans.find((p) => p.slug === form.plan_slug);
    const days = plan ? Number(plan.duration_days) : 30;
    setForm((p) => ({
      ...p,
      period_start: newStart,
      period_end: newStart ? addDaysToDateInput(newStart, days) : p.period_end
    }));
  };

  const handleMemberChange = (memberId) => {
    const m = members.find((mem) => String(mem.id) === memberId);
    const today = todayDateInput();
    const start = m?.expiry_date && formatDateInput(m.expiry_date) > today ? formatDateInput(m.expiry_date) : today;
    setForm((p) => ({ ...p, member_id: memberId, period_start: start }));
    if (m) {
      const plan = plans.find((pl) => pl.slug === m.membership_type);
      const days = plan ? Number(plan.duration_days) : 30;
      const price = plan ? Number(plan.price) : form.amount_due;
      setForm((p) => ({
        ...p,
        member_id: memberId,
        plan_slug: m.membership_type,
        plan_name: plan ? plan.name : p.plan_name,
        amount_due: price,
        amount_paid: price,
        period_start: start,
        period_end: addDaysToDateInput(start, days)
      }));
    }
    loadMemberPendingDues(memberId, true);
  };

  const handleSelectInvoice = (invId) => {
    setSelectedInvoiceId(invId);
    const inv = pendingInvoices.find((p) => String(p.id) === String(invId));
    if (inv) {
      setSettleForm((s) => ({
        ...s,
        amount: String(Number(inv.balance_due)),
        payment_method: inv.payment_method || s.payment_method
      }));
    }
  };

  const handleSettleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setSettling(true);
    try {
      const res = await fetch(`${API_URL}/payments/${selectedInvoice.id}/settle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          amount: Number(settleForm.amount),
          payment_method: settleForm.payment_method,
          reference_no: settleForm.reference_no || undefined,
          notes: settleForm.notes || undefined
        })
      });
      const data = await res.json();
      if (res.ok) {
        const waNote =
          data.whatsapp?.status === 'sent'
            ? ' • Updated PDF sent automatically on WhatsApp!'
            : data.whatsapp?.status === 'failed'
              ? ' • Link WhatsApp QR to auto-send PDF.'
              : '';
        if (notify) notify('success', `${data.message}${waNote}`);
        if (onSettled) onSettled(data.payment);
      } else if (notify) {
        notify('danger', data.message || 'Settlement failed');
      }
    } catch {
      if (notify) notify('danger', 'Server connection error');
    } finally {
      setSettling(false);
    }
  };

  const handleNewSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  const balance = Math.max(0, Number(form.amount_due || 0) - Number(form.amount_paid || 0));
  const settleRemaining = selectedInvoice
    ? Math.max(0, Number((Number(selectedInvoice.balance_due) - Number(settleForm.amount || 0)).toFixed(2)))
    : 0;

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '620px' }}>
        <div className="modal-header">
          <h2>
            {editingPayment
              ? `Edit Payment (${editingPayment.receipt_no})`
              : mode === 'settle'
                ? 'Settle Pending Balance'
                : 'Record Payment / Renewal'}
          </h2>
          <button type="button" onClick={onClose} className="close-btn">
            <X size={20} />
          </button>
        </div>

        {/* Member Selector */}
        <div className="form-group">
          <label htmlFor="pMember">Member *</label>
          <select
            id="pMember"
            required
            disabled={Boolean(editingPayment)}
            value={form.member_id}
            onChange={(e) => handleMemberChange(e.target.value)}
          >
            <option value="">Select a member...</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name} {m.login_id ? `(${m.login_id})` : ''} — {m.phone}
                {Number(m.pending_balance) > 0 ? ` • Due ${formatCurrency(m.pending_balance)}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Mode Switcher when member has pending balance */}
        {!editingPayment && pendingInvoices.length > 0 && (
          <div style={{ marginBottom: '16px' }}>
            <div className="alert alert-warning" style={{ marginBottom: '10px', fontSize: '0.84rem' }}>
              <AlertCircle size={17} />
              <span>
                This member has an unpaid balance of <strong className="tabular-nums">{formatCurrency(totalPendingForMember)}</strong> across {pendingInvoices.length} receipt(s).
              </span>
            </div>
            <div className="subtabs-bar" style={{ marginBottom: 0, width: '100%' }}>
              <button
                type="button"
                className={`subtab-btn ${mode === 'settle' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMode('settle')}
              >
                Settle Pending Due ({formatCurrency(totalPendingForMember)})
              </button>
              <button
                type="button"
                className={`subtab-btn ${mode === 'new' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMode('new')}
              >
                New Payment / Renewal
              </button>
            </div>
          </div>
        )}

        {loadingDues && (
          <div className="member-sub" style={{ marginBottom: '12px' }}>Checking member balance...</div>
        )}

        {/* SETTLE EXISTING DUE FORM */}
        {!editingPayment && mode === 'settle' && selectedInvoice ? (
          <form onSubmit={handleSettleSubmit}>
            {pendingInvoices.length > 1 && (
              <div className="form-group">
                <label htmlFor="invSelect">Select Receipt to Settle *</label>
                <select
                  id="invSelect"
                  value={selectedInvoiceId}
                  onChange={(e) => handleSelectInvoice(e.target.value)}
                >
                  {pendingInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.receipt_no} — {inv.plan_name} (Balance: {formatCurrency(inv.balance_due)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="info-box" style={{ marginBottom: '14px', fontSize: '0.86rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                <div>
                  <strong style={{ color: 'var(--primary)' }}>{selectedInvoice.receipt_no}</strong> • {selectedInvoice.plan_name}
                </div>
                <span className="member-sub">{formatDate(selectedInvoice.payment_date)}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginTop: '10px' }}>
                <div>
                  <div className="member-sub">ORIGINAL DUE</div>
                  <strong className="tabular-nums">{formatCurrency(selectedInvoice.amount_due)}</strong>
                </div>
                <div>
                  <div className="member-sub">ALREADY PAID</div>
                  <strong className="tabular-nums" style={{ color: 'var(--success)' }}>
                    {formatCurrency(selectedInvoice.amount_paid)}
                  </strong>
                </div>
                <div>
                  <div className="member-sub">PENDING DUE</div>
                  <strong className="tabular-nums" style={{ color: 'var(--danger)' }}>
                    {formatCurrency(selectedInvoice.balance_due)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="sAmt">Amount Paying Now *</label>
                <input
                  id="sAmt"
                  type="number"
                  min="1"
                  max={selectedInvoice.balance_due}
                  step="0.01"
                  required
                  value={settleForm.amount}
                  onChange={(e) => setSettleForm((s) => ({ ...s, amount: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label htmlFor="sMethod">Payment Method *</label>
                <select
                  id="sMethod"
                  value={settleForm.payment_method}
                  onChange={(e) => setSettleForm((s) => ({ ...s, payment_method: e.target.value }))}
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI / GPay</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div className="info-box" style={{
              marginTop: '14px',
              marginBottom: '14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              background: settleRemaining > 0 ? 'var(--warning-bg)' : 'var(--success-bg)',
              borderColor: settleRemaining > 0 ? 'var(--warning-border)' : 'var(--success-border)'
            }}>
              <span style={{ fontWeight: 600, fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle size={15} color={settleRemaining > 0 ? 'var(--warning)' : 'var(--success)'} />
                {settleRemaining > 0
                  ? 'After this payment (Partial — still pending)'
                  : 'After this payment: Will be Paid in Full'}
              </span>
              <strong className="tabular-nums" style={{ color: settleRemaining > 0 ? 'var(--warning)' : 'var(--success)' }}>
                New Balance: {formatCurrency(settleRemaining)}
              </strong>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="sRef">Referred By / Reference (Optional)</label>
                <input
                  id="sRef"
                  type="text"
                  value={settleForm.reference_no}
                  onChange={(e) => setSettleForm((s) => ({ ...s, reference_no: e.target.value }))}
                  placeholder="e.g. Name of person who referred"
                />
              </div>
              <div className="form-group">
                <label htmlFor="sNotes">Notes (Optional)</label>
                <input
                  id="sNotes"
                  type="text"
                  value={settleForm.notes}
                  onChange={(e) => setSettleForm((s) => ({ ...s, notes: e.target.value }))}
                  placeholder="e.g. Balance cleared"
                />
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" onClick={onClose} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={settling} className="btn btn-success">
                {settling ? 'Saving...' : `Collect ${formatCurrency(settleForm.amount || 0)} & Clear Due`}
              </button>
            </div>
          </form>
        ) : (
          /* NEW PAYMENT / RENEWAL FORM */
          <form onSubmit={handleNewSubmit}>
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="pPlan">Plan</label>
                <select
                  id="pPlan"
                  value={form.plan_slug}
                  onChange={(e) => handlePlanChange(e.target.value)}
                >
                  {plans.length > 0 ? (
                    plans
                      .filter((pl) => Boolean(pl.is_active) || pl.slug === form.plan_slug)
                      .map((pl) => (
                        <option key={pl.slug} value={pl.slug}>
                          {pl.name}
                        </option>
                      ))
                  ) : (
                    <>
                      <option value="monthly">Monthly Plan</option>
                      <option value="quarterly">Quarterly Plan</option>
                      <option value="yearly">Yearly Plan</option>
                      <option value="student">Student Plan</option>
                    </>
                  )}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="pPlanName">Description / Label *</label>
                <input
                  id="pPlanName"
                  type="text"
                  required
                  value={form.plan_name}
                  onChange={(e) => setForm((p) => ({ ...p, plan_name: e.target.value }))}
                  placeholder="e.g. Monthly Plan, Personal Training"
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="pDue">Amount Due *</label>
                <input
                  id="pDue"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.amount_due}
                  onChange={(e) => setForm((p) => ({ ...p, amount_due: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label htmlFor="pPaid">Amount Paid *</label>
                <input
                  id="pPaid"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.amount_paid}
                  onChange={(e) => setForm((p) => ({ ...p, amount_paid: e.target.value }))}
                />
              </div>
            </div>

            <div className="info-box" style={{
              marginBottom: '14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: balance > 0 ? 'var(--warning-bg)' : 'var(--success-bg)',
              borderColor: balance > 0 ? 'var(--warning-border)' : 'var(--success-border)'
            }}>
              <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                {balance > 0 ? (Number(form.amount_paid) > 0 ? 'Partial Payment' : 'Pending / Unpaid') : 'Paid in Full'}
              </span>
              <strong className="tabular-nums" style={{ color: balance > 0 ? 'var(--warning)' : 'var(--success)' }}>
                Balance Due: {formatCurrency(balance)}
              </strong>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="pMethod">Payment Method *</label>
                <select
                  id="pMethod"
                  value={form.payment_method}
                  onChange={(e) => setForm((p) => ({ ...p, payment_method: e.target.value }))}
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI / GPay</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="pDate">Payment Date *</label>
                <input
                  id="pDate"
                  type="date"
                  required
                  value={form.payment_date}
                  onChange={(e) => setForm((p) => ({ ...p, payment_date: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="pStart">Coverage Start</label>
                <input
                  id="pStart"
                  type="date"
                  value={form.period_start}
                  onChange={(e) => handlePeriodStartChange(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="pEnd">Coverage End</label>
                <input
                  id="pEnd"
                  type="date"
                  value={form.period_end}
                  onChange={(e) => setForm((p) => ({ ...p, period_end: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="pRef">Referred By / Reference (Optional)</label>
                <input
                  id="pRef"
                  type="text"
                  value={form.reference_no}
                  onChange={(e) => setForm((p) => ({ ...p, reference_no: e.target.value }))}
                  placeholder="e.g. Name of person who referred"
                />
              </div>
              {balance > 0 && (
                <div className="form-group">
                  <label htmlFor="pDueDate">Balance Due Date</label>
                  <input
                    id="pDueDate"
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))}
                  />
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="pNotes">Notes</label>
              <input
                id="pNotes"
                type="text"
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Optional remarks"
              />
            </div>

            {!editingPayment && (
              <div className="info-box">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.renew_membership}
                    onChange={(e) => setForm((p) => ({ ...p, renew_membership: e.target.checked }))}
                  />
                  <span>Extend member expiry date to Coverage End &amp; mark Active</span>
                </label>
              </div>
            )}

            <div className="modal-footer">
              <button type="button" onClick={onClose} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editingPayment ? 'Update Payment' : 'Save Payment'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
