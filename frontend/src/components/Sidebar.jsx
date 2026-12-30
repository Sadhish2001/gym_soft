import React from 'react';
import { getInitials } from '../utils/formatters';
import medallionLogo from '../assets/login/medallion-logo.jpg';
import StudioIcon from './StudioIcon';
import styles from './Sidebar.module.css';

export default function Sidebar({
  activeModule,
  onSelectModule,
  user,
  onLogout,
  currentlyInside = 0,
  pendingMembersCount = 0,
  expiringCount = 0,
  isOpen,
  onClose,
}) {
  const workspaceItems = [
    { id: 'overview', label: 'Overview', icon: 'grid' },
    { id: 'members', label: 'Members', icon: 'users' },
    { id: 'plans', label: 'Plans', icon: 'layers' },
    {
      id: 'attendance',
      label: 'Attendance',
      icon: 'clock',
      badge: currentlyInside > 0 ? currentlyInside : null,
      badgeTone: styles.badgeGreen,
      titleSuffix: currentlyInside > 0 ? ` (${currentlyInside} inside)` : '',
    },
    {
      id: 'payments',
      label: 'Payments',
      icon: 'card',
      badge: pendingMembersCount > 0 ? pendingMembersCount : null,
      badgeTone: styles.badgeRed,
      titleSuffix: pendingMembersCount > 0 ? ` (${pendingMembersCount} due)` : '',
    },
  ];

  const managementItems = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: 'chat',
      badge: expiringCount > 0 ? expiringCount : null,
      badgeTone: styles.badgeGold,
      titleSuffix: expiringCount > 0 ? ` (${expiringCount} expiring)` : '',
    },
  ];

  if (user?.role === 'owner') {
    managementItems.push({ id: 'managers', label: 'Managers', icon: 'shield' });
  }

  const renderItem = (item) => {
    const isActive = activeModule === item.id;
    return (
      <button
        key={item.id}
        type="button"
        title={`${item.label}${item.titleSuffix || ''}`}
        aria-label={item.label}
        aria-current={isActive ? 'page' : undefined}
        className={`${styles.navBtn} ${isActive ? styles.active : ''}`}
        onClick={() => {
          onSelectModule(item.id);
          onClose();
        }}
      >
        <StudioIcon name={item.icon} size={20} />
        <span className={styles.navLabel}>{item.label}</span>
        {item.badge !== null && item.badge !== undefined && (
          <span className={`${styles.badgePill} ${item.badgeTone || ''}`}>{item.badge}</span>
        )}
      </button>
    );
  };

  const roleLabel =
    user?.role === 'owner'
      ? 'Studio Owner'
      : user?.role === 'manager'
        ? 'Front Desk Manager'
        : user?.role || 'Staff';

  return (
    <>
      <button
        type="button"
        className={`${styles.veil} ${isOpen ? styles.open : ''}`}
        aria-label="Close menu"
        onClick={onClose}
      />

      <aside className={`${styles.aside} ${isOpen ? styles.open : ''}`} aria-label="Primary sidebar">
        <div className={styles.brand}>
          <div className={styles.logo}>
            <div className={styles.logoInner}>
              <img src={medallionLogo} alt="Universal Fitness Studio" />
            </div>
          </div>
          <div className={styles.brandText} aria-hidden="true">
            <b>UNIVERSAL</b>
            <small>FITNESS STUDIO</small>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={styles.menuclose}
            aria-label="Close navigation"
          >
            <StudioIcon name="x" size={20} />
          </button>
        </div>

        <nav className={styles.navWrap} aria-label="Studio modules">
          <div className={styles.navSection}>Workspace</div>
          {workspaceItems.map(renderItem)}

          <div className={styles.navSection}>Management</div>
          {managementItems.map(renderItem)}
        </nav>

        <div className={styles.wall} aria-hidden="true" />

        <div className={styles.profile}>
          <span className={styles.initial}>{getInitials(user?.username)}</span>
          <div className={styles.profileInfo}>
            <b>{user?.username || 'Staff'}</b>
            <small>{roleLabel}</small>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className={styles.logoutBtn}
            title={`Sign Out (${user?.username || 'Staff'})`}
            aria-label="Sign out"
          >
            <StudioIcon name="logout" size={18} />
          </button>
        </div>
      </aside>
    </>
  );
}
