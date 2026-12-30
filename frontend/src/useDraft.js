import { useState } from 'react';
import { useAuth } from './context/useAuth';

export default function useDraft(scope, initial = '') {
  const { user } = useAuth();
  const key = 'swish.draft.' + (user?._id || user?.id) + '.' + scope;
  const [draft, set] = useState(() => {
    try {
      const old = JSON.parse(sessionStorage.getItem(key));
      if (old && old.until > Date.now()) return old;
      sessionStorage.removeItem(key);
    } catch { /* Memory only when storage is blocked. */ }
    return { text: initial };
  });
  function update(text, id = undefined) {
    const next = { text, id, until: Date.now() + 86400000 };
    set(next);
    try {
      if (text || id) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* Keep editing in memory. */ }
  }
  return [draft.text, update, draft.id];
}
