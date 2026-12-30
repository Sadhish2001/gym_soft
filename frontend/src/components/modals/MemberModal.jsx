import React, { useState, useEffect, useRef } from 'react';
import { X, Fingerprint } from 'lucide-react';
import {
  todayDateInput,
  formatDateInput,
  addDaysToDateInput,
  formatPlanLabel,
  formatCurrency
} from '../../utils/formatters';

const computeInitialFees = (plan, useAdmission, globalAdmissionFee) => {
  const planPrice = plan ? Number(plan.price || 0) : 1000;
  const globalAdm = Number(globalAdmissionFee || 0);
  const appliedAdmission = useAdmission ? globalAdm : 0;
  const totalDue = Number((planPrice + appliedAdmission).toFixed(2));
  return { planPrice, globalAdm, appliedAdmission, totalDue };
};

export default function MemberModal({
  isOpen,
  editingMember,
  plans = [],
  admissionFee = 0,
  onClose,
  onSubmit
}) {
  const [recordInitialPayment, setRecordInitialPayment] = useState(false);
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    phone: '',
    biometric_id: '',
    status: 'active',
    membership_type: 'monthly',
    join_date: todayDateInput(),
    expiry_date: addDaysToDateInput(todayDateInput(), 30),
    apply_admission_fee: true,
    admission_fee: 0,
    amount_due: 1000,
    amount_paid: 1000,
    payment_method: 'cash',
    due_date: '',
    reference_no: ''
  });

  const activePlans = plans.filter((p) => Boolean(p.is_active) || p.slug === formData.membership_type);
  const plansRef = useRef(plans);
  plansRef.current = plans;
  const admissionFeeRef = useRef(admissionFee);
  admissionFeeRef.current = admissionFee;

  useEffect(() => {
    if (!isOpen) return;
    const currentPlans = plansRef.current;
    const currentAdmFee = Number(admissionFeeRef.current || 0);

    if (editingMember) {
      setRecordInitialPayment(false);
      const existingPlan = currentPlans.find((p) => p.slug === editingMember.membership_type);
      setFormData({
        full_name: editingMember.full_name || '',
        email: editingMember.email || '',
        phone: editingMember.phone || '',
        biometric_id: editingMember.biometric_id || '',
        status: editingMember.status || 'active',
        membership_type: editingMember.membership_type || (currentPlans[0]?.slug || 'monthly'),
        join_date: formatDateInput(editingMember.join_date),
        expiry_date: formatDateInput(editingMember.expiry_date),
        apply_admission_fee: editingMember.apply_admission_fee === undefined ? true : Boolean(Number(editingMember.apply_admission_fee)),
        admission_fee: 0,
        amount_due: existingPlan ? Number(existingPlan.price) : 0,
        amount_paid: existingPlan ? Number(existingPlan.price) : 0,
        payment_method: 'cash',
        due_date: '',
        reference_no: ''
      });
    } else {
      const today = todayDateInput();
      const defaultPlan =
        currentPlans.find((p) => Boolean(p.is_active) && p.slug === 'monthly') ||
        currentPlans.find((p) => Boolean(p.is_active)) ||
        currentPlans[0];
      const slug = defaultPlan ? defaultPlan.slug : 'monthly';
      const days = defaultPlan ? Number(defaultPlan.duration_days) : 30;
      const { appliedAdmission, totalDue } = computeInitialFees(defaultPlan, true, currentAdmFee);
      setRecordInitialPayment(false);
      setFormData({
        full_name: '',
        email: '',
        phone: '',
        biometric_id: '',
        status: 'active',
        membership_type: slug,
        join_date: today,
        expiry_date: addDaysToDateInput(today, days),
        apply_admission_fee: true,
        admission_fee: appliedAdmission,
        amount_due: totalDue,
        amount_paid: totalDue,
        payment_method: 'cash',
        due_date: '',
        reference_no: ''
      });
    }
  }, [isOpen, editingMember]);

  useEffect(() => {
    if (!isOpen || editingMember) return;
    const plan = plansRef.current.find((p) => p.slug === formData.membership_type);
    const { appliedAdmission, totalDue } = computeInitialFees(plan, formData.apply_admission_fee, admissionFee);
    setFormData((prev) => {
      if (Number(prev.admission_fee || 0) === appliedAdmission && Number(prev.amount_due) === totalDue) {
        return prev;
      }
      return {
        ...prev,
        admission_fee: appliedAdmission,
        amount_due: totalDue,
        amount_paid: totalDue
      };
    });
  }, [admissionFee, isOpen, editingMember, formData.membership_type, formData.apply_admission_fee]);

  if (!isOpen) return null;

  const selectedPlan = plans.find((p) => p.slug === formData.membership_type);
  const selectedPlanPrice = selectedPlan ? Number(selectedPlan.price || 0) : 0;
  const globalAdmissionFee = Number(admissionFee || 0);
  const appliedAdmissionFee = formData.apply_admission_fee ? globalAdmissionFee : 0;
  const totalJoiningFee = Number((selectedPlanPrice + appliedAdmissionFee).toFixed(2));

  const handlePlanOrJoinChange = (newJoin, newPlanSlug) => {
    const plan = plans.find((p) => p.slug === newPlanSlug);
    const days = plan
      ? Number(plan.duration_days)
      : newPlanSlug === 'quarterly'
        ? 90
        : newPlanSlug === 'yearly'
          ? 365
          : 30;
    const { appliedAdmission, totalDue } = computeInitialFees(plan, formData.apply_admission_fee, globalAdmissionFee);

    setFormData((prev) => ({
      ...prev,
      join_date: newJoin,
      membership_type: newPlanSlug,
      expiry_date: !editingMember && newJoin ? addDaysToDateInput(newJoin, days) : prev.expiry_date,
      admission_fee: !editingMember ? appliedAdmission : prev.admission_fee,
      amount_due: !editingMember && plan ? totalDue : prev.amount_due,
      amount_paid: !editingMember && plan ? totalDue : prev.amount_paid
    }));
  };

  const handleToggleAdmissionFee = (checked) => {
    const { appliedAdmission, totalDue } = computeInitialFees(selectedPlan, checked, globalAdmissionFee);
    setFormData((prev) => ({
      ...prev,
      apply_admission_fee: checked,
      admission_fee: appliedAdmission,
      amount_due: selectedPlan ? totalDue : prev.amount_due,
      amount_paid: selectedPlan ? totalDue : prev.amount_paid
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(formData, !editingMember && recordInitialPayment);
  };

  const balance = Math.max(0, Number(formData.amount_due || 0) - Number(formData.amount_paid || 0));

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '640px' }}>
        <div className="modal-header">
          <h2>{editingMember ? 'Edit Gym Member' : 'Register New Member'}</h2>
          <button type="button" onClick={onClose} className="close-btn">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off">
          <div className="form-group">
            <label htmlFor="mName">Full Name *</label>
            <input
              id="mName"
              type="text"
              required
              autoComplete="off"
              value={formData.full_name}
              onChange={(e) => setFormData((p) => ({ ...p, full_name: e.target.value }))}
              placeholder="Enter member's full name"
            />
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="mPhone">Phone Number *</label>
              <input
                id="mPhone"
                type="tel"
                required
                autoComplete="off"
                value={formData.phone}
                onChange={(e) => setFormData((p) => ({ ...p, phone: e.target.value }))}
                placeholder="e.g. 9876543210"
              />
            </div>
            <div className="form-group">
              <label htmlFor="mEmail">Email Address (Optional)</label>
              <input
                id="mEmail"
                name="member_email_optional"
                type="email"
                autoComplete="off"
                value={formData.email}
                onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                placeholder="e.g. member@email.com (optional)"
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="mBioId">Biometric ID / Machine Enroll ID (Optional)</label>
            <div className="input-with-icon">
              <Fingerprint size={17} className="input-icon" />
              <input
                id="mBioId"
                type="text"
                autoComplete="off"
                value={formData.biometric_id}
                onChange={(e) => setFormData((p) => ({ ...p, biometric_id: e.target.value }))}
                placeholder="e.g. 101 or BIO-101 (ID from fingerprint/face machine)"
              />
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Used to automatically calculate Check-In &amp; Check-Out when the member scans on the biometric machine.
            </div>
          </div>

          {editingMember ? (
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="mPlan">Membership Plan *</label>
                <select
                  id="mPlan"
                  value={formData.membership_type}
                  onChange={(e) => handlePlanOrJoinChange(formData.join_date, e.target.value)}
                >
                  {activePlans.length > 0 ? (
                    activePlans.map((pl) => (
                      <option key={pl.slug} value={pl.slug}>
                        {pl.name}
                      </option>
                    ))
                  ) : (
                    <option value={formData.membership_type}>
                      {formatPlanLabel(formData.membership_type, plans)}
                    </option>
                  )}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="mStatus">Membership Status *</label>
                <select
                  id="mStatus"
                  value={formData.status}
                  onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="active">Active</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="form-group">
              <label htmlFor="mPlan">Membership Plan *</label>
              <select
                id="mPlan"
                value={formData.membership_type}
                onChange={(e) => handlePlanOrJoinChange(formData.join_date, e.target.value)}
              >
                {activePlans.length > 0 ? (
                  activePlans.map((pl) => (
                    <option key={pl.slug} value={pl.slug}>
                      {pl.name}
                    </option>
                  ))
                ) : (
                  <option value={formData.membership_type}>
                    {formatPlanLabel(formData.membership_type, plans)}
                  </option>
                )}
              </select>
            </div>
          )}

          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="mJoin">Join Date *</label>
              <input
                id="mJoin"
                type="date"
                required
                value={formData.join_date}
                onChange={(e) => handlePlanOrJoinChange(e.target.value, formData.membership_type)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="mExpiry">Expiry Date *</label>
              <input
                id="mExpiry"
                type="date"
                required
                value={formData.expiry_date}
                onChange={(e) => setFormData((p) => ({ ...p, expiry_date: e.target.value }))}
              />
            </div>
          </div>

          {!editingMember && (
            <div
              className="info-box"
              style={{
                marginTop: '6px',
                marginBottom: '12px',
                background: formData.apply_admission_fee && globalAdmissionFee > 0 ? 'var(--primary-light)' : 'var(--bg-tertiary)',
                borderColor: formData.apply_admission_fee && globalAdmissionFee > 0 ? 'var(--primary-border)' : 'var(--glass-border)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={formData.apply_admission_fee}
                    onChange={(e) => handleToggleAdmissionFee(e.target.checked)}
                  />
                  <span>
                    Apply One-Time Admission Fee ({formatCurrency(globalAdmissionFee)})
                  </span>
                </label>
                <span className={`badge ${formData.apply_admission_fee && globalAdmissionFee > 0 ? 'badge-info' : 'badge-neutral'}`}>
                  {globalAdmissionFee === 0
                    ? 'Not Set in Plans'
                    : formData.apply_admission_fee
                      ? 'Included'
                      : 'Waived'}
                </span>
              </div>
              <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span>Plan Fee: <strong className="tabular-nums">{formatCurrency(selectedPlanPrice)}</strong></span>
                <span>+</span>
                <span>
                  Admission Fee:{' '}
                  <strong className="tabular-nums">
                    {formatCurrency(appliedAdmissionFee)}
                  </strong>
                </span>
                <span>=</span>
                <span style={{ color: 'var(--primary)', fontWeight: 700 }}>
                  Total Joining Fee: <span className="tabular-nums">{formatCurrency(totalJoiningFee)}</span>
                </span>
              </div>
            </div>
          )}

          {editingMember && Number(editingMember.payment_count || 0) === 0 && globalAdmissionFee > 0 && (
            <div className="info-box" style={{ marginTop: '6px', marginBottom: '12px' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={formData.apply_admission_fee}
                  onChange={(e) => handleToggleAdmissionFee(e.target.checked)}
                />
                <span>
                  Apply One-Time Admission Fee ({formatCurrency(globalAdmissionFee)}) on first payment
                </span>
              </label>
            </div>
          )}

          {!editingMember && (
            <div className="info-box" style={{ marginTop: '6px' }}>
              <label className="checkbox-row" style={{ marginBottom: recordInitialPayment ? '14px' : 0 }}>
                <input
                  type="checkbox"
                  checked={recordInitialPayment}
                  onChange={(e) => setRecordInitialPayment(e.target.checked)}
                />
                <span>Record initial membership payment now</span>
              </label>

              {recordInitialPayment && (
                <>
                  <div className="form-grid">
                    <div className="form-group">
                      <label htmlFor="initDue">
                        {appliedAdmissionFee > 0
                          ? 'Plan + Admission Fee / Amount Due'
                          : 'Plan Fee / Amount Due'}
                      </label>
                      <input
                        id="initDue"
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.amount_due}
                        onChange={(e) => setFormData((p) => ({ ...p, amount_due: e.target.value }))}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="initPaid">Amount Paid Now</label>
                      <input
                        id="initPaid"
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.amount_paid}
                        onChange={(e) => setFormData((p) => ({ ...p, amount_paid: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="form-grid">
                    <div className="form-group">
                      <label htmlFor="initMethod">Payment Method</label>
                      <select
                        id="initMethod"
                        value={formData.payment_method}
                        onChange={(e) => setFormData((p) => ({ ...p, payment_method: e.target.value }))}
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI / GPay</option>
                        <option value="card">Card</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label htmlFor="initRef">Referred By / Reference (Optional)</label>
                      <input
                        id="initRef"
                        type="text"
                        autoComplete="off"
                        value={formData.reference_no}
                        onChange={(e) => setFormData((p) => ({ ...p, reference_no: e.target.value }))}
                        placeholder="e.g. Name of person who referred"
                      />
                    </div>
                  </div>
                  {balance > 0 && (
                    <div className="form-group" style={{ marginTop: '12px', marginBottom: 0 }}>
                      <label htmlFor="initDueDate">Balance Due Date (Balance: ₹{balance})</label>
                      <input
                        id="initDueDate"
                        type="date"
                        value={formData.due_date}
                        onChange={(e) => setFormData((p) => ({ ...p, due_date: e.target.value }))}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="modal-footer">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingMember ? 'Save Changes' : 'Register Member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
