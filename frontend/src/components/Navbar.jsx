import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import NotificationBell from './NotificationBell';

const Navbar = ({ isOtherProfile = false, notificationSlot = null }) => {
  const { user, logout } = useAuth();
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
    { to: '/dashboard', label: 'Feed', active: pathname === '/dashboard' },
    { to: '/explore', label: 'Explore', active: pathname === '/explore' },
    { to: '/create', label: 'Create', active: pathname === '/create' },
    {
      to: '/profile',
      label: 'Profile',
      active: pathname.startsWith('/profile') && !isOtherProfile,
    },
  ];

  if (user?.role === 'admin') {
    navItems.push({
      to: '/admin',
      label: 'Admin Dashboard',
      active: pathname === '/admin',
    });
  }

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="profile-nav-header">
        <div className="nav-brand">
          <Link to="/" className="brand-logo-text" aria-label="Swish Home">
            SWISH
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
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="nav-user-actions">
          {notificationSlot ?? <NotificationBell />}

          <Link
            to="/profile"
            className="nav-user-info"
            style={{ textDecoration: 'none' }}
            aria-label="Open your profile"
          >
            {user?.profile?.avatar ? (
              <img
                src={user.profile.avatar}
                alt={`${displayName || 'User'} avatar`}
                className="nav-avatar-img"
              />
            ) : (
              <div className="nav-avatar-fallback" aria-hidden="true">
                {userInitial}
              </div>
            )}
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
            aria-controls="primary-mobile-nav"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav
          id="primary-mobile-nav"
          className="nav-mobile-drawer"
          aria-label="Mobile navigation"
        >
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`nav-mobile-item ${item.active ? 'nav-item-active' : ''}`}
              aria-current={item.active ? 'page' : undefined}
              onClick={() => setOpenForPath(null)}
            >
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
