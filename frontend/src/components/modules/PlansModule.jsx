import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import StudioIcon from '../StudioIcon';
import styles from './PlansModule.module.css';

const PLAN_GROUPS = ['With Cardio', 'Without Cardio'];

const COVERS = [
  'Running shoes',
  'Dumbbell',
  'Kettlebell',
  'Trophy',
  'Gym bag',
  'Boxing gloves',
  'Yoga mat',
  'Exercise bike',
  'Barbell',
  'Stopwatch',
  'Gift box',
  'Crown',
  'Treadmill',
  'Elliptical',
  'Rowing machine',
  'Stair climber',
];

const PLAN_META_STORAGE_KEY = 'ufs-plan-ui-meta-v1';

function loadPlanMeta() {
  try {
    const raw = localStorage.getItem(PLAN_META_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePlanMeta(map) {
  try {
    localStorage.setItem(PLAN_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function inferGroup(plan, metaMap) {
  const key = plan.slug || String(plan.id);
  const stored = metaMap[key];
  if (stored && (stored.group === 0 || stored.group === 1)) {
    return stored.group;
  }
  const lower = String(plan.name || '').toLowerCase();
  if (lower.includes('without cardio')) return 1;
  if (lower.includes('with cardio') || lower.includes('cardio')) return 0;
  return 1;
}

function inferArt(plan, metaMap) {
  const key = plan.slug || String(plan.id);
  const stored = metaMap[key];
  if (stored && stored.art !== undefined) {
    return stored.art;
  }
  return 'auto';
}

function stripGroupSuffix(name) {
  return String(name || '')
    .replace(/\s*·\s*(With|Without)\s+Cardio$/i, '')
    .trim();
}

function autoCover(group, title, days) {
  const key = String(title || '').toLowerCase();
  const rules =
    group === 0
      ? [
          [/cycl|spinning|bike/, 7],
          [/elliptical|cross trainer/, 13],
          [/rower|rowing/, 14],
          [/stair|climb/, 15],
          [/run|treadmill|jog/, 12],
        ]
      : [
          [/kettlebell/, 2],
          [/barbell|lifting|power|strength/, 8],
          [/box|combat|mma/, 5],
          [/yoga|pilates/, 6],
          [/dumbbell/, 1],
        ];

  const match = rules.find(([re]) => re.test(key));
  if (match) return match[1];

  const duration = key.includes('half year')
    ? 180
    : key.includes('annual') || key.includes('yearly')
      ? 365
      : key.includes('quarter')
        ? 90
        : key.includes('month')
          ? 30
          : Number(days || 30);

  if (group === 0) {
    return { 90: 7, 180: 13, 365: 14 }[duration] ?? 12;
  }
  return { 90: 2, 180: 8, 365: 5 }[duration] ?? 1;
}

function getCoverStyle(art) {
  if (typeof art === 'string') {
    return { className: `${styles.tierPhoto} ${styles.uploaded}`, style: undefined, src: art };
  }
  const idx = Number(art);
  const sheetClass = idx < 4 ? '' : idx < 12 ? styles.extra : styles.machines;
  const localIdx = idx < 4 ? idx : idx < 12 ? idx - 4 : idx - 12;
  const row = Math.floor(localIdx / 2);
  const y = (row * 100) / (sheetClass === styles.extra ? 3 : 1);
  return {
    className: `${styles.tierPhoto} ${sheetClass}`.trim(),
    style: { '--pos': `${(idx % 2) * 100}% ${y}%` },
    src: null,
  };
}

async function resizeCoverImage(file) {
  if (!['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG or WebP file up to 5 MB.');
  }
  const img = new Image();
  try {
    img.src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(960 / img.naturalWidth, 400 / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.fillStyle = '#101113';
    ctx.fillRect(0, 0, 960, 400);
    ctx.drawImage(img, (960 - w) / 2, (400 - h) / 2, w, h);
    return canvas.toDataURL('image/jpeg', 0.87);
  } catch {
    throw new Error('The image could not be opened. Try another file.');
  }
}

function CoverPicture({ art, children }) {
  const { className, style, src } = getCoverStyle(art);
  return (
    <div className={className} style={style}>
      {src ? <img src={src} alt="" /> : null}
      {children}
    </div>
  );
}

export default function PlansModule({
  token,
  API_URL,
  userRole,
  plans = [],
  admissionFee = 0,
  onPlansUpdated,
  onAdmissionFeeUpdated,
  notify,
}) {
  const [planMetaMap, setPlanMetaMap] = useState(loadPlanMeta);
  const [modalMode, setModalMode] = useState(null); // null | 'new' | planObject
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [admissionInput, setAdmissionInput] = useState(String(admissionFee ?? 0));
  const [savingAdmission, setSavingAdmission] = useState(false);

  const [formError, setFormError] = useState('');
  const [planForm, setPlanForm] = useState({
    group: 0,
    name: '',
    duration_days: 30,
    price: '',
    description: '',
    is_active: true,
    art: 'auto',
    photo: null,
    mode: 0, // 0: Automatic, 1: Gallery, 2: Upload
  });
  const [uploadingCover, setUploadingCover] = useState(false);

  useEffect(() => {
    setAdmissionInput(String(admissionFee ?? 0));
  }, [admissionFee]);

  const isOwner = userRole === 'owner';
  const activeCount = plans.filter((p) => Boolean(p.is_active)).length;

  const openAddPlan = (defaultGroup = 0) => {
    setFormError('');
    setModalMode('new');
    setPlanForm({
      group: defaultGroup,
      name: '',
      duration_days: 30,
      price: '',
      description: '',
      is_active: true,
      art: 'auto',
      photo: null,
      mode: 0,
    });
  };

  const openEditPlan = (plan) => {
    if (!isOwner) return;
    const grp = inferGroup(plan, planMetaMap);
    const savedArt = inferArt(plan, planMetaMap);
    const hasPhoto = typeof savedArt === 'string' && savedArt !== 'auto';
    setFormError('');
    setModalMode(plan);
    setPlanForm({
      group: grp,
      name: stripGroupSuffix(plan.name),
      duration_days: plan.duration_days || 30,
      price: plan.price ?? '',
      description: plan.description || '',
      is_active: Boolean(plan.is_active),
      art: savedArt,
      photo: hasPhoto ? savedArt : null,
      mode: savedArt === 'auto' ? 0 : hasPhoto ? 2 : 1,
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
        body: JSON.stringify({ admission_fee: numericFee }),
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
    if (!modalMode || uploadingCover) return;
    setFormError('');

    const title = planForm.name.trim().replace(/\s+/g, ' ');
    if (!title) {
      setFormError('Please enter a plan name.');
      return;
    }
    if (planForm.mode === 2 && !planForm.photo) {
      setFormError('Choose a photo or switch to Automatic.');
      return;
    }

    const isNew = modalMode === 'new';
    const fullName = `${title} · ${PLAN_GROUPS[planForm.group]}`;

    setSaving(true);
    try {
      const res = await fetch(
        isNew ? `${API_URL}/payments/plans` : `${API_URL}/payments/plans/${modalMode.id}`,
        {
          method: isNew ? 'POST' : 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            name: fullName,
            duration_days: Number(planForm.duration_days),
            price: Number(planForm.price),
            description: planForm.description.trim() || null,
            is_active: Boolean(planForm.is_active),
          }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        const savedPlan = data.plan;
        const metaKey = savedPlan?.slug || (isNew ? null : modalMode.slug || String(modalMode.id));
        if (metaKey) {
          const nextMeta = {
            ...planMetaMap,
            [metaKey]: {
              group: planForm.group,
              art: planForm.mode === 0 ? 'auto' : planForm.art,
            },
          };
          setPlanMetaMap(nextMeta);
          savePlanMeta(nextMeta);
        }
        notify(
          'success',
          isNew
            ? `Plan "${fullName}" added! It now appears in all dropdowns.`
            : `Plan "${fullName}" updated!`
        );
        setModalMode(null);
        if (onPlansUpdated) await onPlansUpdated();
      } else {
        setFormError(data.message || 'Failed to save plan');
      }
    } catch {
      setFormError('Server connection error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDeletePlan = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/payments/plans/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        notify('success', `Plan "${deleteTarget.name}" deleted`);
        setDeleteTarget(null);
        if (onPlansUpdated) await onPlansUpdated();
      } else {
        notify('danger', data.message || 'Failed to delete plan');
      }
    } catch {
      notify('danger', 'Server connection error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || uploadingCover) return;
    setFormError('');
    setUploadingCover(true);
    try {
      const dataUrl = await resizeCoverImage(file);
      setPlanForm((prev) => ({ ...prev, photo: dataUrl, art: dataUrl, mode: 2 }));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const suggestion = autoCover(planForm.group, planForm.name, planForm.duration_days);
  const previewArt = planForm.art === 'auto' ? suggestion : planForm.art;

  const summaryCards = [
    {
      label: 'Total Plans',
      value: plans.length,
      sub: 'Available in system',
      artClass: styles.planArt,
      tint: '#f3b744',
      pos: '0% 0%',
    },
    {
      label: 'Active Plans',
      value: activeCount,
      sub: 'Shown in member dropdowns',
      artClass: `${styles.planArt} ${styles.checkArt}`,
      tint: '#1ed9a0',
      pos: '100% 0%',
    },
    {
      label: 'Admission Fee',
      value: formatCurrency(admissionFee),
      sub: 'One-time joining fee',
      artClass: styles.coins,
      tint: '#f6bc4b',
      pos: '0% 0%',
    },
  ];

  return (
    <div className={styles.plansView}>
      {/* 3-Card Plan Summary */}
      <section className={styles.planStats} aria-label="Plan summary">
        {summaryCards.map((c) => {
          const isLong = String(c.value).length > 5;
          return (
            <div
              key={c.label}
              className={styles.stat}
              style={{ '--tint': c.tint, '--pos': c.pos }}
            >
              <span className={styles.statLabel}>{c.label}</span>
              <b className={`${styles.metric} ${isLong ? styles.long : ''}`}>{c.value}</b>
              <small className={styles.statSub}>{c.sub}</small>
              <i className={`${styles.sculpture} ${c.artClass}`} aria-hidden="true" />
            </div>
          );
        })}
      </section>

      {/* One-Time Admission Fee Band */}
      <section className={styles.feeBand}>
        <div className={styles.feeGrow}>
          <div className={styles.feeHead}>
            <h2>One-Time Admission Fee</h2>
            <span>Separate from plans</span>
          </div>
          <p>
            Added on top of the selected plan when creating a new member. Optional at registration;
            updates apply to future sign-ups and unpaid new members.
          </p>
        </div>

        {isOwner ? (
          <form className={styles.feeForm} onSubmit={handleSaveAdmissionFee}>
            <label htmlFor="globalAdmissionFee">
              Admission fee (₹)
              <input
                id="globalAdmissionFee"
                type="number"
                min="0"
                max="99999"
                step="0.01"
                value={admissionInput}
                onChange={(e) => setAdmissionInput(e.target.value)}
                placeholder="300"
              />
            </label>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={savingAdmission}
              style={{ height: '43px' }}
            >
              <StudioIcon name="save" size={18} />
              {savingAdmission ? 'Saving...' : 'Save Fee'}
            </button>
          </form>
        ) : (
          <div className={styles.feeReadOnly}>
            <small>Current Fee</small>
            <b className="tabular-nums">{formatCurrency(admissionFee)}</b>
          </div>
        )}
      </section>

      {/* Membership Plans Catalog */}
      <section aria-labelledby="plansTitle">
        <div className={styles.planHead}>
          <div>
            <h2 id="plansTitle">Membership Plans</h2>
            <p>
              Choose a cardio option when adding a plan. Active plans appear automatically in Member
              &amp; Payment dropdowns.
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openAddPlan(0)}
            >
              <StudioIcon name="plus" size={18} />
              Add New Plan
            </button>
          )}
        </div>

        {PLAN_GROUPS.map((groupName, gIdx) => {
          const groupPlans = plans.filter((pl) => inferGroup(pl, planMetaMap) === gIdx);

          return (
            <section key={groupName} className={styles.collection} aria-label={groupName}>
              <h3 className={styles.groupTitle}>
                <StudioIcon name={gIdx === 0 ? 'activity' : 'weight'} size={20} />
                {groupName}
              </h3>

              <div className={styles.planGrid}>
                {groupPlans.length === 0 ? (
                  isOwner ? (
                    <button
                      type="button"
                      className={styles.emptyGroup}
                      onClick={() => openAddPlan(gIdx)}
                    >
                      + Add a {groupName} plan
                    </button>
                  ) : (
                    <div className={styles.emptyGroup} style={{ cursor: 'default', textAlign: 'center' }}>
                      No {groupName.toLowerCase()} plans configured yet.
                    </div>
                  )
                ) : (
                  groupPlans.map((pl) => {
                    const savedArt = inferArt(pl, planMetaMap);
                    const displayTitle = stripGroupSuffix(pl.name);
                    const resolvedArt =
                      savedArt === 'auto'
                        ? autoCover(gIdx, displayTitle, pl.duration_days)
                        : savedArt;
                    const days = Number(pl.duration_days || 30);

                    return (
                      <article
                        key={pl.id}
                        className={`${styles.tier} ${!pl.is_active ? styles.tierInactive : ''}`}
                        aria-label={pl.name}
                      >
                        <button
                          type="button"
                          className={styles.openPhoto}
                          disabled={!isOwner}
                          title={isOwner ? 'Change plan image' : pl.name}
                          onClick={() => openEditPlan(pl)}
                        >
                          <CoverPicture art={resolvedArt}>
                            <span
                              className={`${styles.photoBadge} ${
                                pl.is_active ? styles.badgeActive : styles.badgeInactive
                              }`}
                            >
                              {pl.is_active ? 'Active' : 'Inactive'}
                            </span>
                            {isOwner && (
                              <span className={styles.photoEdit}>
                                <StudioIcon name="photo" size={17} />
                              </span>
                            )}
                          </CoverPicture>
                        </button>

                        <div className={styles.tierBody}>
                          <div className={styles.tierTop}>
                            <h3>{displayTitle}</h3>
                            <b className={styles.rateGold}>{formatCurrency(pl.price)}</b>
                          </div>

                          {pl.description && <p className={styles.tierDesc}>{pl.description}</p>}

                          <div className={styles.tierFoot}>
                            <small className={styles.tierDuration}>
                              <StudioIcon name="cal" size={16} />
                              {days} day{days === 1 ? '' : 's'}
                            </small>
                            {isOwner && (
                              <>
                                <button
                                  type="button"
                                  className={styles.editCard}
                                  onClick={() => openEditPlan(pl)}
                                  aria-label={`Edit ${pl.name}`}
                                >
                                  <StudioIcon name="edit" size={15} />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className={styles.removeCard}
                                  onClick={() => setDeleteTarget(pl)}
                                  title="Delete plan"
                                  aria-label={`Delete ${pl.name}`}
                                >
                                  <StudioIcon name="trash" size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </section>

      {/* Add / Edit Plan Modal */}
      {modalMode && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode(null);
          }}
        >
          <div className="modal-content" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h2>{modalMode === 'new' ? 'Add New Plan' : 'Edit Plan'}</h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="close-btn"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} autoComplete="off" className={styles.planForm}>
              <div className={styles.twoTypes}>
                {PLAN_GROUPS.map((label, idx) => (
                  <label key={label}>
                    <input
                      type="radio"
                      name="planGroup"
                      value={idx}
                      checked={planForm.group === idx}
                      onChange={() => setPlanForm((p) => ({ ...p, group: idx }))}
                    />
                    <span>
                      <StudioIcon name={idx === 0 ? 'activity' : 'weight'} size={18} />
                      {label}
                    </span>
                  </label>
                ))}
              </div>

              <div className={styles.formGrid}>
                <label className={styles.full} htmlFor="planName">
                  Plan name
                  <input
                    id="planName"
                    type="text"
                    required
                    maxLength={48}
                    value={planForm.name}
                    onChange={(e) => setPlanForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Monthly, Quarterly, Christmas"
                  />
                </label>

                <label htmlFor="planPrice">
                  Price (₹)
                  <input
                    id="planPrice"
                    type="number"
                    min="0"
                    max="99999"
                    step="0.01"
                    required
                    value={planForm.price}
                    onChange={(e) => setPlanForm((p) => ({ ...p, price: e.target.value }))}
                    placeholder="1500"
                  />
                </label>

                <label htmlFor="planDays">
                  Duration (days)
                  <input
                    id="planDays"
                    type="number"
                    min="1"
                    max="3650"
                    required
                    value={planForm.duration_days}
                    onChange={(e) => setPlanForm((p) => ({ ...p, duration_days: e.target.value }))}
                  />
                </label>
              </div>

              <div className={styles.coverTitle}>
                <b>Plan image</b>
                <div className={styles.modes}>
                  {['Automatic', 'Gallery', 'Upload'].map((modeLabel, mIdx) => (
                    <button
                      key={modeLabel}
                      type="button"
                      aria-pressed={planForm.mode === mIdx}
                      onClick={() => {
                        setFormError('');
                        setPlanForm((prev) => ({
                          ...prev,
                          mode: mIdx,
                          art:
                            mIdx === 0
                              ? 'auto'
                              : mIdx === 1
                                ? typeof prev.art === 'number'
                                  ? prev.art
                                  : suggestion
                                : prev.photo || 'auto',
                        }));
                      }}
                    >
                      {modeLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.previewRow}>
                <div>
                  <CoverPicture art={previewArt} />
                </div>
                <div>
                  <b>
                    {planForm.mode === 2
                      ? planForm.photo
                        ? 'Custom image'
                        : 'Upload an image'
                      : COVERS[previewArt] || 'Studio Cover'}
                  </b>
                  <small>
                    {planForm.mode === 0
                      ? 'Matches the cardio option, plan name and duration.'
                      : planForm.mode === 1
                        ? 'Choose an image below to keep it on this plan.'
                        : 'JPG, PNG or WebP up to 5 MB. Cropped to fit.'}
                  </small>
                  {planForm.mode === 2 && (
                    <div>
                      <input
                        id="planCoverUpload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        onChange={handleCoverUpload}
                      />
                      <button
                        type="button"
                        className={styles.selectFileBtn}
                        disabled={uploadingCover}
                        onClick={() => document.getElementById('planCoverUpload')?.click()}
                      >
                        {uploadingCover ? 'Processing...' : 'Choose file'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {planForm.mode === 1 && (
                <div className={styles.coverTiles}>
                  {COVERS.map((coverName, cIdx) => (
                    <button
                      key={coverName}
                      type="button"
                      aria-label={coverName}
                      title={coverName}
                      aria-pressed={previewArt === cIdx}
                      onClick={() => setPlanForm((p) => ({ ...p, art: cIdx }))}
                    >
                      <CoverPicture art={cIdx} />
                    </button>
                  ))}
                </div>
              )}

              <label htmlFor="planDesc">
                Description (optional)
                <input
                  id="planDesc"
                  type="text"
                  maxLength={120}
                  value={planForm.description}
                  onChange={(e) => setPlanForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Access details"
                />
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={planForm.is_active}
                  onChange={(e) => setPlanForm((p) => ({ ...p, is_active: e.target.checked }))}
                />
                <span>Active for registrations and renewals</span>
              </label>

              {formError && (
                <p role="alert" className={styles.formError}>
                  {formError}
                </p>
              )}

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingCover}
                  className="btn btn-primary"
                >
                  {saving ? 'Saving...' : modalMode === 'new' ? 'Add Plan' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Plan Confirmation Modal */}
      {deleteTarget && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
        >
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h2>Delete {deleteTarget.name}?</h2>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="close-btn"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <p className={styles.modalNote}>
              This removes the plan from registration and renewal options. Existing memberships,
              payments and expiry dates stay the same.
            </p>
            <div className={styles.deleteBtns}>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeletePlan}
                className="btn btn-danger"
              >
                {deleting ? 'Deleting...' : 'Delete Plan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
