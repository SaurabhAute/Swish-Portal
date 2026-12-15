import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SwishLogo from '../components/SwishLogo';
import { authService } from '../services/api';

const ApproveLogin = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const action = searchParams.get('action') || '';

  const [status, setStatus] = useState('loading'); // loading | approved | denied | error
  const [message, setMessage] = useState('Processing your response...');

  useEffect(() => {
    let active = true;

    async function processApproval() {
      if (!token || (action !== 'approve' && action !== 'deny')) {
        if (!active) return;
        setStatus('error');
        setMessage('Invalid or expired approval link');
        return;
      }

      try {
        const data = await authService.respondLoginApproval(token, action);
        if (!active) return;
        setStatus(data.status === 'approved' ? 'approved' : 'denied');
        setMessage(data.message);
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setMessage(err.response?.data?.message || 'Invalid or expired approval link');
      }
    }

    processApproval();
    return () => {
      active = false;
    };
  }, [token, action]);

  return (
    <div className="auth-layout">
      <SwishLogo />

      <div className="auth-content">
        <div className="mobile-logo">
          <div className="brand-logo">SWISH</div>
          <p>Connect. Create. Share.</p>
        </div>

        <div className="glass-card">
          <div className="card-header">
            <h2>
              {status === 'loading' && 'Checking request...'}
              {status === 'approved' && 'Login Approved'}
              {status === 'denied' && 'Login Blocked'}
              {status === 'error' && 'Approval Failed'}
            </h2>
            <p>{message}</p>
          </div>

          <div className="auth-footer" style={{ marginTop: '1.5rem' }}>
            <Link to="/login" className="auth-link">
              Return to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ApproveLogin;
