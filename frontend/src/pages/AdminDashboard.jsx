import PostImage from '../components/PostImage';
import React, { useCallback, useEffect, useState } from 'react';
import { adminService } from '../services/api';
import '../styles/moderation.css';
import { ManageMember } from '../components/MemberSafety';
import Announcements from '../components/Announcements';
import CampusManagement from '../components/CampusManagement';
import Navbar from '../components/Navbar';

const AdminDashboard = () => {
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalPosts: 0,
    removedPosts: 0,
    pendingReports: 0,
    totalReports: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const [removedTab, setRemovedTab] = useState(false);
  const [removed, setRemoved] = useState({ posts: [], page: 1 });
  const [busy, setBusy] = useState(false);

  const showRemoved = async (page = 1) => {
    setBusy(true);
    setError('');
    try {
      const data = await adminService.getRemovedPosts(page);
      setRemoved({ ...data, page });
      setRemovedTab(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load removed posts.');
    } finally {
      setBusy(false);
    }
  };

  const [reports, setReports] = useState([]);
  // User management states
  const [directory, setDirectory] = useState({ page: 1, pages: 1, query: '' });
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [usersLoading, setUsersLoading] = useState(true);
  const [userActionLoading, setUserActionLoading] = useState('');

  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState('pending');

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const [statsData, reportsData] = await Promise.all([
        adminService.getStats(),
        adminService.getReports(filter, reason),
      ]);

      setStats(statsData.stats);
      setReports(reportsData.reports);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [filter, reason]);

  // Load users for admin management
  const loadUsers = useCallback(async (search = '', page = 1) => {
    try {
      setError('');
      setUsersLoading(true);

      const usersData = await adminService.getUsers({
        search,
        page,
        limit: 12,
      });

      setDirectory({ page: usersData.page, pages: usersData.pages, query: search });
      setUsers(usersData.users || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load users.');
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([adminService.getStats(), adminService.getReports(filter, reason)])
      .then(([statsData, reportsData]) => {
        if (!active) return;
        setStats(statsData.stats);
        setReports(reportsData.reports);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load admin dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filter, reason]);

  // Load users when Admin Dashboard opens
  useEffect(() => {
    let active = true;

    adminService
      .getUsers({
        search: '',
        page: 1,
        limit: 12,
      })
      .then((usersData) => {
        if (!active) return;
        setDirectory({ page: 1, pages: usersData.pages, query: '' });
        setUsers(usersData.users || []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load users.');
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const restore = async (id) => {
    setBusy(true);
    try {
      setError('');
      setActionMessage('');
      await adminService.restorePost(id);
      setActionMessage('Post restored.');
      await loadDashboard();
      await showRemoved(removed.posts.length === 1 ? Math.max(1, removed.page - 1) : removed.page);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to restore post.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePost = async (postId) => {
    const confirmed = window.confirm('Are you sure you want to remove this post?');

    if (!confirmed) return;

    try {
      setActionMessage('');
      setBusy(true);
      setError('');
      await adminService.removePost(postId);

      setActionMessage('Post removed successfully.');
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to remove post.');
    } finally {
      setBusy(false);
    }
  };

  const handleReportStatus = async (reportId, status) => {
    try {
      setActionMessage('');
      setBusy(true);
      setError('');
      await adminService.updateReportStatus(reportId, status);

      setActionMessage('Report status updated successfully.');
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update report status.');
    } finally {
      setBusy(false);
    }
  };

  // Disable or reactivate a user account
  const handleUserStatus = async (userId, isDisabled) => {
    const action = isDisabled ? 'reactivate' : 'disable';

    const confirmed = window.confirm(`Are you sure you want to ${action} this account?`);

    if (!confirmed) return;

    try {
      setError('');
      setActionMessage('');
      setUserActionLoading(userId);

      await adminService.updateUserStatus(userId, !isDisabled);

      setActionMessage(
        !isDisabled
          ? 'User account disabled successfully.'
          : 'User account reactivated successfully.',
      );

      await loadUsers(directory.query, directory.page);

      // Refresh dashboard statistics
      const statsData = await adminService.getStats();
      setStats(statsData.stats);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update user account.');
    } finally {
      setUserActionLoading('');
    }
  };

  return (
    <div className="profile-page-wrapper">
      <Navbar />
      <main id="main-content" className="admin">
        <h1>Admin Dashboard</h1>
        <p>Manage users, posts and reported content.</p>

        <div className="admin-feedback">
          <p role="status">
            {loading || busy || userActionLoading ? 'Updating dashboard…' : actionMessage}
          </p>
          {error && (
            <div role="alert">
              {error}{' '}
              <button
                onClick={() => {
                  loadDashboard();
                  loadUsers(directory.query, directory.page);
                  if (removedTab) showRemoved(removed.page);
                }}
              >
                Retry loading
              </button>
            </div>
          )}
        </div>

        <h2>Overview</h2>

        <div className="overview">
          <div className="stat">
            <h3>Total Users</h3>
            <strong>{stats.totalUsers}</strong>
          </div>

          <div className="stat">
            <h3>Active Posts</h3>
            <strong>{stats.totalPosts}</strong>
          </div>

          <div className="stat">
            <h3>Removed Posts</h3>
            <strong>{stats.removedPosts}</strong>
          </div>

          <div className="stat">
            <h3>Pending Reports</h3>
            <strong>{stats.pendingReports}</strong>
          </div>

          <div className="stat">
            <h3>Total Reports</h3>
            <strong>{stats.totalReports}</strong>
          </div>
        </div>

        {/* User Management Section */}
        <Announcements editor />
        <CampusManagement />
        <h2>User Management</h2>

        <div>
          <input
            type="search"
            aria-label="Search users by name"
            placeholder="Search by name"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
          />

          <button disabled={usersLoading} onClick={() => loadUsers(userSearch)}>
            Search
          </button>

          <button disabled={usersLoading}
            onClick={() => {
              setUserSearch('');
              loadUsers('');
            }}
          >
            Clear
          </button>
        </div>

        {usersLoading ? (
          <p role="status">Loading users...</p>
        ) : users.length === 0 ? (
          <p>No users found.</p>
        ) : (
          <div className="admin-users">
            {users.map((user) => {
              const fullName = [user.name].filter(Boolean).join(' ');

              return (
                <div key={user.id}>
                  <h3>{fullName || 'No name'}</h3>

                  <p>Role: {user.role}</p>

                  <p>Status: {user.isDisabled ? 'Disabled' : user.suspension ? 'Suspended' : 'Active'}</p>

                  {user.role !== 'admin' && <ManageMember member={user} reload={() => loadUsers(directory.query, directory.page)} />}
                  {user.role !== 'admin' && (
                    <button
                      onClick={() => handleUserStatus(user.id, user.isDisabled)}
                      disabled={Boolean(userActionLoading)}
                    >
                      {userActionLoading === user.id
                        ? 'Updating...'
                        : user.isDisabled
                          ? 'Reactivate'
                          : 'Disable Account'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="actions">
          {directory.page > 1 && (
            <button
              disabled={usersLoading}
              onClick={() => loadUsers(directory.query, directory.page - 1)}
            >
              Previous users
            </button>
          )}
          {directory.page < directory.pages && (
            <button
              disabled={usersLoading}
              onClick={() => loadUsers(directory.query, directory.page + 1)}
            >
              Next users
            </button>
          )}
        </div>
        <nav className="moderation" aria-label="Post moderation">
          <button aria-pressed={!removedTab} disabled={busy} onClick={() => setRemovedTab(false)}>
            Reports
          </button>
          <button aria-pressed={removedTab} disabled={busy} onClick={() => showRemoved()}>
            Removed posts
          </button>
        </nav>
        {removedTab ? (
          <section className="moderation">
            <h2>Removed posts</h2>
            {!removed.posts.length && <p>No removed posts.</p>}
            {removed.posts.map((item) => (
              <article key={item._id}>
                <PostImage src={item.imageUrl} alt="Removed post" />
                <p>{item.caption}</p>
                {item.removedAt && <p>{new Date(item.removedAt).toLocaleString()}</p>}
                {item.removalReason && <p>{item.removalReason}</p>}
                <button disabled={busy} onClick={() => restore(item._id)}>
                  Restore
                </button>
              </article>
            ))}
            {removed.page > 1 && (
              <button disabled={busy} onClick={() => showRemoved(removed.page - 1)}>
                Previous
              </button>
            )}
            {removed.hasMore && (
              <button disabled={busy} onClick={() => showRemoved(removed.page + 1)}>
                Next
              </button>
            )}
          </section>
        ) : (
          <>
            <h2>Reported Content</h2>

            <div>
              <label>
                Reason{' '}
                <select
                  disabled={busy}
                  value={reason}
                  onChange={(event) => {
                    setLoading(true);
                    setError('');
                    setReason(event.target.value);
                  }}
                >
                  <option value="">All reasons</option>
                  {['spam', 'harassment', 'inappropriate', 'other'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>{' '}
              <label htmlFor="report-filter">Filter reports: </label>
              <select
                disabled={busy}
                id="report-filter"
                value={filter}
                onChange={(e) => {
                  setLoading(true);
                  setError('');
                  setFilter(e.target.value);
                }}
              >
                <option value="pending">Pending</option>
                <option value="reviewed">Reviewed</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>
            </div>

            {loading ? (
              <p>Loading reports…</p>
            ) : reports.length === 0 ? (
              <p>No reports found for this status.</p>
            ) : (
              reports.map((report) => {
                const post = report.postId;
                const reporter = report.reportedBy;

                return (
                  <div className="report-card" key={report._id}>
                    <h3>Report Details</h3>

                    <p>
                      <strong>Reason:</strong> {report.reason}
                    </p>

                    <p>
                      <strong>Description:</strong> {report.details || 'No additional details'}
                    </p>

                    <p>
                      <strong>Reported by:</strong> {reporter?.name || 'Unknown user'}
                    </p>

                    <p>
                      <strong>Status:</strong> {report.status}
                    </p>

                    {post ? (
                      <>
                        <hr />

                        <h3>Reported Post</h3>

                        <p>
                          <strong>Post author:</strong> {post.authorId?.name || 'Unknown user'}
                        </p>

                        <p>
                          <strong>Caption:</strong> {post.caption || 'No caption'}
                        </p>

                        <PostImage src={post.imageUrl} alt="Reported post" />

                        {!post.isRemoved && (
                          <div>
                            <button
                              disabled={busy || loading}
                              className="btn-danger"
                              onClick={() => handleRemovePost(post._id)}
                            >
                              Remove Post
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <p>The reported post is no longer available.</p>
                    )}

                    <div>
                      {report.status !== 'resolved' && (
                        <button
                          disabled={busy || loading}
                          onClick={() => handleReportStatus(report._id, 'resolved')}
                        >
                          Mark Resolved
                        </button>
                      )}

                      {report.status !== 'dismissed' && (
                        <button
                          disabled={busy || loading}
                          onClick={() => handleReportStatus(report._id, 'dismissed')}
                        >
                          Dismiss Report
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default AdminDashboard;
