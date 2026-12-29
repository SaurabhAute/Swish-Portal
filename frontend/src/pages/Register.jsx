import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthInput from '../components/AuthInput';
import PasswordInput from '../components/PasswordInput';
import AuthButton from '../components/AuthButton';
import SwishLogo from '../components/SwishLogo';
import TurnstileWidget from '../components/TurnstileWidget';
import { useAuth } from '../context/useAuth';

const Register = () => {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
    inviteCode: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.id]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.firstName || !formData.email || !formData.password || !formData.confirmPassword) {
      setError('Please fill in all required fields');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (
      formData.password.length < 8 ||
      !/[A-Z]/.test(formData.password) ||
      !/[a-z]/.test(formData.password) ||
      !/[0-9]/.test(formData.password)
    ) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, and a number',
      );
      return;
    }

    if (import.meta.env.VITE_TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the human verification check.');
      return;
    }

    setLoading(true);
    const payload = {
      firstName: formData.firstName,
      lastName: formData.lastName,
      email: formData.email,
      password: formData.password,
      ...(formData.inviteCode.trim() ? { inviteCode: formData.inviteCode.trim() } : {}),
      ...(turnstileToken ? { turnstileToken } : {}),
    };

    const result = await register(payload);
    setLoading(false);

    if (result.success) {
      navigate('/verify-email', {
        state: { email: formData.email, message: result.message, codeSent: true },
      });
    } else {
      setError(result.error);
    }
  };

  return (
    <div className="auth-layout">
      {/* Left Branding — Desktop only */}
      <SwishLogo globe />

      {/* Right Auth Content */}
      <main id="main-content" className="auth-content">
        <div className="glass-card">
          <div className="card-header" aria-live="polite">
            <h1>Create your account</h1>
            <p>Join Swish and start sharing.</p>
          </div>

          <form aria-describedby={error ? 'form-error' : undefined} onSubmit={handleSubmit}>
            <div className="name-row">
              <AuthInput
                id="firstName"
                required
                autoComplete="given-name"
                aria-describedby={error ? 'form-error' : undefined}
                label="First Name"
                placeholder="First name"
                value={formData.firstName}
                onChange={handleChange}
              />
              <AuthInput
                id="lastName"
                autoComplete="family-name"
                aria-describedby={error ? 'form-error' : undefined}
                label="Last Name"
                placeholder="Last name"
                value={formData.lastName}
                onChange={handleChange}
              />
            </div>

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
              autoComplete="new-password"
              aria-describedby={error ? 'form-error' : undefined}
              label="Password"
              placeholder="Create a password"
              value={formData.password}
              onChange={handleChange}
            />

            <PasswordInput
              id="confirmPassword"
              required
              autoComplete="new-password"
              aria-describedby={error ? 'form-error' : undefined}
              label="Confirm Password"
              placeholder="Confirm your password"
              value={formData.confirmPassword}
              onChange={handleChange}
            />

            <AuthInput
              id="inviteCode"
              label="Invite Code (optional for campus emails; required for external emails)"
              type="text"
              placeholder="Enter campus invite code"
              value={formData.inviteCode}
              onChange={handleChange}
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
              Create Account
            </AuthButton>
          </form>

          <div className="auth-footer">
            Already have an account?{' '}
            <Link to="/login" className="auth-link">
              Sign in
            </Link>
          </div>

          <div className="terms-text">
            By continuing, you agree to the Terms &amp; Privacy Policy.
          </div>
        </div>
      </main>
    </div>
  );
};

export default Register;
