import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, Compass, LayoutList, Menu, Plus, Shield, UserRound, X } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import NotificationBell from './NotificationBell';
import '../styles/signed-in-nav.css';

const Navbar = ({ isOtherProfile = false, notificationSlot = null }) => {
  const { user, logout: signOut } = useAuth();
  function logout() {
    try {
      Object.keys(sessionStorage).filter(key => key.startsWith('swish.draft.'))
        .forEach(key => sessionStorage.removeItem(key));
    } finally { signOut(); }
  }
  const location = useLocation();
  const pathname = location.pathname;
  const [openForPath, setOpenForPath] = useState(null);
  const mobileMenuOpen = openForPath === pathname;

  const userInitial =
    user?.profile?.firstName?.charAt(0)?.toUpperCase() ||
    user?.email?.charAt(0)?.toUpperCase() ||
    '?';

  const displayName = user?.profile?.firstName
    ? `${user.profile.firstName} ${user.profile.lastName || ''}`.trim()
    : user?.email;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenForPath(null);
        document.querySelector('.nav-mobile-toggle')?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const navItems = [
    { to: '/dashboard', label: 'Feed', icon: LayoutList, active: pathname === '/dashboard' },
    { to: '/explore', label: 'Explore', icon: Compass, active: pathname === '/explore' },
    { to: '/search', label: 'Search', icon: Search, active: pathname === '/search' },
    { to: '/create', label: 'Create', icon: Plus, active: pathname === '/create' },
    {
      to: '/profile',
      label: 'Profile',
      icon: UserRound,
      active: pathname.startsWith('/profile') && !isOtherProfile,
    },
  ];

  if (user?.role === 'admin') {
    navItems.push({
      to: '/admin',
      label: 'Admin',
      icon: Shield,
      active: pathname === '/admin',
    });
  }

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="profile-nav-header signed-in-nav">
        <div className="nav-brand">
          <Link to="/dashboard" className="brand-logo-text" aria-label="Swish feed">
            SW<span>I</span>SH
          </Link>
          <span className="nav-badge">Campus</span>
        </div>

        <nav className="nav-links" aria-label="Primary navigation">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`nav-item ${item.active ? 'nav-item-active' : ''}`}
              aria-current={item.active ? 'page' : undefined}
            >
                <item.icon size={16} aria-hidden="true" />
                {item.label}
            </Link>
          ))}
        </nav>

        <div className="nav-user-actions">
          {notificationSlot ?? <NotificationBell />}

          <Link to="/profile" className="nav-user-info" style={{ textDecoration: 'none' }}>
            {user?.profile?.avatar ? (
              <img src={user.profile.avatar} alt="" className="nav-avatar-img" />
            ) : (
              <div className="nav-avatar-fallback" aria-hidden="true">
                {userInitial}
              </div>
            )}
            <span className="visually-hidden">Open your profile</span>
            <span className="nav-username">{displayName}</span>
          </Link>

          <button
            type="button"
            onClick={logout}
            className="btn-outline btn-logout nav-desktop-logout"
          >
            Logout
          </button>

          <button
            type="button"
            className="nav-mobile-toggle"
            onClick={() => setOpenForPath((prev) => (prev === pathname ? null : pathname))}
            aria-expanded={mobileMenuOpen}
            aria-controls={mobileMenuOpen ? 'primary-mobile-nav' : undefined}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? (
              <X size={20} aria-hidden="true" />
            ) : (
              <Menu size={20} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav id="primary-mobile-nav" className="nav-mobile-drawer" aria-label="Mobile navigation">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`nav-mobile-item ${item.active ? 'nav-item-active' : ''}`}
              aria-current={item.active ? 'page' : undefined}
              onClick={() => setOpenForPath(null)}
            >
              <item.icon size={18} aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => {
              setOpenForPath(null);
              logout();
            }}
            className="btn-outline btn-logout nav-mobile-logout"
          >
            Logout
          </button>
        </nav>
      )}
    </>
  );
};

export default Navbar;
