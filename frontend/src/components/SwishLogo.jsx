import { Link } from 'react-router-dom';

export default function SwishLogo() {
  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="auth-brand">
        <Link to="/" aria-label="Swish home">
          SW<span>I</span>SH
        </Link>
        <img src="/sunset.svg" alt="" />
        <small>Connect. Create. Share.</small>
      </header>
    </>
  );
}
