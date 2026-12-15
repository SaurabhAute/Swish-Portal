import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthInput from '../components/AuthInput';
import PasswordInput from '../components/PasswordInput';
import AuthButton from '../components/AuthButton';
import SwishLogo from '../components/SwishLogo';
import TurnstileWidget from '../components/TurnstileWidget';
import { useAuth } from '../context/AuthContext';

const Register = () => {
  const navigate = useNavigate();
  const { register } = useAuth();
  
  const [formData, setFormData] = useState({ 
    firstName: '',
    lastName: '',
    email: '', 
    password: '',
    confirmPassword: '',
    inviteCode: ''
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
      setError('Password must be at least 8 characters and include uppercase, lowercase, and a number');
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
      <SwishLogo />

      {/* Right Auth Content */}
      <div className="auth-content">
        {/* Mobile logo */}
        <div className="mobile-logo">
          <div className="brand-logo">SWISH</div>
          <p>Connect. Create. Share.</p>
        </div>

        <div className="glass-card">
          <div className="card-header">
            <h2>Create your account ✨</h2>
            <p>Join Swish and start sharing.</p>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="name-row">
              <AuthInput
                id="firstName"
                label="First Name"
                placeholder="First name"
                value={formData.firstName}
                onChange={handleChange}
              />
              <AuthInput
                id="lastName"
                label="Last Name"
                placeholder="Last name"
                value={formData.lastName}
                onChange={handleChange}
              />
            </div>

            <AuthInput
              id="email"
              label="Email"
              type="email"
              placeholder="Enter your email"
              value={formData.email}
              onChange={handleChange}
            />

            <PasswordInput
              id="password"
              label="Password"
              placeholder="Create a password"
              value={formData.password}
              onChange={handleChange}
            />

            <PasswordInput
              id="confirmPassword"
              label="Confirm Password"
              placeholder="Confirm your password"
              value={formData.confirmPassword}
              onChange={handleChange}
            />

            <AuthInput
              id="inviteCode"
              label="Invite Code (optional if using campus email)"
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

            {error && <div className="error-banner">{error}</div>}

            <AuthButton type="submit" isLoading={loading}>
              Create Account
            </AuthButton>
          </form>

          <div className="auth-footer">
            Already have an account? <Link to="/login" className="auth-link">Sign in</Link>
          </div>
          
          <div className="terms-text">
            By continuing, you agree to the Terms &amp; Privacy Policy.
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
