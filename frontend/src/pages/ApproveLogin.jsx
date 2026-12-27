import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthButton from '../components/AuthButton';
import SwishLogo from '../components/SwishLogo';
import { authService } from '../services/api';

const ApproveLogin = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const action = searchParams.get('action') || '';

  const isValidParams = Boolean(token && (action === 'approve' || action === 'deny'));

  const [status, setStatus] = useState(isValidParams ? 'confirm' : 'error'); // confirm | approved | denied | error
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(
    isValidParams
      ? action === 'approve'
        ? 'Confirm that you want to approve this login attempt.'
        : 'Confirm that you want to block this login attempt.'
      : 'Invalid or expired approval link'
  );

  const handleConfirm = async (chosenAction) => {
    if (loading) return;
    setLoading(true);
    try {
      const data = await authService.respondLoginApproval(token, chosenAction);
      setStatus(data.status === 'approved' ? 'approved' : 'denied');
      setMessage(data.message);
    } catch (err) {
      setStatus('error');
      setMessage(err.response?.data?.message || 'Invalid or expired approval link');
    } finally {
      setLoading(false);
    }
  };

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
              {status === 'confirm' && (action === 'approve' ? 'Approve Login?' : 'Block Login?')}
              {status === 'approved' && 'Login Approved'}
              {status === 'denied' && 'Login Blocked'}
              {status === 'error' && 'Approval Failed'}
            </h2>
            <p>{message}</p>
          </div>

          {status === 'confirm' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <AuthButton
                type="button"
                isLoading={loading}
                onClick={() => handleConfirm(action)}
              >
                {action === 'approve' ? 'Yes, it was me (Approve)' : "No, it wasn't me (Block)"}
              </AuthButton>
              <button
                type="button"
                className="btn-outline"
                disabled={loading}
                onClick={() => handleConfirm(action === 'approve' ? 'deny' : 'approve')}
                style={{ width: '100%' }}
              >
                {action === 'approve' ? "No, it wasn't me (Block instead)" : 'Approve instead'}
              </button>
            </div>
          )}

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
