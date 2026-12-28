import { useEffect, useState } from 'react';
import { loadMedia } from '../services/api';

function MemberImage({ src, alt, ...props }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl;
    loadMedia(src, controller.signal).then(value => {
      if (controller.signal.aborted) return URL.revokeObjectURL(value);
      objectUrl = value;
      setUrl(value);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, attempt]);
  if (failed) return <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Image unavailable. Retry</button>;
  if (!url) return <span role="status">Loading image…</span>;
  return <img {...props} src={url} alt={alt} />;
}

export default function PostImage({ src, alt, ...props }) {
  return src?.startsWith('/media/posts/')
    ? <MemberImage key={src} src={src} alt={alt} {...props} />
    : <img src={src} alt={alt} {...props} />;
}
