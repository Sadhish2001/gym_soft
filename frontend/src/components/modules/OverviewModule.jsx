import React, { useState, useRef, useEffect } from 'react';
import {
  formatCurrency,
  formatDate,
  formatTime,
  formatDuration,
  getInitials,
  formatMethodLabel,
  formatPlanLabel,
  getMemberDisplayStatus,
  formatDaysLeftLabel,
} from '../../utils/formatters';
import StudioIcon from '../StudioIcon';
import styles from './OverviewModule.module.css';

const SPARK_SERIES = [
  [4, 8, 6, 13, 11, 18, 16, 22, 19, 23, 29],
  [4, 13, 8, 12, 23, 14, 25, 18, 15, 22, 27],
  [3, 9, 8, 14, 11, 18, 15, 19, 26, 22, 30],
  [20, 25, 17, 22, 11, 19, 13, 18, 8, 12, 5],
  [8, 13, 10, 21, 14, 19, 13, 10, 20, 14, 24],
  [16, 24, 15, 17, 12, 16, 11, 14, 6, 11, 5],
];

function Sparkline({ idSuffix, points }) {
  const mapped = points.map((y, idx) => [idx * 8, 31 - y]);
  let d = `M0 ${mapped[0][1]}`;
  for (let i = 1; i < mapped.length; i += 1) {
    const [x, y] = mapped[i];
    d += ` C${x - 4} ${mapped[i - 1][1]},${x - 4} ${y},${x} ${y}`;
  }
  const gradId = `ov-spark-${idSuffix}`;

  return (
    <svg className={styles.spark} aria-hidden="true" viewBox="0 0 80 34" preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradId} x2="0" y2="1">
          <stop stopColor="var(--tint)" stopOpacity=".35" />
          <stop offset="1" stopColor="var(--tint)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}V34H0Z`} fill={`url(#${gradId})`} stroke="none" />
      <path d={d} stroke="var(--tint)" strokeWidth="1.7" fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function OverviewModule({
  stats,
  members = [],
  onNavigate,
  onQuickCheckIn,
  onQuickCheckOut,
  onAddMember,
  onRecordPayment,
  onFilterMembers,
  onViewMember,
  onViewPaymentReceipt,
}) {
  const [quickQuery, setQuickQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const bannerRef = useRef(null);
  const searchWrapRef = useRef(null);
  const quickInputRef = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => {
    const handlePointerDown = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        quickInputRef.current?.blur();
        return;
      }

      const tag = e.target?.tagName;
      const isTypingElsewhere =
        e.target !== quickInputRef.current &&
        (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable);

      if (e.key === '/' && !isTypingElsewhere && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (document.querySelector('.modal-overlay')) return;
        e.preventDefault();
        quickInputRef.current?.focus();
        setDropdownOpen(true);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleBannerPointerMove = (e) => {
    if (!window.matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
      return;
    }
    const el = bannerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    el.style.setProperty('--tilt', `${(-x * 3).toFixed(2)}deg`);
    el.style.setProperty('--pan', `${(x * 0.9).toFixed(2)}%`);
  };

  const handleBannerPointerLeave = () => {
    const el = bannerRef.current;
    if (!el) return;
    el.style.setProperty('--tilt', '0deg');
    el.style.setProperty('--pan', '0%');
  };

  const trimmed = quickQuery.trim().toLowerCase();
  const quickMatches = (trimmed
    ? members.filter(
        (m) =>
          m.full_name?.toLowerCase().includes(trimmed) ||
          m.phone?.toLowerCase().includes(trimmed) ||
          m.login_id?.toLowerCase().includes(trimmed) ||
          (m.biometric_id && String(m.biometric_id).toLowerCase().includes(trimmed))
      )
    : members
  ).slice(0, 8);

  const showDropdown = dropdownOpen && (trimmed.length > 0 || members.length > 0);

  const handleSearchFocusOut = (e) => {
    if (e.relatedTarget && searchWrapRef.current && !searchWrapRef.current.contains(e.relatedTarget)) {
      setDropdownOpen(false);
    }
  };

  const handleSearchKeyDown = (e) => {
    if (!showDropdown || !resultsRef.current) return;
    const items = [...resultsRef.current.querySelectorAll('button')];
    const currentIndex = items.indexOf(e.target);

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = currentIndex + (e.key === 'ArrowDown' ? 1 : -1);
      (items[next] || quickInputRef.current)?.focus();
    } else if (e.key === 'Enter' && e.target === quickInputRef.current && items.length > 0) {
      e.preventDefault();
      items[0].focus();
    }
  };

  const statCards = [
    {
      key: 'members',
      icon: 'users',
      label: 'Total Members',
      value: stats.totalMembers || 0,
      sub: `${stats.activeMembers || 0} currently active`,
      tint: '#f2c264',
      spark: SPARK_SERIES[0],
      onClick: () => onFilterMembers(''),
    },
    {
      key: 'inside',
      icon: 'clock',
      label: 'Inside Now',
      value: stats.currentlyInside || 0,
      sub: `${stats.checkinsToday || 0} visited today`,
      tint: '#4addae',
      spark: SPARK_SERIES[1],
      onClick: () => onNavigate('attendance'),
    },
    {
      key: 'payments',
      icon: 'rupee',
      label: 'Monthly Revenue',
      value: formatCurrency(stats.collectedThisMonth || 0),
      sub: `Today ${formatCurrency(stats.collectedToday || 0)}`,
      tint: '#f3c36a',
      spark: SPARK_SERIES[2],
      onClick: () => onNavigate('payments'),
    },
    {
      key: 'dues',
      icon: 'wallet',
      label: 'Pending Dues',
      value: formatCurrency(stats.pendingBalance || 0),
      sub: `${stats.pendingMembersCount || 0} with a balance`,
      tint: '#ff7774',
      spark: SPARK_SERIES[3],
      onClick: () => onNavigate('payments'),
    },
    {
      key: 'expiring',
      icon: 'cal',
      label: 'Expiring Soon',
      value: stats.expiringSoon || 0,
      sub: 'Within 7 days',
      tint: '#f6b954',
      spark: SPARK_SERIES[4],
      onClick: () => onFilterMembers('expiring'),
    },
    {
      key: 'expired',
      icon: 'warn',
      label: 'Expired',
      value: stats.expiredMembers || 0,
      sub: 'Renewal needed',
      tint: '#fa7973',
      spark: SPARK_SERIES[5],
      onClick: () => onFilterMembers('expired'),
    },
  ];

  const handleAttendanceRowClick = (checkin) => {
    if (!onViewMember) return;
    const match = members.find((m) => String(m.id) === String(checkin.member_id));
    if (match) {
      onViewMember(match);
    } else {
      onNavigate('attendance');
    }
  };

  const handlePaymentRowClick = (payment) => {
    if (onViewPaymentReceipt) {
      onViewPaymentReceipt(payment);
    } else {
      onNavigate('payments');
    }
  };

  return (
    <div>
      {/* Front-Desk Quick Check-In / Check-Out Hero Banner */}
      <section
        ref={bannerRef}
        className={styles.banner}
        onPointerMove={handleBannerPointerMove}
        onPointerLeave={handleBannerPointerLeave}
      >
        <div className={styles.art} aria-hidden="true">
          <div className={styles.weight} />
        </div>
        <div className={styles.front}>
          <p className={styles.overline}>
            <StudioIcon name="scan" size={18} />
            Front Desk
          </p>
          <h2 className={styles.heroTitle}>
            Quick Check-In <span>/</span> <em>Check-Out</em>
          </h2>

          <div
            ref={searchWrapRef}
            className={styles.searchwrap}
            onBlur={handleSearchFocusOut}
            onKeyDown={handleSearchKeyDown}
          >
            <div className={styles.search}>
              <StudioIcon name="search" size={19} />
              <input
                ref={quickInputRef}
                type="text"
                value={quickQuery}
                onFocus={() => setDropdownOpen(true)}
                onClick={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder="Search by member ID, name or phone"
                autoComplete="off"
                aria-label="Search by member ID, name or phone"
                aria-expanded={showDropdown}
                role="combobox"
              />
              <kbd className={styles.kbd}>/</kbd>
            </div>

            {showDropdown && (
              <div ref={resultsRef} className={styles.results}>
                {quickMatches.length === 0 ? (
                  <div className={styles.empty}>
                    <p>No members found.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        onAddMember();
                      }}
                      className={`btn btn-secondary btn-sm ${styles.emptyAction}`}
                    >
                      <StudioIcon name="plus" size={15} /> Add Member
                    </button>
                  </div>
                ) : (
                  quickMatches.map((m) => {
                    const ds = getMemberDisplayStatus(m);
                    const statusColor =
                      ds.key === 'active'
                        ? 'var(--success)'
                        : ds.key === 'expiring'
                          ? 'var(--warning)'
                          : 'var(--danger)';
                    const statusText =
                      ds.key === 'expiring' ? `${ds.label} (${formatDaysLeftLabel(ds.daysLeft)})` : ds.label;

                    return (
                      <div key={m.id} className={styles.resultRow}>
                        <button
                          type="button"
                          className={styles.resultMain}
                          onClick={() => {
                            setDropdownOpen(false);
                            if (onViewMember) onViewMember(m);
                          }}
                        >
                          <span className={styles.avatar}>{getInitials(m.full_name)}</span>
                          <span className={styles.grow}>
                            <b className={styles.name}>{m.full_name}</b>
                            <span className={styles.rowSub}>
                              {m.login_id ? `${m.login_id} · ` : ''}
                              {m.phone} ·{' '}
                              <span style={{ color: statusColor, fontWeight: 700 }}>{statusText}</span>
                              {Number(m.pending_balance) > 0 && (
                                <span style={{ color: 'var(--danger)', fontWeight: 700 }}>
                                  {' '}
                                  · Due {formatCurrency(m.pending_balance)}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>

                        <div className={styles.resultActions}>
                          {m.is_checked_in ? (
                            <button
                              type="button"
                              className={`${styles.quickActionBtn} ${styles.quickActionCheckOut}`}
                              onClick={() => {
                                onQuickCheckOut(m.id);
                                setQuickQuery('');
                                setDropdownOpen(false);
                              }}
                            >
                              Check Out
                            </button>
                          ) : m.status === 'active' ? (
                            <button
                              type="button"
                              className={`${styles.quickActionBtn} ${styles.quickActionCheckIn}`}
                              onClick={() => {
                                onQuickCheckIn(m.id);
                                setQuickQuery('');
                                setDropdownOpen(false);
                              }}
                            >
                              Check In
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`${styles.quickActionBtn} ${styles.quickActionCheckOut}`}
                              onClick={() => {
                                setDropdownOpen(false);
                                if (onViewMember) onViewMember(m);
                              }}
                            >
                              Expired
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${styles.quickActionBtn} ${styles.quickActionPay}`}
                            onClick={() => {
                              setDropdownOpen(false);
                              onRecordPayment(m);
                            }}
                          >
                            Pay
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 6-Card Summary Grid */}
      <section className={styles.stats} aria-label="Summary">
        {statCards.map((card, idx) => (
          <button
            key={card.key}
            type="button"
            className={styles.stat}
            style={{ '--tint': card.tint }}
            onClick={card.onClick}
          >
            <span className={styles.statLabel}>
              <StudioIcon name={card.icon} size={19} className={styles.statIcon} strokeWidth={1.9} />
              {card.label}
            </span>
            <span className={styles.metric}>
              <span className={styles.metricValue}>{card.value}</span>
              <Sparkline idSuffix={idx} points={card.spark} />
            </span>
            <small className={styles.statSub}>{card.sub}</small>
          </button>
        ))}
      </section>

      {/* Recent Attendance & Recent Payments */}
      <div className={styles.lists}>
        <section className={styles.card}>
          <div className={styles.cardhead}>
            <h2 className={styles.cardTitle}>
              <StudioIcon name="activity" size={21} className={styles.cardHeadIcon} />
              Recent Attendance
            </h2>
            <button type="button" className={styles.linkBtn} onClick={() => onNavigate('attendance')}>
              View all
            </button>
          </div>
          <div className={styles.rows}>
            {!stats.recentCheckins || stats.recentCheckins.length === 0 ? (
              <div className={styles.empty}>No check-ins recorded yet today.</div>
            ) : (
              stats.recentCheckins.slice(0, 6).map((c) => {
                const isInside = !c.check_out_time;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={styles.row}
                    onClick={() => handleAttendanceRowClick(c)}
                  >
                    <span className={styles.avatar}>{getInitials(c.full_name)}</span>
                    <span className={styles.grow}>
                      <b className={styles.name}>{c.full_name}</b>
                      <small className={styles.rowSub}>
                        {formatPlanLabel(c.membership_type)} Plan · {formatDate(c.check_in_time)}
                        {!isInside && c.duration_minutes ? ` · ${formatDuration(c.duration_minutes)}` : ''}
                      </small>
                    </span>
                    <span className={styles.mid}>
                      {isInside ? 'Check-in' : 'Check-out'}
                      <small className={styles.midSub}>
                        {formatTime(isInside ? c.check_in_time : c.check_out_time)}
                      </small>
                    </span>
                    <span className={styles.end}>
                      <span
                        className={`${styles.statusPill} ${
                          isInside ? styles.statusGreen : styles.statusNeutral
                        }`}
                      >
                        {isInside ? 'Inside' : 'Out'}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className={styles.card}>
          <div className={styles.cardhead}>
            <h2 className={styles.cardTitle}>
              <StudioIcon name="wallet" size={21} className={styles.cardHeadIcon} />
              Recent Payments
            </h2>
            <button type="button" className={styles.linkBtn} onClick={() => onNavigate('payments')}>
              View all
            </button>
          </div>
          <div className={styles.rows}>
            {!stats.recentPayments || stats.recentPayments.length === 0 ? (
              <div className={styles.empty}>
                <p>No payments recorded yet.</p>
                <button
                  type="button"
                  onClick={() => onRecordPayment(null)}
                  className={`btn btn-secondary btn-sm ${styles.emptyAction}`}
                >
                  Record First Payment
                </button>
              </div>
            ) : (
              stats.recentPayments.slice(0, 6).map((p) => {
                const isCash = p.payment_method === 'cash';
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`${styles.row} ${styles.payRow}`}
                    onClick={() => handlePaymentRowClick(p)}
                  >
                    <span className={styles.avatar}>{getInitials(p.full_name)}</span>
                    <span className={styles.grow}>
                      <b className={styles.name}>{p.full_name}</b>
                      <small className={styles.rowSub}>{p.receipt_no}</small>
                    </span>
                    <span className={styles.mid}>
                      <span className={styles.midLine}>
                        <StudioIcon name={isCash ? 'cash' : 'card'} size={16} />
                        {formatMethodLabel(p.payment_method)}
                      </span>
                      <small className={styles.midSub}>{formatDate(p.payment_date)}</small>
                    </span>
                    <span className={styles.end}>
                      <b className={styles.endAmount}>{formatCurrency(p.amount_paid)}</b>
                      {Number(p.balance_due) > 0 && (
                        <small className={styles.dueNote}>Due {formatCurrency(p.balance_due)}</small>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
