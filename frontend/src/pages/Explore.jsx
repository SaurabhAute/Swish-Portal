
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  exploreService,
  postService,
  followUser,
  unfollowUser,
} from '../services/api';
import PostCard from '../components/PostCard';

const Explore = () => {
  const { user, logout } = useAuth();

  const [posts, setPosts] = useState([]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');

  const [postsLoading, setPostsLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(true);

  const [postsError, setPostsError] = useState('');
  const [usersError, setUsersError] = useState('');

  const [followingId, setFollowingId] = useState(null);

  const userInitial =
    user?.profile?.firstName?.charAt(0)?.toUpperCase() ||
    user?.email?.charAt(0)?.toUpperCase() ||
    '?';

  // Load trending posts
  const loadTrendingPosts = async () => {
    setPostsLoading(true);
    setPostsError('');

    try {
      const data = await exploreService.getTrendingPosts({ limit: 20 });
      setPosts(data.posts || []);
    } catch (error) {
      setPostsError(
        error.response?.data?.message || 'Failed to load trending posts'
      );
    } finally {
      setPostsLoading(false);
    }
  };

  // Load suggested users
  const loadSuggestedUsers = async (searchText = '') => {
    setUsersLoading(true);
    setUsersError('');

    try {
      const data = await exploreService.getSuggestedUsers({
        limit: 20,
        search: searchText,
      });

      setUsers(data.users || []);
    } catch (error) {
      setUsersError(
        error.response?.data?.message || 'Failed to load suggested users'
      );
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    loadTrendingPosts();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadSuggestedUsers(search);
    }, 350);

    return () => clearTimeout(timer);
  }, [search]);

  // Follow / Unfollow user
  const handleFollowToggle = async (targetUser) => {
    if (followingId) return;

    setFollowingId(targetUser.id);

    try {
      if (targetUser.isFollowing) {
        await unfollowUser(targetUser.id);
      } else {
        await followUser(targetUser.id);
      }

      setUsers((previousUsers) =>
        previousUsers.map((item) =>
          item.id === targetUser.id
            ? {
                ...item,
                isFollowing: !item.isFollowing,
                followersCount: Math.max(
                  0,
                  item.followersCount + (item.isFollowing ? -1 : 1)
                ),
              }
            : item
        )
      );
    } catch (error) {
      setUsersError(
        error.response?.data?.message || 'Unable to update follow status'
      );
    } finally {
      setFollowingId(null);
    }
  };

  // Delete own post
  const handleDelete = async (postId) => {
    await postService.deletePost(postId);

    setPosts((previousPosts) =>
      previousPosts.filter((post) => post._id !== postId)
    );
  };

  return (
    <div className="profile-page-wrapper">
      {/* Navigation */}
      <header className="profile-nav-header">
        <div className="nav-brand">
          <Link to="/dashboard" className="brand-logo-text">
            SWISH
          </Link>
          <span className="nav-badge">v1.0</span>
        </div>

        <nav className="nav-links">
          <Link to="/dashboard" className="nav-item">
            Feed
          </Link>

          <Link to="/explore" className="nav-item nav-item-active">
            Explore
          </Link>

          <Link to="/create" className="nav-item">
            Create
          </Link>

          <Link to="/profile" className="nav-item">
            Profile
          </Link>
        </nav>

        <div className="nav-user-actions">
          <Link
            to="/profile"
            className="nav-user-info"
            style={{ textDecoration: 'none' }}
          >
            {user?.profile?.avatar ? (
              <img
                src={user.profile.avatar}
                alt="Avatar"
                className="nav-avatar-img"
              />
            ) : (
              <div className="nav-avatar-fallback">{userInitial}</div>
            )}

            <span className="nav-username">
              {user?.profile?.firstName
                ? `${user.profile.firstName} ${user.profile.lastName || ''}`
                : user?.email}
            </span>
          </Link>

          <button onClick={logout} className="btn-outline btn-logout">
            Logout
          </button>
        </div>
      </header>

      <main className="explore-main-container">
        {/* Page Heading */}
        <section className="explore-heading">
          <div>
            <h1>Explore</h1>
            <p>Discover what's happening around your campus.</p>
          </div>
        </section>

        {/* Suggested Users */}
        <section className="explore-users-section">
          <div className="explore-section-heading">
            <div>
              <h2>People you may know</h2>
              <p>Discover and connect with your campus community.</p>
            </div>
          </div>

          <div className="explore-search-wrapper">
            <span className="explore-search-icon" aria-hidden="true">
              &#128269;
            </span>

            <input
              type="search"
              className="explore-search-input"
              placeholder="Search people by first or last name..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search users"
            />
          </div>

          {usersLoading ? (
            <div className="feed-loading">
              <p>Finding people...</p>
            </div>
          ) : usersError ? (
            <div className="feed-error" role="alert">
              <p>{usersError}</p>
              <button
                onClick={() => loadSuggestedUsers(search)}
                className="btn-outline"
              >
                Try Again
              </button>
            </div>
          ) : users.length === 0 ? (
            <div className="feed-empty explore-empty">
              <div className="feed-empty-icon">&#128101;</div>
              <h3>No users found</h3>
              <p>
                {search
                  ? 'Try searching with another name.'
                  : 'There are no suggested users available yet.'}
              </p>
            </div>
          ) : (
            <div className="explore-users-grid">
              {users.map((suggestedUser) => {
                const initials = suggestedUser.name
                  .split(' ')
                  .map((word) => word.charAt(0))
                  .join('')
                  .toUpperCase()
                  .slice(0, 2);

                return (
                  <article
                    className="explore-user-card"
                    key={suggestedUser.id}
                  >
                    <Link
                      to={`/profile/${suggestedUser.id}`}
                      className="explore-user-profile"
                    >
                      {suggestedUser.avatar ? (
                        <img
                          src={suggestedUser.avatar}
                          alt={suggestedUser.name}
                          className="explore-user-avatar"
                        />
                      ) : (
                        <div className="explore-user-avatar-fallback">
                          {initials || '?'}
                        </div>
                      )}

                      <h3>{suggestedUser.name}</h3>
                    </Link>

                    <p className="explore-user-followers">
                      {suggestedUser.followersCount}{' '}
                      {suggestedUser.followersCount === 1
                        ? 'follower'
                        : 'followers'}
                    </p>

                    {suggestedUser.bio && (
                      <p className="explore-user-bio">
                        {suggestedUser.bio}
                      </p>
                    )}

                    <button
                      type="button"
                      className={
                        suggestedUser.isFollowing
                          ? 'btn-outline explore-follow-btn'
                          : 'btn-primary explore-follow-btn'
                      }
                      disabled={followingId === suggestedUser.id}
                      onClick={() => handleFollowToggle(suggestedUser)}
                    >
                      {followingId === suggestedUser.id
                        ? 'Please wait...'
                        : suggestedUser.isFollowing
                          ? 'Following'
                          : 'Follow'}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Trending Posts */}
        <section className="explore-trending-section">
          <div className="explore-section-heading">
            <div>
              <h2>Trending on Swish</h2>
              <p>Check out the latest popular posts from your campus.</p>
            </div>
          </div>

          {postsLoading ? (
            <div className="feed-loading">
              <p>Loading trending posts...</p>
            </div>
          ) : postsError ? (
            <div className="feed-error" role="alert">
              <p>{postsError}</p>
              <button onClick={loadTrendingPosts} className="btn-outline">
                Try Again
              </button>
            </div>
          ) : posts.length === 0 ? (
            <div className="feed-empty">
              <div className="feed-empty-icon">&#128248;</div>
              <h3>No trending posts yet</h3>
              <p>Be the first to share something with your campus!</p>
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
                Create a Post
              </Link>
            </div>
          ) : (
            <div className="feed-posts-list">
              {posts.map((post) => (
                <PostCard
                  key={post._id}
                  post={post}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default Explore;
