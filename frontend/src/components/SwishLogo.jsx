import { Link } from 'react-router-dom';
import SwishGlobe from './SwishGlobe';

export default function SwishLogo({ globe = false }) {
  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="auth-brand">
        <Link to="/" aria-label="Swish home">
          SW<span>I</span>SH
        </Link>
        {globe ? <SwishGlobe /> : <img src="/sunset.svg" alt="" />}
        <small>Connect. Create. Share.</small>
      </header>
    </>
  );
}
