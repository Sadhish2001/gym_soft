import React, { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, Layers, CheckCircle, X, IndianRupee, Save } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export default function PlansModule({
  token,
  API_URL,
  userRole,
  plans = [],
  admissionFee = 0,
  onPlansUpdated,
  onAdmissionFeeUpdated,
  notify
}) {
  const [modalMode, setModalMode] = useState(null); // null | 'new' | planObject
  const [saving, setSaving] = useState(false);
  const [admissionInput, setAdmissionInput] = useState(String(admissionFee ?? 0));
  const [savingAdmission, setSavingAdmission] = useState(false);
  const [planForm, setPlanForm] = useState({
    name: '',
    duration_days: 30,
    price: '',
    description: '',
    is_active: true
  });

  useEffect(() => {
    setAdmissionInput(String(admissionFee ?? 0));
  }, [admissionFee]);

  const isOwner = userRole === 'owner';
  const activeCount = plans.filter((p) => Boolean(p.is_active)).length;

  const openAddPlan = () => {
    setModalMode('new');
    setPlanForm({
      name: '',
      duration_days: 30,
      price: '',
      description: '',
      is_active: true
    });
  };

  const openEditPlan = (plan) => {
    setModalMode(plan);
    setPlanForm({
      name: plan.name || '',
      duration_days: plan.duration_days || 30,
      price: plan.price ?? '',
      description: plan.description || '',
      is_active: Boolean(plan.is_active)
    });
  };

  const handleSaveAdmissionFee = async (e) => {
    e.preventDefault();
    const numericFee = admissionInput === '' ? 0 : Number(admissionInput);
    if (Number.isNaN(numericFee) || numericFee < 0) {
      notify('danger', 'Admission fee must be 0 or greater');
      return;
    }
    setSavingAdmission(true);
    try {
      const res = await fetch(`${API_URL}/payments/admission-fee`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ admission_fee: numericFee })
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', `Admission fee updated to ${formatCurrency(numericFee)}!`);
        if (onAdmissionFeeUpdated) await onAdmissionFeeUpdated();
      } else {
        notify('danger', data.message || 'Failed to update admission fee');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setSavingAdmission(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!modalMode) return;
    const isNew = modalMode === 'new';
    setSaving(true);
    try {
      const res = await fetch(
        isNew ? `${API_URL}/payments/plans` : `${API_URL}/payments/plans/${modalMode.id}`,
        {
          method: isNew ? 'POST' : 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            name: planForm.name.trim(),
            duration_days: Number(planForm.duration_days),
            price: Number(planForm.price),
            description: planForm.description.trim() || null,
            is_active: Boolean(planForm.is_active)
          })
        }
      );
      const data = await res.json();
      if (res.ok) {
        notify('success', isNew ? `Plan "${planForm.name}" added! It now appears in all dropdowns.` : `Plan "${planForm.name}" updated!`);
        setModalMode(null);
        if (onPlansUpdated) await onPlansUpdated();
      } else {
        notify('danger', data.message || 'Failed to save plan');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (plan) => {
    if (!window.confirm(`Delete "${plan.name}"? Existing members keep their membership history.`)) return;
    try {
      const res = await fetch(`${API_URL}/payments/plans/${plan.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', `Plan "${plan.name}" deleted`);
        if (onPlansUpdated) await onPlansUpdated();
      } else {
        notify('danger', data.message || 'Failed to delete plan');
      }
    } catch {
      notify('danger', 'Server connection error');
    }
  };

  return (
    <div>
      {/* KPI Summary */}
      <section className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', maxWidth: '780px' }}>
        <div className="stat-card">
          <div className="stat-info">
            <h3>Total Plans</h3>
            <div className="stat-value">{plans.length}</div>
            <div className="stat-sub">Available in system</div>
          </div>
          <div className="stat-icon"><Layers size={22} /></div>
        </div>
        <div className="stat-card active">
          <div className="stat-info">
            <h3>Active Plans</h3>
            <div className="stat-value">{activeCount}</div>
            <div className="stat-sub">Shown in member dropdowns</div>
          </div>
          <div className="stat-icon"><CheckCircle size={22} /></div>
        </div>
        <div className="stat-card info">
          <div className="stat-info">
            <h3>Admission Fee</h3>
            <div className="stat-value">{formatCurrency(admissionFee)}</div>
            <div className="stat-sub">Separate one-time joining fee</div>
          </div>
          <div className="stat-icon"><IndianRupee size={22} /></div>
        </div>
      </section>

      {/* Separate One-Time Admission Fee Panel */}
      <div className="quick-checkin-card" style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ flex: '1 1 320px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
              <h3 style={{ fontSize: '1.08rem', fontWeight: 700 }}>One-Time Admission Fee</h3>
              <span className="badge badge-info">Separate from Plans</span>
            </div>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
              Added on top of the selected plan when creating a new member (e.g., Monthly ₹1,000 + Admission {formatCurrency(admissionFee || 300)}). Can be unticked per customer during registration, and any price update here applies to future registrations and unpaid new members.
            </p>
          </div>

          {isOwner ? (
            <form
              onSubmit={handleSaveAdmissionFee}
              style={{ display: 'flex', alignItems: 'flex-end', gap: '10px', flexWrap: 'wrap' }}
            >
              <div className="form-group" style={{ marginBottom: 0, width: '170px' }}>
                <label htmlFor="globalAdmissionFee">Admission Fee (₹)</label>
                <input
                  id="globalAdmissionFee"
                  type="number"
                  min="0"
                  step="0.01"
                  value={admissionInput}
                  onChange={(e) => setAdmissionInput(e.target.value)}
                  placeholder="e.g. 300"
                  style={{ background: '#ffffff' }}
                />
              </div>
              <button type="submit" disabled={savingAdmission} className="btn btn-primary" style={{ height: '41px' }}>
                <Save size={15} /> {savingAdmission ? 'Saving...' : 'Save Fee'}
              </button>
            </form>
          ) : (
            <div className="info-box" style={{ background: '#ffffff', minWidth: '170px', textAlign: 'center' }}>
              <div className="member-sub">CURRENT ADMISSION FEE</div>
              <div className="tabular-nums" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--primary)' }}>
                {formatCurrency(admissionFee)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Plans Management Panel */}
      <div className="panel-card">
        <div className="section-header">
          <div>
            <h2>Membership Plan Management</h2>
            <p>
              Set prices and durations for default plans (Monthly, Quarterly, Yearly, Student) or add seasonal plans (e.g. Christmas Plan). Active plans appear automatically in the Register Member &amp; Payment dropdowns.
            </p>
          </div>
          {isOwner && (
            <button type="button" onClick={openAddPlan} className="btn btn-primary btn-sm">
              <Plus size={16} /> Add New Plan
            </button>
          )}
        </div>

        {plans.length === 0 ? (
          <div className="empty-state">
            <Layers size={42} className="empty-state-icon" />
            <p>No plans configured yet.</p>
          </div>
        ) : (
          <div className="plans-grid">
            {plans.map((pl) => (
              <div key={pl.id} className="plan-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <h4 style={{ fontSize: '1.08rem', fontWeight: 700 }}>{pl.name}</h4>
                    <div className="member-sub" style={{ marginTop: '2px' }}>Code: <code>{pl.slug}</code></div>
                  </div>
                  <span className={`badge ${pl.is_active ? 'badge-active' : 'badge-neutral'}`}>
                    {pl.is_active ? 'Active' : 'Hidden'}
                  </span>
                </div>

                <div className="plan-price tabular-nums">{formatCurrency(pl.price)}</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Duration: {pl.duration_days} day(s)
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', flex: 1 }}>
                  {pl.description || 'Standard gym membership plan'}
                </p>

                {isOwner && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <button
                      type="button"
                      onClick={() => openEditPlan(pl)}
                      className="btn btn-secondary btn-sm"
                      style={{ flex: 1 }}
                    >
                      <Edit size={14} /> Edit Price
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(pl)}
                      className="btn btn-soft-danger btn-icon"
                      title="Delete Plan"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Plan Modal */}
      {modalMode && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h2>{modalMode === 'new' ? 'Add New Membership Plan' : `Edit ${modalMode.name}`}</h2>
              <button type="button" onClick={() => setModalMode(null)} className="close-btn">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmit} autoComplete="off">
              <div className="form-group">
                <label htmlFor="planName">Plan Name *</label>
                <input
                  id="planName"
                  type="text"
                  required
                  value={planForm.name}
                  onChange={(e) => setPlanForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Christmas Plan"
                />
              </div>
              <div className="form-grid">
                <div className="form-group">
                  <label htmlFor="planPrice">Price (₹) *</label>
                  <input
                    id="planPrice"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={planForm.price}
                    onChange={(e) => setPlanForm((p) => ({ ...p, price: e.target.value }))}
                    placeholder="e.g. 1500"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="planDays">Duration (Days) *</label>
                  <input
                    id="planDays"
                    type="number"
                    min="1"
                    required
                    value={planForm.duration_days}
                    onChange={(e) => setPlanForm((p) => ({ ...p, duration_days: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="planDesc">Description (Optional)</label>
                <input
                  id="planDesc"
                  type="text"
                  value={planForm.description}
                  onChange={(e) => setPlanForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="e.g. Special festival membership offer"
                />
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={planForm.is_active}
                  onChange={(e) => setPlanForm((p) => ({ ...p, is_active: e.target.checked }))}
                />
                <span>Active (show in Register Member &amp; Payment dropdowns)</span>
              </label>
              <div className="modal-footer">
                <button type="button" onClick={() => setModalMode(null)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Saving...' : modalMode === 'new' ? 'Create Plan' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
