import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthInput from '../components/AuthInput';
import AuthButton from '../components/AuthButton';
import SwishLogo from '../components/SwishLogo';
import TurnstileWidget from '../components/TurnstileWidget';
import { authService } from '../services/api';

const ForgotPassword = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) {
      setError('Please enter your email address');
      return;
    }

    if (import.meta.env.VITE_TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the human verification check.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await authService.forgotPassword(email, turnstileToken);
      setSubmittedMessage(
        data?.message ||
          'If an account with that email exists, password reset instructions have been sent.',
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to request password reset');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-layout">
      {/* Left Branding */}
      <SwishLogo globe />

      {/* Right Content */}
      <main id="main-content" className="auth-content">
        <div className="glass-card">
          <div className="card-header" aria-live="polite">
            <h1>Reset Password</h1>
            <p>Enter your email to receive a password reset token</p>
          </div>

          {!submittedMessage ? (
            <form aria-describedby={error ? 'form-error' : undefined} onSubmit={handleSubmit}>
              <AuthInput
                id="email"
                required
                autoComplete="email"
                aria-describedby={error ? 'form-error' : undefined}
                label="Registered Email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
              />

              <TurnstileWidget
                onVerify={(token) => {
                  setTurnstileToken(token);
                  setError('');
                }}
                onExpire={() => setTurnstileToken('')}
              />

              {error && (
                <div role="alert" id="form-error" className="error-banner">
                  {error}
                </div>
              )}

              <AuthButton type="submit" isLoading={loading}>
                Send Reset Instructions
              </AuthButton>
            </form>
          ) : (
            <div className="reset-success-box" style={{ marginTop: '1rem' }}>
              <div
                style={{
                  background: 'rgba(52, 211, 153, 0.12)',
                  border: '1px solid rgba(52, 211, 153, 0.3)',
                  padding: '1rem',
                  borderRadius: '10px',
                  marginBottom: '1.25rem',
                  color: 'var(--success)',
                  fontSize: '0.9rem',
                }}
              >
                {submittedMessage}
              </div>

              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate('/reset-password')}
                style={{ width: '100%', marginBottom: '1rem' }}
              >
                Have a reset token? Reset Password →
              </button>
            </div>
          )}

          <div className="auth-footer" style={{ marginTop: '1.5rem' }}>
            Remembered your password?{' '}
            <Link to="/login" className="auth-link">
              Back to Sign In
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default ForgotPassword;
