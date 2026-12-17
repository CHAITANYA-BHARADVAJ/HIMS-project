import { useEffect, useRef, useState } from 'react';
import { getConnectionStatus } from '../../services/api';
import { Icon } from './Icon';
import himsMark from '../../assets/hims-mark.png';
import himsLogo from '../../assets/hims-logo.png';

function getInitials(name = 'User') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');
}

export function BrandMark({ size, className = '' }) {
  const style = size ? { width: size, height: size } : undefined;
  return (
    <div className={`brand-mark-box ${className}`.trim()} style={style} aria-hidden="true">
      <img src={himsMark} alt="" />
    </div>
  );
}

export function BrandLogo({ className = 'h-12 w-auto', alt = 'HIMS Logo' }) {
  return <img src={himsLogo} alt={alt} className={`object-contain select-none ${className}`} />;
}

/**
 * Unified PortalLayout shared across Patient, Doctor, Receptionist, and Admin portals
 * so every workspace shares one cohesive layout, spacing rhythm, and mobile ergonomics.
 */
export function PortalLayout({
  portalName,
  roleLabel,
  accentTeal = false,
  navGroups = [],
  activeKey,
  onSelectNav,
  user,
  onLogout,
  title,
  subtitle,
  topbarActions,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuBtnRef = useRef(null);
  const closeBtnRef = useRef(null);
  const isLive = getConnectionStatus();

  useEffect(() => {
    if (!mobileOpen) return;
    closeBtnRef.current?.focus();
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        menuBtnRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const flatNavItems = navGroups.flatMap((g) => g.items || []);
  const mobileBarItems = flatNavItems.filter((item) => !item.hideInMobileBar).slice(0, 4);

  const handleNavClick = (item) => {
    if (item.onClick) {
      item.onClick();
    } else {
      onSelectNav(item.key);
    }
    setMobileOpen(false);
  };

  return (
    <div className="portal-shell">
      <div
        aria-hidden="true"
        className={`sidebar-backdrop ${mobileOpen ? 'is-visible' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside
        id="portal-sidebar-nav"
        aria-label={portalName}
        className={`portal-sidebar ${mobileOpen ? 'is-open' : ''}`}
      >
        <div className="sidebar-brand" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <BrandMark />
            <div className="sidebar-brand-text">
              <strong>PCT-HIMS</strong>
              <small>{portalName}</small>
            </div>
          </div>
          {mobileOpen && (
            <button
              ref={closeBtnRef}
              type="button"
              className="close-btn"
              onClick={() => {
                setMobileOpen(false);
                menuBtnRef.current?.focus();
              }}
              aria-label="Close navigation menu"
            >
              ×
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label={portalName}>
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="sidebar-group-label">{group.label}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {group.items.map((item) => {
                  const isActive = activeKey === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      className={`sidebar-link ${isActive ? 'active' : ''}`}
                      onClick={() => handleNavClick(item)}
                    >
                      <Icon name={item.icon} size={17} strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <div className="user-avatar">{getInitials(user?.full_name || 'U')}</div>
            <div className="user-meta">
              <strong>{user?.full_name || 'Signed User'}</strong>
              <small>{roleLabel}</small>
            </div>
          </div>
          <button type="button" className="sidebar-link" onClick={onLogout}>
            <Icon name="logout" size={17} strokeWidth={1.75} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-topbar">
          <div className="topbar-left">
            <button
              ref={menuBtnRef}
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="portal-sidebar-nav"
            >
              <Icon name="menu" size={18} strokeWidth={1.75} />
            </button>
            <div className="topbar-title">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>

          <div className="topbar-right">
            {topbarActions}
            <span
              role="status"
              aria-live="polite"
              className={`connection-pill ${isLive ? 'is-live' : 'is-local'}`}
            >
              <span className="dot-pulse" aria-hidden="true" />
              {isLive ? 'Live API' : 'Syncing'}
            </span>
            <span className={`role-badge ${accentTeal ? 'is-teal' : ''}`}>{roleLabel}</span>
          </div>
        </header>

        <main className="portal-content">{children}</main>

        {mobileBarItems.length > 0 && (
          <nav className="portal-mobile-bar" aria-label="Quick navigation">
            {mobileBarItems.map((item) => {
              const isActive = activeKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className={`portal-mobile-tab ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavClick(item)}
                >
                  <Icon name={item.icon} size={17} strokeWidth={1.75} />
                  <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.mobileLabel || item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
