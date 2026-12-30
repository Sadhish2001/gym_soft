import React from 'react';
import {
  LayoutDashboard,
  Users,
  Layers,
  Clock,
  CreditCard,
  MessageCircle,
  Shield,
  LogOut,
  X
} from 'lucide-react';
import { getInitials } from '../utils/formatters';

export default function Sidebar({
  activeModule,
  onSelectModule,
  user,
  onLogout,
  currentlyInside = 0,
  pendingMembersCount = 0,
  expiringCount = 0,
  isOpen,
  onClose
}) {
  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'members', label: 'Members', icon: Users },
    { id: 'plans', label: 'Plans', icon: Layers },
    {
      id: 'attendance',
      label: 'Attendance',
      icon: Clock,
      badge: currentlyInside > 0 ? `${currentlyInside} in` : null,
      badgeType: 'live'
    },
    {
      id: 'payments',
      label: 'Payments',
      icon: CreditCard,
      badge: pendingMembersCount > 0 ? `${pendingMembersCount} due` : null,
      badgeType: 'warn'
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: MessageCircle,
      badge: expiringCount > 0 ? `${expiringCount} exp` : null,
      badgeType: 'warn'
    }
  ];

  if (user?.role === 'owner') {
    navItems.push({ id: 'managers', label: 'Managers', icon: Shield });
  }

  return (
    <>
      <div className={`sidebar-backdrop ${isOpen ? 'open' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img
            src="/logo.jpg"
            alt="UniversalFitness Studio"
            className="brand-logo-img sidebar-logo-img"
          />
          <div className="brand-text" style={{ flex: 1, minWidth: 0 }}>
            <h2>UniversalFitness</h2>
            <span>Studio • Gym Management</span>
          </div>
          {isOpen && (
            <button onClick={onClose} className="close-btn mobile-menu-btn" aria-label="Close menu">
              <X size={20} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Modules</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => {
                  onSelectModule(item.id);
                  onClose();
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge && (
                  <span className={`nav-badge ${item.badgeType === 'warn' ? 'nav-badge-warn' : ''}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="avatar" style={
              user?.role === 'owner'
                ? { background: 'var(--accent-light)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                : undefined
            }>
              {getInitials(user?.username)}
            </div>
            <div className="sidebar-user-meta">
              <div className="sidebar-user-name">{user?.username || 'Staff'}</div>
              <div className="sidebar-user-role" style={{ color: user?.role === 'owner' ? 'var(--accent)' : 'var(--primary)' }}>
                {user?.role || 'staff'}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="btn btn-ghost btn-icon"
              title="Sign Out"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
