import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthInput from '../components/AuthInput';
import PasswordInput from '../components/PasswordInput';
import AuthButton from '../components/AuthButton';
import SwishLogo from '../components/SwishLogo';
import TurnstileWidget from '../components/TurnstileWidget';
import { useAuth } from '../context/useAuth';
import { authService } from '../services/api';

const Login = () => {
  const navigate = useNavigate();
  const { login, completeAuth } = useAuth();

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState(() => sessionStorage.getItem('swish_status') || '');
  useEffect(() => { sessionStorage.removeItem('swish_status'); }, []);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [googleInviteCode, setGoogleInviteCode] = useState('');
  const [showGoogleInvite, setShowGoogleInvite] = useState(false);
  const [requiresVerification, setRequiresVerification] = useState(false);
  const [approvalPollId, setApprovalPollId] = useState('');
  const [approvalMessage, setApprovalMessage] = useState('');

  useEffect(() => {
    if (!approvalPollId) return undefined;

    let active = true;
    const interval = setInterval(async () => {
      try {
        const data = await authService.loginStatus(approvalPollId);
        if (!active) return;
        if (data.status === 'approved' && data.token) {
          clearInterval(interval);
          completeAuth(data);
          navigate('/dashboard');
        }
      } catch (err) {
        if (!active) return;
        const status = err.response?.data?.status;
        if (status === 'denied' || status === 'expired' || err.response?.status === 403) {
          clearInterval(interval);
          setApprovalPollId('');
          setApprovalMessage('');
          setError(err.response?.data?.message || 'Login approval was denied or expired.');
        }
      }
    }, 2500);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [approvalPollId, completeAuth, navigate]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.id]: e.target.value });
    setError('');
    setRequiresVerification(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.email || !formData.password) {
      setError('Please fill in all fields');
      return;
    }

    if (import.meta.env.VITE_TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the human verification check.');
      return;
    }

    setLoading(true);
    setRequiresVerification(false);
    const result = await login({
      ...formData,
      ...(turnstileToken ? { turnstileToken } : {}),
    });
    setLoading(false);

    if (result.success) {
      navigate('/dashboard');
    } else if (result.requiresApproval && result.pollId) {
      setApprovalPollId(result.pollId);
      setApprovalMessage(
        result.message || 'Check your email and click "Yes, it was me" to finish signing in.',
      );
    } else {
      setError(result.error);
      setRequiresVerification(Boolean(result.requiresVerification));
    }
  };

  const handleGoogleLogin = () => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      setError('Google Sign-In is not configured yet (missing VITE_GOOGLE_CLIENT_ID).');
      return;
    }

    if (!window.google?.accounts?.oauth2?.initTokenClient) {
      setError('Google Sign-In is still loading. Please try again in a moment.');
      return;
    }

    setError('');
    setGoogleLoading(true);

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: async (tokenResponse) => {
        if (tokenResponse?.error || !tokenResponse?.access_token) {
          setGoogleLoading(false);
          if (tokenResponse?.error !== 'access_denied') {
            setError('Google sign-in could not be completed.');
          }
          return;
        }

        try {
          const data = await authService.googleLogin({
            accessToken: tokenResponse.access_token,
            ...(googleInviteCode.trim() ? { inviteCode: googleInviteCode.trim() } : {}),
          });
          completeAuth(data);
          navigate('/dashboard');
        } catch (err) {
          if (err.response?.status === 403) {
            setShowGoogleInvite(true);
          }
          setError(err.response?.data?.message || 'Google sign-in failed');
        } finally {
          setGoogleLoading(false);
        }
      },
      error_callback: () => {
        setGoogleLoading(false);
      },
    });

    tokenClient.requestAccessToken();
  };

  return (
    <div className="auth-layout">
      {/* Left Branding — Desktop only */}
      <SwishLogo globe />

      {/* Right Auth Content */}
      <main id="main-content" className="auth-content">
        <div className="glass-card">
          {approvalPollId ? (
            <div>
              <div className="card-header" aria-live="polite">
                <h1>Check your email</h1>
                <p>{approvalMessage}</p>
              </div>
              <p
                style={{
                  fontSize: '0.9rem',
                  color: 'var(--text-secondary)',
                  marginBottom: '1.25rem',
                }}
              >
                Waiting for approval from <strong>{formData.email}</strong>. This page will sign you
                in automatically once you click &ldquo;Yes, it was me&rdquo;.
              </p>
              <button
                type="button"
                className="btn-outline"
                style={{ width: '100%' }}
                onClick={() => {
                  setApprovalPollId('');
                  setApprovalMessage('');
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <div className="card-header" aria-live="polite">
                <h1>Welcome back</h1>
                <p>Sign in to continue to Swish</p>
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
                  value={formData.email}
                  onChange={handleChange}
                />

                <PasswordInput
                  id="password"
                  required
                  autoComplete="current-password"
                  aria-describedby={error ? 'form-error' : undefined}
                  label="Password"
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={handleChange}
                />

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    marginTop: '-0.25rem',
                    marginBottom: '1rem',
                  }}
                >
                  <Link to="/forgot-password" className="auth-link" style={{ fontSize: '0.8rem' }}>
                    Forgot password?
                  </Link>
                </div>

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
                {requiresVerification && (
                  <div style={{ marginBottom: '1rem', textAlign: 'center' }}>
                    <Link
                      to="/verify-email"
                      state={{ email: formData.email }}
                      className="auth-link"
                      style={{ fontSize: '0.85rem' }}
                    >
                      Verify your email address →
                    </Link>
                  </div>
                )}

                <AuthButton type="submit" isLoading={loading}>
                  Sign In
                </AuthButton>
              </form>
            </>
          )}

          <div className="divider">or continue with</div>

          <button
            type="button"
            className="btn-google"
            onClick={handleGoogleLogin}
            disabled={googleLoading || loading}
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
            {googleLoading ? 'Connecting to Google…' : 'Continue with Google'}
          </button>

          {showGoogleInvite ? (
            <div style={{ marginTop: '0.75rem' }}>
              <AuthInput
                id="googleInviteCode"
                label="Campus Invite Code (required for external Google accounts)"
                type="text"
                placeholder="Enter invite code, then click Continue with Google"
                value={googleInviteCode}
                onChange={(e) => {
                  setGoogleInviteCode(e.target.value);
                  setError('');
                }}
              />
            </div>
          ) : (
            <div style={{ marginTop: '0.6rem', textAlign: 'center' }}>
              <button
                type="button"
                className="auth-link"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                }}
                onClick={() => setShowGoogleInvite(true)}
              >
                External email? Enter an invite code for Google sign-in
              </button>
            </div>
          )}

          <div className="auth-footer">
            Don't have an account?{' '}
            <Link to="/register" className="auth-link">
              Create account
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Login;
