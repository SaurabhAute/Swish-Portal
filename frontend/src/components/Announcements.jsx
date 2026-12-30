import { useEffect, useRef, useState } from 'react';
import Skeleton from './Skeleton';
import useDraft from '../useDraft';
import { announcements } from '../services/api';
import './MemberSafety.css';

export default function Announcements({ editor = false }) {
  const [items, setItems] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const title = useRef(null);
  const form = useRef(null);
  const trigger = useRef(null);
  const [saved, persist, submission] = useDraft('announcement');
  const restored = saved ? JSON.parse(saved) : {};
  const [cursor, setCursor] = useState(null);
  async function older() {
    setBusy(true);
    try {
      const page = await announcements.list(cursor);
      setItems(prev => [...prev, ...page.announcements]);
      setCursor(page.nextCursor);
      setError('');
    } catch { setError('Cannot load earlier announcements.'); }
    finally { setBusy(false); }
  }
  async function reload() {
    try { const page = await announcements.list(); setItems(page.announcements); setCursor(page.nextCursor); setError(''); }
    catch { setError('Could not load announcements.'); }
  }
  useEffect(() => {
    let live = true;
    announcements.list()
      .then(rows => { if (live) { setItems(rows.announcements); setCursor(rows.nextCursor); } })
      .catch(() => { if (live) setError('Could not load announcements.'); });
    return () => { live = false; };
  }, []);
  function close() {
    setDraft(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  async function submit(entry, remove = false) {
    if (busy || (remove && !window.confirm('Remove this announcement for everyone?'))) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await announcements.save(entry, remove);
      setNotice(result.message);
      if (!remove && !draft) { title.current.value = ''; form.current.elements.body.value = ''; }
      close();
      if (!remove && !draft) persist('');
      await reload();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not confirm this change. Check the list before retrying.');
    } finally { setBusy(false); }
  }
  return <section className="member-safety campus-notices" aria-label="Campus announcements">
    <h2>Campus announcements</h2>
    {editor && <form aria-describedby="announcement-feedback" ref={form} onChange={e => {
      if (!draft) persist(JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))));
    }} onSubmit={e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget));
      const requestId = submission || crypto.randomUUID();
      if (!draft) persist(JSON.stringify(data), requestId);
      submit({ ...draft, ...data, requestId });
    }} key={draft?._id || 'new'}>
      <label>Title<input ref={title} name="title" defaultValue={draft?.title ?? restored.title ?? ''} maxLength={100} required disabled={busy} /></label>
      <label>Message<textarea name="body" defaultValue={draft?.body ?? restored.body ?? ''} maxLength={2000} required disabled={busy} /></label>
      <button disabled={busy}>{draft ? 'Save announcement' : 'Publish announcement'}</button>
      {draft && <button type="button" disabled={busy} onClick={close}>Cancel edit</button>}
    </form>}
    <div id="announcement-feedback">
    <p role="status">{busy ? 'Saving…' : !items && !error ? 'Loading announcements…' : notice}</p>
    {error && <div role="alert">{error} <button onClick={reload}>Reload announcements</button></div>}
    </div>
    {!items && !error && <Skeleton compact label="Loading notices" />}
    {items?.length === 0 && <p>No announcements yet.</p>}
    {items?.map(item => <article key={item._id}>
      <small>Swish Administration · {new Date(item.createdAt).toLocaleDateString()}</small>
      <h3>{item.title}</h3>
      <p style={{ whiteSpace: 'pre-wrap' }}>{item.body}</p>
      {editor && <>
        <button disabled={busy} onClick={e => {
          trigger.current = e.currentTarget;
          setDraft(item);
          requestAnimationFrame(() => title.current?.focus());
        }}>Edit announcement</button>
        <button disabled={busy} onClick={() => submit(item, true)}>Remove announcement</button>
      </>}
    </article>)}
    {cursor && <button disabled={busy} onClick={older}>Older announcements</button>}
  </section>;
}
