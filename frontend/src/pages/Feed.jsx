import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { postService } from '../services/api';
import PostCard from '../components/PostCard';
import Announcements from '../components/Announcements';
import Navbar from '../components/Navbar';
import { ArrowUpRight, Camera } from 'lucide-react';
import '../styles/feed-edition.css';

const Feed = () => {
  const { user } = useAuth();

  const { state } = useLocation();
  const [notice, setNotice] = useState(state?.notice || '');
  const [posts, setPosts] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const userInitial =
    user?.profile?.firstName?.charAt(0) || user?.email?.charAt(0)?.toUpperCase() || '?';

  // Load initial feed
  const loadFeed = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await postService.getFeed({ limit: 10 });
      setPosts(data.posts);
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load feed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    postService
      .getFeed({ limit: 10 })
      .then((data) => {
        if (isMounted) {
          setPosts(data.posts);
          setNextCursor(data.nextCursor);
          setHasMore(data.hasMore);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load feed');
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Load more posts
  const loadMore = async () => {
    if (loadingMore || !hasMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const data = await postService.getFeed({ limit: 10, cursor: nextCursor });
      setPosts((prev) => [...prev, ...data.posts]);
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load more posts');
    } finally {
      setLoadingMore(false);
    }
  };

  // Delete post handler
  const handleDelete = async (postId) => {
    await postService.deletePost(postId);
    setNotice('Post deleted.');
    setPosts((prev) => prev.filter((p) => p._id !== postId));
  };

  return (
    <div className="profile-page-wrapper">
      <Navbar />

      <main id="main-content" className="feed-main-container feed-edition">
        <header className="edition-masthead">
          <p className="edition-date">
            {new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(new Date())}
          </p>
          <h1>Campus <span>feed</span></h1>
          <Link to="/explore" className="edition-explore">
            Explore campus <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </header>
        <p className="edition-notice" role="status">{notice}</p>
        <Announcements />
        <div className="feed-create-cta">
          <div className="feed-cta-left">
            {user?.profile?.avatar ? (
              <img src={user.profile.avatar} alt="" className="post-avatar-img" />
            ) : (
              <div className="post-avatar-fallback">{userInitial}</div>
            )}
            <span className="feed-cta-text">Share a photo from campus</span>
          </div>
          <Link
            to="/create"
            className="btn-primary edition-create"
          >
            <Camera size={18} aria-hidden="true" /> New post
          </Link>
        </div>

        {/* ── Feed Content ─────────────────────── */}
        {loading ? (
          <div className="feed-loading" role="status" aria-label="Loading feed">
            <svg
              className="spinner"
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--green)"
              strokeWidth="2.5"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" strokeDasharray="31.4 31.4" strokeLinecap="round" />
            </svg>
            <p>Loading feed…</p>
          </div>
        ) : error ? (
          <div className="feed-error" role="alert">
            <p>⚠️ {error}</p>
            <button onClick={loadFeed} className="btn-outline" style={{ marginTop: '0.75rem' }}>
              Try Again
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div className="feed-empty">
            <div className="feed-empty-icon">📸</div>
            <h3>No posts yet</h3>
            <p>Be the first to share a moment with your campus community!</p>
            <Link
              to="/create"
              className="btn-primary"
              style={{
                textDecoration: 'none',
                marginTop: '1rem',
                display: 'inline-flex',
                padding: '0.65rem 1.5rem',
              }}
            >
              Create Your First Post
            </Link>
          </div>
        ) : (
          <>
            <div className="feed-posts-list">
              {posts.map((post) => (
                <PostCard key={post._id} post={post} onDelete={handleDelete} />
              ))}
            </div>

            {/* Load More */}
            {hasMore && (
              <div className="feed-load-more">
                <button
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="btn-outline"
                  style={{ padding: '0.65rem 2rem' }}
                >
                  {loadingMore ? 'Loading…' : 'Load More'}
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default Feed;
