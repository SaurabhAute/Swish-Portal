import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bookmark, Copy } from 'lucide-react';
import { discovery } from '../services/api';
import useDraft from '../useDraft';

export function Caption({ post }) {
  return post.caption.split(/(#[\p{L}\p{N}\p{M}_]+)/gu).map((text, i) => {
    const tag = text.slice(1).normalize('NFC').toLowerCase();
    return text.startsWith('#') && post.tags?.includes(tag)
      ? <Link key={i} to={'/hashtags/' + encodeURIComponent(tag)}>{text}</Link> : text;
  });
}

function Editor({ post, done }) {
  const [text, update] = useDraft('edit.' + post._id + '.' + post.revision, post.caption);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function close(item) {
    update('');
    done(item);
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try { close(await discovery.edit(post._id, text, post.revision)); }
    catch (err) {
      setError(err.response?.data?.message || 'Could not confirm changes. Check the post before retrying.');
      setBusy(false);
    }
  }
  return <form className="paper-edit" onSubmit={save} onKeyDown={e => {
    if (e.key === 'Escape' && !busy) close();
  }}>
    <label>Caption · {text.length}/500
      <textarea autoFocus rows={4} maxLength={500} disabled={busy} value={text} onChange={e => update(e.target.value)} />
    </label>
    <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    <button type="button" className="btn-outline-sm" disabled={busy} onClick={() => close()}>Cancel</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export default function PostTools({ post, owner, onEdit, onUnsave }) {
  const [saved, setSaved] = useState(post.saved);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const [fallback, setFallback] = useState('');
  const edit = useRef(null);
  const { pathname } = useLocation();
  const path = '/posts/' + post._id;
  async function copy() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setFallback('');
      setNotice('Link copied.');
    } catch {
      setNotice('Copy the selected link manually.');
      setFallback(url);
    }
  }
  async function bookmark() {
    if (busy) return;
    setBusy(true);
    setSaved(!saved);
    try {
      await discovery.save(post._id, !saved);
      setNotice(saved ? 'Bookmark removed.' : 'Saved to your profile.');
      if (saved) onUnsave?.(post._id);
    } catch {
      setSaved(saved);
      setNotice('Could not update bookmark. Try again.');
    } finally { setBusy(false); }
  }
  return <>
    <div className="post-tools">
      {pathname !== path && <Link to={path}>Open post</Link>}
      <button className="btn-outline-sm" onClick={bookmark} disabled={busy} aria-pressed={!!saved}>
        <Bookmark size={16} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />{saved ? 'Saved' : 'Save'}
      </button>
      <button className="btn-outline-sm" onClick={copy}><Copy size={16} aria-hidden="true" />Copy link</button>
      {owner && <button className="btn-outline-sm" ref={edit} aria-expanded={editing}
        onClick={() => setEditing(true)}>Edit post</button>}
      {post.editedAt && <small>Edited</small>}
      <span role="status">{notice}</span>
      {fallback && <input autoFocus readOnly aria-label="Post link" value={fallback}
        onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Escape') setFallback(''); }} />}
    </div>
    {editing && <Editor post={post} done={item => {
      if (item) { onEdit(item); setNotice('Caption updated.'); }
      setEditing(false);
      edit.current?.focus();
    }} />}
  </>;
}
