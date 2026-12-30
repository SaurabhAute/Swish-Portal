import Skeleton from '../components/Skeleton';
import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useNavigate, Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import {
  userService,
  postService,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
} from '../services/api';
import { Saved } from './Discovery';
import PostCard from '../components/PostCard';
import { Preferences } from '../components/MemberSafety';
import Navbar from '../components/Navbar';

function Modal({ title, onDismiss, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}

export default function Profile() {
  const { id } = useParams();
  return <ProfilePage key={id || 'self'} />;
}
const ProfilePage = () => {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const fileInputRef = useRef(null);

  // Determine if viewing another user's profile
  const currentUserId = user?._id || user?.id;
  const isOtherUser = Boolean(id && currentUserId && String(id) !== String(currentUserId));

  // State for viewing another user
  const [otherUser, setOtherUser] = useState(null);
  const [mineCursor, setMineCursor] = useState(null);
  const [otherCursor, setOtherCursor] = useState(null);
  const [paging, setPaging] = useState(false);
  const [pageError, setPageError] = useState('');
  async function morePosts(other) {
    setPaging(true);
    setPageError('');
    try {
      const data = await postService.getUserPosts(other ? id : currentUserId,
        { cursor: other ? otherCursor : mineCursor });
      const append = other ? setOtherUserPosts : setMyPosts;
      append(rows => [...rows, ...data.posts]);
      if (other) setOtherCursor(data.nextCursor);
      else setMineCursor(data.nextCursor);
    } catch { setPageError('Could not load more posts. Try again.'); }
    finally { setPaging(false); }
  }
  const [otherUserPosts, setOtherUserPosts] = useState([]);
  const [loadingOther, setLoadingOther] = useState(true);
  const [otherError, setOtherError] = useState('');

  // State for own posts
  const [myPosts, setMyPosts] = useState([]);
  const [loadingMyPosts, setLoadingMyPosts] = useState(true);
  const [postError, setPostError] = useState('');
  const [accountError, setAccountError] = useState('');
  const [notice, setNotice] = useState('');

  // Tab state for own profile
  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'posts' | 'security' | 'danger'

  // Profile form state
  const [formData, setFormData] = useState({
    firstName: user?.profile?.firstName || '',
    lastName: user?.profile?.lastName || '',
    bio: user?.profile?.bio || '',
    phone: user?.profile?.phone || '',
    avatar: user?.profile?.avatar || '',
  });

  // Password change form state
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // Password visibility toggles
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Status & loading states
  const [profileLoading, setProfileLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [profileMsg, setProfileMsg] = useState({ type: '', text: '' });
  const [passwordMsg, setPasswordMsg] = useState({ type: '', text: '' });
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  // Follow state for other user (Person 3 - FR-07, AC-05)
  const [otherIsFollowing, setOtherIsFollowing] = useState(false);
  const [otherFollowersCount, setOtherFollowersCount] = useState(0);
  const [otherFollowingCount, setOtherFollowingCount] = useState(0);
  const [followLoading, setFollowLoading] = useState(false);
  const [followError, setFollowError] = useState('');

  // Follow counts for own profile
  const [ownFollowersCount, setOwnFollowersCount] = useState(user?.followersCount || 0);
  const [ownFollowingCount, setOwnFollowingCount] = useState(user?.followingCount || 0);

  // Follow list modal state
  const [followModal, setFollowModal] = useState({
    isOpen: false,
    type: 'followers',
    title: '',
    users: [],
    loading: false,
    error: '',
  });

  // Load other user's profile and posts if viewing someone else
  useEffect(() => {
    if (!isOtherUser || !id) return;

    let isMounted = true;
    const fetchOtherProfile = async () => {
      try {
        const [userData, postsData] = await Promise.all([
          userService.getUserById(id),
          postService.getUserPosts(id),
        ]);
        if (isMounted) {
          setOtherUser(userData.user);
          setOtherUserPosts(postsData.posts || []);
          setOtherCursor(postsData.nextCursor);
          setOtherIsFollowing(Boolean(userData.user?.isFollowing));
          setOtherFollowersCount(userData.user?.followersCount || 0);
          setOtherFollowingCount(userData.user?.followingCount || 0);
        }
      } catch (err) {
        if (isMounted) {
          setOtherError(err.response?.data?.message || 'Failed to load profile');
        }
      } finally {
        if (isMounted) {
          setLoadingOther(false);
        }
      }
    };

    fetchOtherProfile();
    return () => {
      isMounted = false;
    };
  }, [id, isOtherUser]);

  // Refresh own profile counts on mount
  useEffect(() => {
    if (isOtherUser) return;
    let isMounted = true;
    userService
      .getProfile()
      .then((data) => {
        if (isMounted && data.user) {
          setOwnFollowersCount(data.user.followersCount || 0);
          setOwnFollowingCount(data.user.followingCount || 0);
          updateUser(data.user);
        }
      })
      .catch((err) => {
        if (isMounted)
          setAccountError(err.response?.data?.message || 'Could not refresh your profile.');
      });
    return () => {
      isMounted = false;
    };
  }, [isOtherUser, updateUser]);

  const handleToggleFollow = async () => {
    if (followLoading || !id) return;
    setFollowLoading(true);
    setFollowError('');

    const prevFollowing = otherIsFollowing;
    const prevCount = otherFollowersCount;

    const nextFollowing = !otherIsFollowing;
    const nextCount = nextFollowing
      ? otherFollowersCount + 1
      : Math.max(0, otherFollowersCount - 1);

    setOtherIsFollowing(nextFollowing);
    setOtherFollowersCount(nextCount);

    try {
      if (nextFollowing) {
        const res = await followUser(id);
        if (res && typeof res.followersCount === 'number') {
          setOtherFollowersCount(res.followersCount);
        }
      } else {
        const res = await unfollowUser(id);
        if (res && typeof res.followersCount === 'number') {
          setOtherFollowersCount(res.followersCount);
        }
      }
    } catch (err) {
      setOtherIsFollowing(prevFollowing);
      setOtherFollowersCount(prevCount);
      setFollowError(err.response?.data?.message || 'Failed to update follow');
    } finally {
      setFollowLoading(false);
    }
  };

  async function moreFollows() {
    const { type, targetUserId, page } = followModal;
    setFollowModal(prev => ({ ...prev, pending: true }));
    try {
      const method = type === 'followers' ? getFollowers : getFollowing;
      const result = await method(targetUserId, { page: page + 1 });
      setFollowModal(prev => prev.targetUserId !== targetUserId || prev.type !== type ? prev : ({
        ...prev, users: [...prev.users, ...result.users], page: result.page,
        pending: false, hasMore: result.hasMore, moreError: '',
      }));
    } catch {
      setFollowModal(prev => ({ ...prev, pending: false, moreError: 'Loading failed. Try again.' }));
    }
  }

  const openFollowModal = async (type, targetUserId, displayName) => {
    const title =
      type === 'followers'
        ? `${displayName === 'My' ? 'My' : displayName ? displayName + '’s' : ''} Followers`
        : `${displayName === 'My' ? 'My' : displayName ? displayName + '’s' : ''} Following`;

    setFollowModal({
      isOpen: true,
      type,
      title,
      users: [],
      loading: true,
      error: '',
    });

    try {
      const res =
        type === 'followers' ? await getFollowers(targetUserId) : await getFollowing(targetUserId);

      setFollowModal((prev) => ({
        ...prev,
        users: res.users || [], targetUserId, page: res.page, hasMore: res.hasMore,
        loading: false,
      }));
    } catch (err) {
      setFollowModal((prev) => ({
        ...prev,
        loading: false,
        error: err.response?.data?.message || `Failed to load ${type}`,
      }));
    }
  };

  const closeFollowModal = () => {
    setFollowModal({
      isOpen: false,
      type: 'followers',
      title: '',
      users: [],
      loading: false,
      error: '',
    });
  };

  // Load own posts when 'posts' tab is selected
  useEffect(() => {
    if (isOtherUser || activeTab !== 'posts' || !currentUserId) return;

    let isMounted = true;
    postService
      .getUserPosts(currentUserId)
      .then((data) => {
        if (isMounted) {
          setMyPosts(data.posts || []);
          setMineCursor(data.nextCursor);
        }
      })
      .catch((err) => {
        if (isMounted) setPostError(err.response?.data?.message || 'Could not load posts.');
      })
      .finally(() => {
        if (isMounted) {
          setLoadingMyPosts(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [activeTab, isOtherUser, currentUserId]);

  // Handle post deletion
  const handleDeletePost = async (postId) => {
    await postService.deletePost(postId);
    setNotice('Post deleted.');
    setMyPosts((prev) => prev.filter((p) => p._id !== postId));
  };

  // Handle text inputs
  const handleProfileChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (profileMsg.text) setProfileMsg({ type: '', text: '' });
  };

  // Handle avatar upload via file reader
  const handleAvatarFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setProfileMsg({ type: 'error', text: 'Image size should be under 2MB' });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData((prev) => ({ ...prev, avatar: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFormData((prev) => ({ ...prev, avatar: '' }));
  };

  // Submit profile updates (FR-02)
  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileLoading(true);
    setProfileMsg({ type: '', text: '' });

    try {
      const response = await userService.updateProfile(formData);
      updateUser(response.user);
      setProfileMsg({ type: 'success', text: 'Profile updated successfully!' });
    } catch (err) {
      setProfileMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to update profile',
      });
    } finally {
      setProfileLoading(false);
    }
  };

  // Submit password change
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (!passwordData.currentPassword || !passwordData.newPassword) {
      setPasswordMsg({ type: 'error', text: 'Please fill in both current and new passwords' });
      return;
    }
    if (passwordData.newPassword.length < 6) {
      setPasswordMsg({ type: 'error', text: 'New password must be at least 6 characters' });
      return;
    }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'New passwords do not match' });
      return;
    }

    setPasswordLoading(true);
    setPasswordMsg({ type: '', text: '' });

    try {
      await userService.changePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      setPasswordMsg({ type: 'success', text: 'Password changed successfully!' });
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPasswordMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to change password',
      });
    } finally {
      setPasswordLoading(false);
    }
  };

  // Handle account deletion
  const handleDeleteAccount = async () => {
    setDeleteLoading(true);
    try {
      await userService.deleteAccount();
      logout();
      navigate('/login');
    } catch (err) {
      setAccountError(err.response?.data?.message || 'Failed to delete account');
      setDeleteLoading(false);
      setShowDeleteModal(false);
    }
  };

  // Calculate password strength
  const getPasswordStrength = (pwd) => {
    if (!pwd) return { score: 0, text: '', color: '' };
    let score = 0;
    if (pwd.length >= 6) score += 1;
    if (pwd.length >= 10) score += 1;
    if (/[A-Z]/.test(pwd)) score += 1;
    if (/[0-9]/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

    if (score <= 2) return { score: 1, text: 'Weak', color: 'var(--accent)' };
    if (score <= 4) return { score: 2, text: 'Medium', color: 'var(--ink)' };
    return { score: 3, text: 'Strong', color: 'var(--green)' };
  };

  const strength = getPasswordStrength(passwordData.newPassword);
  const userInitial =
    user?.profile?.firstName?.charAt(0) || user?.email?.charAt(0)?.toUpperCase() || '?';

  // Format joined date helper
  const formatJoined = (dateStr) => {
    if (!dateStr) return 'Recently';
    return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  };

  return (
    <div className="profile-page-wrapper">
      <Navbar isOtherProfile={isOtherUser} />

      {/* ── Read-only Public Profile View (for another user) ── */}
      {isOtherUser ? (
        <main id="main-content" className="profile-main-container">
          {loadingOther ? (
            <Skeleton />
          ) : otherError ? (
            <div className="feed-error" role="alert">
              <p>{otherError}</p>
              <button onClick={() => window.location.reload()}>Retry</button>
              <Link
                to="/dashboard"
                className="btn-outline"
                style={{ marginTop: '0.75rem', display: 'inline-block' }}
              >
                Back to Feed
              </Link>
            </div>
          ) : (
            <>
              {/* Public Hero Profile Banner */}
              <div className="profile-hero-card">
                <div className="hero-cover-bg"></div>
                <div className="hero-content">
                  <div className="hero-avatar-container">
                    {otherUser?.avatar ? (
                      <img src={otherUser.avatar} alt="Profile" className="hero-avatar-img" />
                    ) : (
                      <div className="hero-avatar-placeholder">
                        {otherUser?.name?.charAt(0) || '?'}
                      </div>
                    )}
                  </div>

                  <div className="hero-user-details">
                    <div className="hero-name-row">
                      <h1>{otherUser?.name || 'User'}</h1>

                      <button
                        type="button"
                        onClick={handleToggleFollow}
                        aria-pressed={otherIsFollowing}
                        disabled={followLoading}
                        className={`btn-follow ${otherIsFollowing ? 'btn-following' : 'btn-follow-cta'}`}
                        aria-label={
                          otherIsFollowing ? 'Following · Unfollow this user' : 'Follow this user'
                        }
                      >
                        {followLoading ? '…' : otherIsFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                    {followError && (
                      <div className="follow-error-banner" role="alert">
                        <span>{followError}</span>
                      </div>
                    )}
                    <Preferences target={id} />
                    {otherUser?.bio && <p className="hero-bio">“{otherUser.bio}”</p>}

                    <div className="hero-meta-row">
                      <button
                        type="button"
                        className="meta-tag meta-tag-clickable"
                        onClick={() => openFollowModal('followers', id, otherUser?.name || 'User')}
                      >
                        {otherFollowersCount} {otherFollowersCount === 1 ? 'Follower' : 'Followers'}
                      </button>
                      <button
                        type="button"
                        className="meta-tag meta-tag-clickable"
                        onClick={() => openFollowModal('following', id, otherUser?.name || 'User')}
                      >
                        {otherFollowingCount} Following
                      </button>
                      <span className="meta-tag">
                        {otherUserPosts.length}{otherCursor ? '+' : ''} {otherUserPosts.length === 1 ? 'post' : 'posts'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Other User's Posts Section */}
              <section aria-label="User posts" style={{ marginTop: '1.5rem' }}>
                <h2
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 700,
                    marginBottom: '1rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  Posts by {otherUser?.name || 'this user'}
                </h2>

                {otherUserPosts.length === 0 ? (
                  <div className="feed-empty">
                    <div className="feed-empty-icon">📷</div>
                    <h2>No posts yet</h2>
                    <p>This user hasn't shared any posts yet.</p>
                  </div>
                ) : (
                  <div className="feed-posts-list">
                    {otherUserPosts.map((post) => (
                      <PostCard key={post._id} post={post} onDelete={handleDeletePost} />
                    ))}
                    {pageError && <p role="alert">{pageError}</p>}
                    {otherCursor && <button className="btn-outline" disabled={paging}
                      onClick={() => morePosts(true)}>Load more posts</button>}
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      ) : (
        /* ── Logged-in User's Own Profile (Editable) ── */
        <main id="main-content" className="profile-main-container">
          {/* Hero Profile Banner */}
          <div className="profile-hero-card">
            <div className="hero-cover-bg"></div>
            <div className="hero-content">
              <div className="hero-avatar-container">
                {formData.avatar ? (
                  <img src={formData.avatar} alt="Profile" className="hero-avatar-img" />
                ) : (
                  <div className="hero-avatar-placeholder">{userInitial}</div>
                )}
              </div>

              <div className="hero-user-details">
                <div className="hero-name-row">
                  <h1>
                    {formData.firstName || formData.lastName
                      ? `${formData.firstName} ${formData.lastName}`
                      : user?.email?.split('@')[0]}
                  </h1>

                </div>
                <p className="hero-email">{user?.email}</p>
                {formData.bio && <p className="hero-bio">“{formData.bio}”</p>}

                <div className="hero-meta-row">
                  <button
                    type="button"
                    className="meta-tag meta-tag-clickable"
                    onClick={() => openFollowModal('followers', currentUserId, 'My')}
                  >
                    {ownFollowersCount} {ownFollowersCount === 1 ? 'Follower' : 'Followers'}
                  </button>
                  <button
                    type="button"
                    className="meta-tag meta-tag-clickable"
                    onClick={() => openFollowModal('following', currentUserId, 'My')}
                  >
                    {ownFollowingCount} Following
                  </button>
                  {formData.phone && <span className="meta-tag">{formData.phone}</span>}
                  <span className="meta-tag">Joined {formatJoined(user?.createdAt)}</span>
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <p role="status">{notice}</p>
            {accountError && (
              <div role="alert">
                {accountError} <button onClick={() => window.location.reload()}>Retry</button>
              </div>
            )}
            <div className="profile-tabs">
              <button
                className={`tab-btn ${activeTab === 'profile' ? 'tab-btn-active' : ''}`}
                aria-pressed={activeTab === 'profile'}
                onClick={() => setActiveTab('profile')}
              >
                Edit Profile
              </button>
              <button
                className={`tab-btn ${activeTab === 'posts' ? 'tab-btn-active' : ''}`}
                aria-pressed={activeTab === 'posts'}
                onClick={() => setActiveTab('posts')}
              >
                My Posts
              </button>

              <button
                className={`tab-btn ${activeTab === 'security' ? 'tab-btn-active' : ''}`}
                aria-pressed={activeTab === 'security'}
                onClick={() => setActiveTab('security')}
              >
                Security & Password
              </button>
              <button
                className={`tab-btn ${activeTab === 'danger' ? 'tab-btn-active' : ''}`}
                aria-pressed={activeTab === 'danger'}
                onClick={() => setActiveTab('danger')}
              >
                Account Settings
              </button>
              <button className={'tab-btn ' + (activeTab === 'saved' ? 'tab-btn-active' : '')}
                aria-pressed={activeTab === 'saved'} onClick={() => setActiveTab('saved')}>Saved</button>
            </div>
          </div>

          {/* Tab 1: Edit Profile (FR-02) */}
          {activeTab === 'profile' && (
            <div className="tab-pane-card">
              <div className="pane-header">
                <h2>Edit Personal Information</h2>
                <p>Update your photo, bio, and personal details</p>
              </div>

              {profileMsg.text && (
                <div
                  role="status"
                  className={`notification-banner ${profileMsg.type === 'success' ? 'notif-success' : 'notif-error'}`}
                >
                  {profileMsg.type === 'success' ? '✓ ' : ''}
                  {profileMsg.text}
                </div>
              )}

              <form onSubmit={handleProfileSubmit}>
                {/* Photo Upload Section */}
                <div className="avatar-edit-section">
                  <label htmlFor="profile-0" className="section-label">
                    Profile Photo
                  </label>
                  <div className="avatar-uploader-row">
                    <div className="avatar-preview-box">
                      {formData.avatar ? (
                        <img src={formData.avatar} alt="Preview" className="avatar-preview-img" />
                      ) : (
                        <div className="avatar-preview-fallback">{userInitial}</div>
                      )}
                    </div>

                    <div className="avatar-actions">
                      <input
                        id="profile-0"
                        type="file"
                        ref={fileInputRef}
                        onChange={handleAvatarFile}
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: 'none' }}
                      />
                      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="btn-outline"
                        >
                          📷 Upload Photo
                        </button>
                        {formData.avatar && (
                          <button
                            type="button"
                            onClick={handleRemoveAvatar}
                            className="btn-outline btn-remove-photo"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <span className="field-hint">Still PNG, JPG, WebP or GIF up to 2 MB</span>
                    </div>
                  </div>

                </div>

                {/* Basic Info Fields */}
                <div className="form-grid-2">
                  <div className="input-field-group">
                    <label htmlFor="profile-2">First Name</label>
                    <input
                      id="profile-2"
                      type="text"
                      name="firstName"
                      placeholder="e.g. John"
                      value={formData.firstName}
                      onChange={handleProfileChange}
                      className="styled-text-input"
                    />
                  </div>
                  <div className="input-field-group">
                    <label htmlFor="profile-3">Last Name</label>
                    <input
                      id="profile-3"
                      type="text"
                      name="lastName"
                      placeholder="e.g. Doe"
                      value={formData.lastName}
                      onChange={handleProfileChange}
                      className="styled-text-input"
                    />
                  </div>
                </div>

                <div className="input-field-group">
                  <label htmlFor="profile-4">Phone Number</label>
                  <input
                    id="profile-4"
                    type="tel"
                    name="phone"
                    placeholder="+1 (555) 000-0000"
                    value={formData.phone}
                    onChange={handleProfileChange}
                    className="styled-text-input"
                  />
                </div>

                {/* Bio Field */}
                <div className="input-field-group">
                  <div className="field-label-row">
                    <label htmlFor="profile-5">Bio</label>
                    <span className="char-count">{formData.bio.length}/500</span>
                  </div>
                  <textarea
                    id="profile-5"
                    name="bio"
                    rows="4"
                    maxLength="500"
                    placeholder="Tell the world about yourself..."
                    value={formData.bio}
                    onChange={handleProfileChange}
                    className="styled-textarea"
                  />
                </div>

                <div className="form-submit-row">
                  <button
                    type="submit"
                    disabled={profileLoading}
                    className="btn-primary"
                    style={{ minWidth: '150px' }}
                  >
                    {profileLoading ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'saved' && <Saved />}
          {activeTab === 'posts' && (
            <div className="tab-pane-card">
              <div className="pane-header">
                <h2>My Posts</h2>
                <p>Manage the posts you've shared with the community</p>
              </div>

              {postError ? (
                <div role="alert">
                  {postError} <button onClick={() => window.location.reload()}>Retry</button>
                </div>
              ) : loadingMyPosts ? (
                <Skeleton />
              ) : myPosts.length === 0 ? (
                <div className="feed-empty">
                  <div className="feed-empty-icon">📷</div>
                  <h2>No posts shared yet</h2>
                  <p>Create your first post to share with the campus community!</p>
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
                    Create Post
                  </Link>
                </div>
              ) : (
                <div className="feed-posts-list">
                  {myPosts.map((post) => (
                    <PostCard key={post._id} post={post} onDelete={handleDeletePost} />
                  ))}
                    {pageError && <p role="alert">{pageError}</p>}
                    {mineCursor && <button className="btn-outline" disabled={paging}
                      onClick={() => morePosts(false)}>Load more posts</button>}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Security & Password */}
          {activeTab === 'security' && (
            <div className="tab-pane-card">
              <div className="pane-header">
                <Preferences />
                <h2>Change Password</h2>
                <p>Ensure your account is using a secure password</p>
              </div>

              {passwordMsg.text && (
                <div
                  role={passwordMsg.type === 'error' ? 'alert' : 'status'}
                  id="password-message"
                  className={`notification-banner ${passwordMsg.type === 'success' ? 'notif-success' : 'notif-error'}`}
                >
                  {passwordMsg.type === 'success' ? '✓ ' : ''}
                  {passwordMsg.text}
                </div>
              )}

              <form onSubmit={handlePasswordSubmit}>
                <div className="input-field-group">
                  <label htmlFor="profile-6">Current Password</label>
                  <div className="password-input-box">
                    <input
                      id="profile-6"
                      required
                      autoComplete="current-password"
                      aria-describedby={passwordMsg.text ? 'password-message' : undefined}
                      type={showCurrentPassword ? 'text' : 'password'}
                      placeholder="Enter current password"
                      value={passwordData.currentPassword}
                      onChange={(e) =>
                        setPasswordData({ ...passwordData, currentPassword: e.target.value })
                      }
                      className="styled-text-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="btn-eye"
                      aria-label={
                        showCurrentPassword ? 'Hide current password' : 'Show current password'
                      }
                    >
                      {showCurrentPassword ? '👁️' : '👁️‍🗨️'}
                    </button>
                  </div>
                </div>

                <div className="input-field-group">
                  <label htmlFor="profile-7">New Password</label>
                  <div className="password-input-box">
                    <input
                      id="profile-7"
                      required
                      autoComplete="new-password"
                      aria-describedby={passwordMsg.text ? 'password-message' : undefined}
                      type={showNewPassword ? 'text' : 'password'}
                      placeholder="Minimum 6 characters"
                      value={passwordData.newPassword}
                      onChange={(e) =>
                        setPasswordData({ ...passwordData, newPassword: e.target.value })
                      }
                      className="styled-text-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="btn-eye"
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPassword ? '👁️' : '👁️‍🗨️'}
                    </button>
                  </div>

                  {passwordData.newPassword && (
                    <div className="password-strength-box">
                      <div className="strength-bar-bg">
                        <div
                          className="strength-bar-fill"
                          style={{
                            width: `${(strength.score / 3) * 100}%`,
                            backgroundColor: strength.color,
                          }}
                        ></div>
                      </div>
                      <span style={{ color: strength.color, fontSize: '0.8rem', fontWeight: 500 }}>
                        Strength: {strength.text}
                      </span>
                    </div>
                  )}
                </div>

                <div className="input-field-group">
                  <label htmlFor="profile-8">Confirm New Password</label>
                  <div className="password-input-box">
                    <input
                      id="profile-8"
                      required
                      autoComplete="new-password"
                      aria-describedby={passwordMsg.text ? 'password-message' : undefined}
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter new password"
                      value={passwordData.confirmPassword}
                      onChange={(e) =>
                        setPasswordData({ ...passwordData, confirmPassword: e.target.value })
                      }
                      className="styled-text-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="btn-eye"
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                    >
                      {showConfirmPassword ? '👁️' : '👁️‍🗨️'}
                    </button>
                  </div>
                </div>

                <div className="form-submit-row">
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="btn-primary"
                    style={{ minWidth: '160px' }}
                  >
                    {passwordLoading ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tab 4: Account Settings & Danger Zone */}
          {activeTab === 'danger' && (
            <div className="tab-pane-card">
              <div className="pane-header">
                <h2>Account Management</h2>
                <p>Account identity and critical actions</p>
              </div>

              <div className="account-details-grid">
                <div className="account-detail-item">
                  <span className="detail-label">Account ID</span>
                  <span className="detail-value mono-text">{user?._id || user?.id}</span>
                </div>
                <div className="account-detail-item">
                  <span className="detail-label">Email</span>
                  <span className="detail-value">{user?.email}</span>
                </div>

              </div>

              {/* Danger Zone */}
              <div className="danger-zone-card">
                <div className="danger-zone-info">
                  <h3>Delete Account</h3>
                  <p>
                    Permanently delete your profile and all associated data. This action cannot be
                    reversed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="btn-danger"
                >
                  Delete Account
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <Modal title="Delete account" onDismiss={() => !deleteLoading && setShowDeleteModal(false)}>
          <div className="modal-dialog">
            <h2>Are you absolutely sure?</h2>
            <p>
              This will permanently delete the account <strong>{user?.email}</strong> and all
              profile data. You will not be able to recover this account.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="btn-outline"
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="btn-danger"
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Deleting...' : 'Yes, Delete My Account'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Follow List Modal (Person 3 - FR-07) ── */}
      {followModal.isOpen && (
        <Modal title={followModal.title} onDismiss={closeFollowModal}>
          <div className="modal-dialog follow-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="follow-modal-header">
              <h2 id="follow-modal-title">{followModal.title}</h2>
              <button
                type="button"
                onClick={closeFollowModal}
                className="btn-modal-close"
                aria-label="Close dialog"
              >
                ✕
              </button>
            </div>

            <div className="follow-modal-body">
              {followModal.loading ? (
                <div className="follow-modal-loading" role="status">
                  <svg
                    className="spinner"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--green)"
                    strokeWidth="2.5"
                    aria-hidden="true"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="10"
                      strokeDasharray="31.4 31.4"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Loading…</span>
                </div>
              ) : followModal.error ? (
                <div className="follow-modal-error" role="alert">
                  <p>{followModal.error}</p>
                </div>
              ) : followModal.users.length === 0 ? (
                <div className="follow-modal-empty">
                  <p>No users to display yet.</p>
                </div>
              ) : (
                <div className="follow-users-list">
                  {followModal.users.map((item) => {
                    const initials =
                      item.name
                        .split(' ')
                        .map((w) => w.charAt(0))
                        .join('')
                        .toUpperCase()
                        .slice(0, 2) || '?';

                    return (
                      <Link
                        key={item.id}
                        to={`/profile/${item.id}`}
                        onClick={closeFollowModal}
                        className="follow-user-item"
                      >
                        {item.avatar || item.profilePhotoUrl ? (
                          <img
                            src={item.avatar || item.profilePhotoUrl}
                            alt=""
                            className="follow-avatar-img"
                          />
                        ) : (
                          <div className="follow-avatar-fallback">{initials}</div>
                        )}
                        <div className="follow-user-meta">
                          <span className="follow-user-name">{item.name}</span>

                        </div>
                      </Link>
                    );
                  })}
                  {followModal.moreError && <p role="alert">{followModal.moreError}</p>}
                  {followModal.hasMore && <button disabled={followModal.pending} className="btn-outline"
                    onClick={moreFollows}>Load more members</button>}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
