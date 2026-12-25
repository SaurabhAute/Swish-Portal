import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthInput from '../components/AuthInput';
import AuthButton from '../components/AuthButton';
import SwishLogo from '../components/SwishLogo';
import { authService } from '../services/api';
import { useAuth } from '../context/useAuth';

const VerifyEmail = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { completeAuth } = useAuth();

  const [email, setEmail] = useState(location.state?.email || '');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(location.state?.codeSent ? 60 : 0);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState(
    location.state?.message || 'Enter the 6-digit verification code sent to your email.',
  );

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !/^\d{6}$/.test(code.trim())) {
      setError('Please enter your email and the 6-digit verification code');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await authService.verifyEmail(email.trim(), code.trim());
      completeAuth(data);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired verification code');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      setError('Please enter your email address first');
      return;
    }

    setResending(true);
    setError('');
    try {
      const data = await authService.resendCode(email.trim());
      setInfoMessage(data?.message || 'A new verification code has been sent.');
      setCooldown(60);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to resend code right now');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-layout">
      <SwishLogo />

      <main id="main-content" className="auth-content">
        <div className="glass-card">
          <div className="card-header" aria-live="polite">
            <h1>Verify your email</h1>
            <p>{infoMessage}</p>
          </div>

          <form aria-describedby={error ? 'form-error' : undefined} onSubmit={handleSubmit}>
            <AuthInput
              id="email"
              required
              autoComplete="email"
              aria-describedby={error ? 'form-error' : undefined}
              label="Email"
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError('');
              }}
            />

            <AuthInput
              id="code"
              required
              autoComplete="one-time-code"
              aria-describedby={error ? 'form-error' : undefined}
              label="6-Digit Code"
              type="text"
              placeholder="123456"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                setError('');
              }}
            />

            {error && (
              <div role="alert" id="form-error" className="error-banner">
                {error}
              </div>
            )}

            <AuthButton type="submit" isLoading={loading}>
              Verify Email
            </AuthButton>
          </form>

          <div style={{ marginTop: '1rem', textAlign: 'center' }}>
            <button
              type="button"
              className="btn-outline"
              disabled={resending || cooldown > 0}
              onClick={handleResend}
              style={{ width: '100%' }}
            >
              {cooldown > 0
                ? `Resend Code in ${cooldown}s`
                : resending
                  ? 'Sending...'
                  : 'Resend Verification Code'}
            </button>
          </div>

          <div className="auth-footer">
            Already verified?{' '}
            <Link to="/login" className="auth-link">
              Sign in
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default VerifyEmail;
