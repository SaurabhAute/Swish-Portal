import React, { useCallback, useEffect, useState } from 'react';
import { adminService } from '../services/api';

const SOURCE_LABELS = {
  database: 'Database setting (overrides environment)',
  environment: 'Environment fallback (ALLOWED_EMAIL_DOMAINS)',
  none: 'None configured (invite-only registration)',
};

function formatInviteStatus(invite) {
  if (!invite.isActive) return 'Revoked';
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() <= Date.now()) return 'Expired';
  if (invite.usedCount >= invite.maxUses) return 'Exhausted';
  return 'Active';
}

const CampusManagement = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Domain settings state
  const [effectiveDomains, setEffectiveDomains] = useState([]);
  const [allowlistSource, setAllowlistSource] = useState('none');
  const [domainsDraft, setDomainsDraft] = useState('');
  const [savingDomains, setSavingDomains] = useState(false);

  // Invite creation state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMaxUses, setInviteMaxUses] = useState('1');
  const [inviteExpiresHours, setInviteExpiresHours] = useState('48');
  const [inviteNote, setInviteNote] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [newlyCreatedCode, setNewlyCreatedCode] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Invite list state
  const [inviteCodes, setInviteCodes] = useState([]);
  const [revokingId, setRevokingId] = useState('');

  const loadCampusData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [settingsData, invitesData] = await Promise.all([
        adminService.getCampusSettings(),
        adminService.getInviteCodes(),
      ]);
      const domains = settingsData.allowedDomains || [];
      setEffectiveDomains(domains);
      setAllowlistSource(settingsData.source || 'none');
      setDomainsDraft(domains.join(', '));
      setInviteCodes(invitesData.inviteCodes || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load campus management settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([adminService.getCampusSettings(), adminService.getInviteCodes()])
      .then(([settingsData, invitesData]) => {
        if (!active) return;
        const domains = settingsData.allowedDomains || [];
        setEffectiveDomains(domains);
        setAllowlistSource(settingsData.source || 'none');
        setDomainsDraft(domains.join(', '));
        setInviteCodes(invitesData.inviteCodes || []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load campus management settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSaveDomains = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');

    const parsed = domainsDraft
      .split(/[\n,]+/)
      .map((item) => item.trim().toLowerCase().replace(/^@+/, ''))
      .filter(Boolean);

    const uniqueDomains = [...new Set(parsed)];
    const removedExisting = effectiveDomains.some((d) => !uniqueDomains.includes(d));

    if (uniqueDomains.length === 0) {
      const confirmed = window.confirm(
        'Saving an empty domain list will stop all ordinary domain-based registration (invite-only mode). Continue?',
      );
      if (!confirmed) return;
    } else if (removedExisting) {
      const confirmed = window.confirm(
        'Removing an approved domain will block new sign-ups from that domain unless they have an invite code. Continue?',
      );
      if (!confirmed) return;
    }

    try {
      setSavingDomains(true);
      const data = await adminService.updateCampusSettings(uniqueDomains);
      const updated = data.allowedDomains || [];
      setEffectiveDomains(updated);
      setAllowlistSource(data.source || 'database');
      setDomainsDraft(updated.join(', '));
      setStatusMessage(
        updated.length > 0
          ? `Approved domains updated (${updated.join(', ')}).`
          : 'Approved domains cleared. Registration is now invite-only.',
      );
    } catch (err) {
      // Preserve draft input on failure
      setError(err.response?.data?.message || 'Unable to update approved domains.');
    } finally {
      setSavingDomains(false);
    }
  };

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setCopiedCode(false);

    try {
      setCreatingInvite(true);
      const payload = {
        maxUses: Number(inviteMaxUses) || 1,
        expiresInHours: Number(inviteExpiresHours) || 48,
        ...(inviteEmail.trim() ? { allowedEmail: inviteEmail.trim() } : {}),
        ...(inviteNote.trim() ? { note: inviteNote.trim() } : {}),
      };
      const data = await adminService.createInviteCode(payload);
      setNewlyCreatedCode(data.inviteCode);
      setInviteEmail('');
      setInviteMaxUses('1');
      setInviteExpiresHours('48');
      setInviteNote('');
      setStatusMessage('Invitation generated. Copy the code now — it will not be shown again.');
      const listData = await adminService.getInviteCodes();
      setInviteCodes(listData.inviteCodes || []);
    } catch (err) {
      // Preserve draft inputs on failure
      setError(err.response?.data?.message || 'Unable to generate invitation.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyCode = async () => {
    if (!newlyCreatedCode?.code) return;
    try {
      await navigator.clipboard.writeText(newlyCreatedCode.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setError('Unable to copy automatically. Please copy the code manually.');
    }
  };

  const handleRevoke = async (invite) => {
    const confirmed = window.confirm(
      `Revoke invitation ${invite.codePreview}${invite.allowedEmail ? ` for ${invite.allowedEmail}` : ''}?`,
    );
    if (!confirmed) return;

    setError('');
    setStatusMessage('');
    try {
      setRevokingId(invite._id);
      await adminService.revokeInviteCode(invite._id);
      setStatusMessage(`Invitation ${invite.codePreview} revoked.`);
      const listData = await adminService.getInviteCodes();
      setInviteCodes(listData.inviteCodes || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to revoke invitation.');
    } finally {
      setRevokingId('');
    }
  };

  return (
    <section className="campus-management" aria-labelledby="campus-management-heading">
      <h2 id="campus-management-heading">Campus Management</h2>

      {error && (
        <div role="alert" className="campus-alert">
          <p>{error}</p>
          <button type="button" onClick={loadCampusData} disabled={loading}>
            Retry
          </button>
        </div>
      )}

      {statusMessage && (
        <p role="status" aria-live="polite" className="campus-status">
          {statusMessage}
        </p>
      )}

      {loading ? (
        <p role="status">Loading campus settings and invitations...</p>
      ) : (
        <div className="campus-grid">
          <article className="campus-card">
            <h3>Approved Campus Domains</h3>
            <p className="campus-meta">
              <strong>Source:</strong> {SOURCE_LABELS[allowlistSource] || allowlistSource}
            </p>
            <p className="campus-meta">
              <strong>Effective allowlist:</strong>{' '}
              {effectiveDomains.length > 0 ? effectiveDomains.join(', ') : 'None (invite-only)'}
            </p>

            <form onSubmit={handleSaveDomains}>
              <label htmlFor="campus-domains-input">
                Domains (comma or newline separated; leave empty for invite-only)
              </label>
              <textarea
                id="campus-domains-input"
                rows={3}
                placeholder="e.g. college.edu, faculty.college.edu"
                value={domainsDraft}
                onChange={(e) => setDomainsDraft(e.target.value)}
                disabled={savingDomains}
              />
              <button type="submit" disabled={savingDomains}>
                {savingDomains ? 'Saving domains...' : 'Save Approved Domains'}
              </button>
            </form>
          </article>

          <article className="campus-card">
            <h3>Generate Temporary Invitation</h3>
            <p className="campus-meta">
              Defaults to single-use, expiring in 48 hours. An invite grants campus admission, but
              email OTP verification is still required.
            </p>

            <form onSubmit={handleCreateInvite}>
              <label htmlFor="invite-recipient-email">Recipient Email (recommended)</label>
              <input
                id="invite-recipient-email"
                type="email"
                placeholder="teammate@othercollege.edu"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                disabled={creatingInvite}
              />

              <div className="campus-row">
                <div>
                  <label htmlFor="invite-max-uses">Max Uses (1–100)</label>
                  <input
                    id="invite-max-uses"
                    type="number"
                    min={1}
                    max={100}
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(e.target.value)}
                    disabled={creatingInvite}
                  />
                </div>
                <div>
                  <label htmlFor="invite-expires-hours">Expires In (Hours)</label>
                  <input
                    id="invite-expires-hours"
                    type="number"
                    min={1}
                    max={720}
                    value={inviteExpiresHours}
                    onChange={(e) => setInviteExpiresHours(e.target.value)}
                    disabled={creatingInvite}
                  />
                </div>
              </div>

              <label htmlFor="invite-note">Note (optional)</label>
              <input
                id="invite-note"
                type="text"
                maxLength={200}
                placeholder="e.g. Demo teammate access"
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                disabled={creatingInvite}
              />

              <button type="submit" disabled={creatingInvite}>
                {creatingInvite ? 'Generating...' : 'Generate Invitation'}
              </button>
            </form>

            {newlyCreatedCode && (
              <div className="campus-secret-box" role="status" aria-live="polite">
                <p>
                  <strong>New Invite Code (shown once):</strong>
                </p>
                <code>{newlyCreatedCode.code}</code>
                <div className="actions">
                  <button type="button" onClick={handleCopyCode}>
                    {copiedCode ? 'Copied' : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setNewlyCreatedCode(null)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </article>
        </div>
      )}

      {!loading && (
        <div className="campus-invites-list">
          <h3>Invitations ({inviteCodes.length})</h3>
          {inviteCodes.length === 0 ? (
            <p>No invitations generated yet.</p>
          ) : (
            <div className="campus-invite-cards">
              {inviteCodes.map((invite) => {
                const status = formatInviteStatus(invite);
                const canRevoke = invite.isActive && status === 'Active';
                return (
                  <article key={invite._id} className="report-card">
                    <p>
                      <strong>Code:</strong> <code>{invite.codePreview}</code> —{' '}
                      <strong>Status:</strong> {status}
                    </p>
                    <p>
                      <strong>Recipient:</strong>{' '}
                      {invite.allowedEmail || 'Any eligible email (legacy)'}
                    </p>
                    <p>
                      <strong>Usage:</strong> {invite.usedCount} / {invite.maxUses}
                      {' · '}
                      <strong>Expires:</strong>{' '}
                      {invite.expiresAt
                        ? new Date(invite.expiresAt).toLocaleString()
                        : 'No expiry (legacy)'}
                    </p>
                    {invite.note && (
                      <p>
                        <strong>Note:</strong> {invite.note}
                      </p>
                    )}
                    {canRevoke && (
                      <button
                        type="button"
                        disabled={revokingId === invite._id}
                        onClick={() => handleRevoke(invite)}
                      >
                        {revokingId === invite._id ? 'Revoking...' : 'Revoke'}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default CampusManagement;
