import { useEffect, useState } from 'react';
import { safety } from '../services/api';
import './MemberSafety.css';

export function Preferences({ target }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    safety.preferences().then(data => { if (live) setRows(data); })
      .catch(() => { if (live) setError('Could not load preferences. Reload to retry.'); });
    return () => { live = false; };
  }, []);
  async function change(id, kind, remove) {
    if (busy || (!remove && kind === 'block' && !window.confirm('Block this member? Both follows will be removed. Unblocking will not restore them.'))) return;
    setBusy(true);
    setError('');
    try {
      await safety.change(id, kind, remove);
      if (!remove && kind === 'block') return window.location.replace('/dashboard');
      setRows(await safety.preferences());
      setStatus('Preferences saved.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not confirm your change. Try again.');
    } finally { setBusy(false); }
  }
  return <div className="member-safety">
    {!target && <h2>Blocked and muted members</h2>}
    {!rows && !error && <p role="status">Loading preferences…</p>}
    {rows && (target ? ['block','mute'].map(kind => {
      const active = rows.some(r => r.id === target && r.kind === kind);
      return <button type="button" key={kind} disabled={busy} onClick={() => change(target,kind,active)}>
        {active ? 'Un' + kind : kind === 'block' ? 'Block' : 'Mute'}
      </button>;
    }) : rows.length ? rows.map(r => <p key={r.kind + r.id}>{r.name} <button type="button" disabled={busy}
      onClick={() => change(r.id,r.kind,true)}>Un{r.kind}</button></p>) : <p>No blocked or muted members.</p>)}
    <p role="status">{busy ? 'Saving…' : status}</p>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function ManageMember({ member, reload }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const s = member.suspension;
  const feedback = 'account-feedback-' + member.id;
  async function save(action, data) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await safety.manage(member.id, action, data);
      setStatus('Account updated.');
      await reload();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not confirm update. Refresh before retrying.');
    } finally { setBusy(false); }
  }
  return <details className="member-safety">
    <summary>Manage {member.name}</summary>
    <form aria-describedby={feedback} onSubmit={e => { e.preventDefault(); save('role', { role: e.target.elements.role.value }); }}>
      <label>Member role<select name="role" required defaultValue={member.role}>
        <option value="">Choose role</option><option value="student">Student</option><option value="faculty">Faculty</option>
      </select></label>
      <button disabled={busy}>Save role</button>
    </form>
    {s ? <><p>Suspended until {new Date(s.until).toLocaleString()} — {s.reason}</p>
      <button disabled={busy} onClick={() => save('suspension')}>Lift suspension</button></>
      : <form onSubmit={e => {
        e.preventDefault();
        const { reason, until } = e.target.elements;
        if (window.confirm('Suspend this account until ' + new Date(until.value).toLocaleString() + '?'))
          save('suspension', { reason: reason.value, until: new Date(until.value).toISOString() });
      }}>
        <label>Reason<input name="reason" required maxLength={300} /></label>
        <label>End (local time)<input name="until" type="datetime-local" required /></label>
        <button disabled={busy}>Suspend</button>
      </form>}
    <div id={feedback}>
      <p role="status">{busy ? 'Saving…' : status}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
