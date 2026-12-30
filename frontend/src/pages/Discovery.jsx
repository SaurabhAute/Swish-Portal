import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import PostCard from '../components/PostCard';
import Skeleton from '../components/Skeleton';
import { discovery, postService } from '../services/api';

function Results({ kind, q, target }) {
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState();
  const [next, setNext] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await discovery.page(kind, q, cursor, controller.signal);
        if (controller.signal.aborted) return;
        const items = data.people || data.tags || data.posts;
        setRows(prev => cursor ? [...prev, ...items] : items);
        setNext(data.nextCursor);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.response?.status === 404 ?
          'This post is unavailable.' : 'Could not load results.');
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }, ['people', 'posts', 'tags'].includes(kind) && q ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [kind, q, cursor, attempt]);
  function forget(id) {
    setRows(prev => prev.filter(row => row._id !== id));
  }
  return <div className="result-block">
    {pending && <Skeleton compact={['people','tags'].includes(kind)} label="Loading results" />}
    {error && <p role="alert">{error} <button className="btn-outline-sm" onClick={() => {
      setError(''); setPending(true); retry(n => n+1);
    }}>Retry</button></p>}
    {!pending && !error && !rows.length && <p>{kind === 'saved' ? 'Bookmark a post to keep it here.' :
      kind === 'single' ? 'This post is unavailable.' : 'No matches yet.'}</p>}
    {kind === 'tags' ? <div className="tag-strip">{rows.map(tag =>
      <Link key={tag._id} to={'/hashtags/' + encodeURIComponent(tag._id)}>#{tag._id} · {tag.count}</Link>)}</div>
      : kind === 'people' ? rows.map(person =>
        <Link className="result-person" key={person.id} to={'/profile/' + person.id}>{person.name}</Link>)
      : <div className="feed-posts-list">{rows.map(post =>
        <PostCard key={post._id} post={post} target={target} onUnsave={kind === 'saved' ? forget : undefined}
          onDelete={async id => { await postService.deletePost(id); forget(id); }} />)}</div>}
    {!pending && !error && next && <button className="btn-outline" onClick={() => {
      setPending(true); setCursor(next);
    }}>More {kind === 'people' ? 'people' : 'posts'}</button>}
  </div>;
}

export function Saved() {
  return <section><h2>Saved posts</h2><p>Only you can see this list.</p><Results kind="saved" /></section>;
}

export function TrendingTags() {
  return <section className="discovery-tags"><h2>Trending hashtags</h2>
    <Results kind="tags" /><Link to="/search">Search people, posts and hashtags →</Link></section>;
}

const categories = { all: 'All', people: 'People', tags: 'Hashtags', posts: 'Posts' };

export default function Discovery() {
  const { tag, postId } = useParams();
  const [params, change] = useSearchParams();
  const q = params.get('q') || '';
  const tab = params.get('tab') || 'all';
  const target = params.get('comment');
  const parent = params.get('parent');
  return <div className="profile-page-wrapper"><Navbar />
    <main id="main-content" className="feed-main-container discovery">
      <Link to="/dashboard">← Back to feed</Link>
      <h1>{tag ? '#' + tag : postId ? 'Campus post' : 'Search'}</h1>
      {tag || postId ? <Results key={JSON.stringify([tag,postId,target,parent])} kind={tag ? 'tag' : 'single'}
        q={tag || postId} target={target ? { id: target, parent } : null} /> : <>
        <label htmlFor="campus-search">People, posts and hashtags</label>
        <input id="campus-search" type="search" value={q} maxLength={80}
          onChange={e => change({ q: e.target.value, tab }, { replace: true })} />
        <div className="tag-strip">
          {Object.entries(categories).map(([id,label]) => <button key={id} className="btn-outline-sm"
            aria-pressed={tab === id} onClick={() => change({ q, tab: id })}>{label}</button>)}
          {q && <button className="btn-outline-sm" onClick={() => change({})}>Clear search</button>}
        </div>
        {q.trim() ? Object.keys(categories).filter(id => id !== 'all' && (id === tab || tab === 'all'))
          .map(kind => <section key={kind}><h2>{categories[kind]}</h2>
            <Results key={q} kind={kind} q={q} /></section>) : <TrendingTags />}
      </>}
    </main></div>;
}
