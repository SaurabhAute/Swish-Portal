
import React, { useCallback, useEffect, useState } from 'react';
import { adminService } from '../services/api';
import '../styles/moderation.css';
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
      setError(
        err.response?.data?.message ||
        'Unable to load admin dashboard.'
      );
    } finally {
      setLoading(false);
    }
  }, [filter, reason]);

     // Load users for admin management
const loadUsers = useCallback(async (search = '') => {
  try {
    setUsersLoading(true);

    const usersData = await adminService.getUsers({
      search,
      page: 1,
      limit: 50,
    });

    setUsers(usersData.users || []);
  } catch (err) {
    setError(
      err.response?.data?.message ||
      'Unable to load users.'
    );
  } finally {
    setUsersLoading(false);
  }
}, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      adminService.getStats(),
      adminService.getReports(filter, reason),
    ])
      .then(([statsData, reportsData]) => {
        if (!active) return;
        setStats(statsData.stats);
        setReports(reportsData.reports);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err.response?.data?.message ||
          'Unable to load admin dashboard.'
        );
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

    adminService.getUsers({
      search: '',
      page: 1,
      limit: 50,
    })
      .then((usersData) => {
        if (!active) return;
        setUsers(usersData.users || []);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err.response?.data?.message ||
          'Unable to load users.'
        );
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const restore = async id => {
    setBusy(true);
    try {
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
    const confirmed = window.confirm(
      'Are you sure you want to remove this post?'
    );

    if (!confirmed) return;

    try {
      await adminService.removePost(postId);

      setActionMessage('Post removed successfully.');
      await loadDashboard();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to remove post.'
      );
    }
  };

  const handleReportStatus = async (reportId, status) => {
    try {
      await adminService.updateReportStatus(reportId, status);

      setActionMessage('Report status updated successfully.');
      await loadDashboard();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to update report status.'
      );
    }
  };

   // Disable or reactivate a user account
const handleUserStatus = async (userId, isDisabled) => {
  const action = isDisabled ? 'reactivate' : 'disable';

  const confirmed = window.confirm(
    `Are you sure you want to ${action} this account?`
  );

  if (!confirmed) return;

  try {
    setUserActionLoading(userId);

    await adminService.updateUserStatus(userId, !isDisabled);

    setActionMessage(
      !isDisabled
        ? 'User account disabled successfully.'
        : 'User account reactivated successfully.'
    );

    await loadUsers(userSearch);

    // Refresh dashboard statistics
    const statsData = await adminService.getStats();
    setStats(statsData.stats);
  } catch (err) {
    setError(
      err.response?.data?.message ||
      'Unable to update user account.'
    );
  } finally {
    setUserActionLoading('');
  }
};

  const cardStyle = {
    background: '#1e293b',
    padding: '20px',
    borderRadius: '12px',
    color: '#ffffff',
    flex: '1 1 180px',
  };

  const buttonStyle = {
    padding: '9px 14px',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    marginRight: '8px',
    marginTop: '10px',
  };

  if (loading) {
    return (
      <div className="profile-page-wrapper">
        <Navbar />
        <div style={{ padding: '40px', color: 'white' }}>
          Loading Admin Dashboard...
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page-wrapper">
      <Navbar />
      <main
        id="main-content"
        style={{
          minHeight: '100vh',
          background: '#0f172a',
          color: '#ffffff',
          padding: '30px',
          fontFamily: 'Arial, sans-serif',
        }}
      >
      <h1>Admin Dashboard</h1>
      <p style={{ color: '#94a3b8' }}>
        Manage users, posts and reported content.
      </p>

      {error && (
        <p style={{ color: '#f87171' }}>{error}</p>
      )}

      {actionMessage && (
        <p style={{ color: '#4ade80' }}>{actionMessage}</p>
      )}

      <h2 style={{ marginTop: '30px' }}>Overview</h2>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '16px',
          marginTop: '15px',
        }}
      >
        <div style={cardStyle}>
          <h3>Total Users</h3>
          <h1>{stats.totalUsers}</h1>
        </div>

        <div style={cardStyle}>
          <h3>Active Posts</h3>
          <h1>{stats.totalPosts}</h1>
        </div>

        <div style={cardStyle}>
          <h3>Removed Posts</h3>
          <h1>{stats.removedPosts}</h1>
        </div>

        <div style={cardStyle}>
          <h3>Pending Reports</h3>
          <h1>{stats.pendingReports}</h1>
        </div>

        <div style={cardStyle}>
          <h3>Total Reports</h3>
          <h1>{stats.totalReports}</h1>
        </div>
      </div>

      {/* User Management Section */}
<h2 style={{ marginTop: '40px' }}>User Management</h2>

<div
  style={{
    margin: '15px 0',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  }}
>
  <input
    type="text"
    placeholder="Search by name"
    value={userSearch}
    onChange={(e) => setUserSearch(e.target.value)}
    style={{
      padding: '10px',
      borderRadius: '6px',
      border: '1px solid #cbd5e1',
      minWidth: '250px',
    }}
  />

  <button
    onClick={() => loadUsers(userSearch)}
    style={buttonStyle}
  >
    Search
  </button>

  <button
    onClick={() => {
      setUserSearch('');
      loadUsers('');
    }}
    style={buttonStyle}
  >
    Clear
  </button>
</div>

{usersLoading ? (
  <p>Loading users...</p>
) : users.length === 0 ? (
  <p>No users found.</p>
) : (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
      gap: '15px',
      marginBottom: '30px',
    }}
  >
    {users.map((user) => {
      const fullName = [
        user.name,
      ]
        .filter(Boolean)
        .join(' ');

      return (
        <div
          key={user.id}
          style={{
            background: '#1e293b',
            color: '#ffffff',
            padding: '18px',
            borderRadius: '10px',
          }}
        >
          <h3 style={{ marginTop: 0 }}>
            {fullName || 'No name'}
          </h3>



          <p>Role: {user.role}</p>

          <p>
            Status:{' '}
            {user.isDisabled ? 'Disabled' : 'Active'}
          </p>

          {user.role !== 'admin' && (
            <button
              onClick={() =>
                handleUserStatus(user.id, user.isDisabled)
              }
              disabled={userActionLoading === user.id}
              style={{
                ...buttonStyle,
                background: user.isDisabled ? '#16a34a' : '#dc2626',
                color: '#ffffff',
                opacity:
                  userActionLoading === user.id ? 0.6 : 1,
              }}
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

      <nav className="moderation" aria-label="Post moderation">
        <button aria-pressed={!removedTab} disabled={busy} onClick={() => setRemovedTab(false)}>Reports</button>
        <button aria-pressed={removedTab} disabled={busy} onClick={() => showRemoved()}>Removed posts</button>
      </nav>
      {removedTab ? (
        <section className="moderation">
          <h2>Removed posts</h2>
          {!removed.posts.length && <p>No removed posts.</p>}
          {removed.posts.map(item => (
            <article key={item._id}>
              <img src={item.imageUrl} alt="Removed post" />
              <p>{item.caption}</p>
              {item.removedAt && <p>{new Date(item.removedAt).toLocaleString()}</p>}
              {item.removalReason && <p>{item.removalReason}</p>}
              <button disabled={busy} onClick={() => restore(item._id)}>Restore</button>
            </article>
          ))}
          {removed.page > 1 && <button disabled={busy} onClick={() => showRemoved(removed.page - 1)}>Previous</button>}
          {removed.hasMore && <button disabled={busy} onClick={() => showRemoved(removed.page + 1)}>Next</button>}
        </section>
      ) : <>
      <h2 style={{ marginTop: '40px' }}>
        Reported Content
      </h2>

      <div style={{ margin: '15px 0' }}>
        <label>
          Reason{' '}
          <select value={reason} onChange={event => setReason(event.target.value)}>
            <option value="">All reasons</option>
            {['spam', 'harassment', 'inappropriate', 'other'].map(value =>
              <option key={value} value={value}>{value}</option>)}
          </select>
        </label>{' '}
        <label htmlFor="report-filter">Filter reports: </label>

        <select
          id="report-filter"
          value={filter}
          onChange={(e) => {
            setLoading(true);
            setError('');
            setFilter(e.target.value);
          }}
          style={{
            padding: '9px',
            borderRadius: '6px',
            marginLeft: '8px',
          }}
        >
          <option value="pending">Pending</option>
          <option value="reviewed">Reviewed</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
      </div>

      {reports.length === 0 ? (
        <p style={{ color: '#94a3b8' }}>
          No reports found for this status.
        </p>
      ) : (
        reports.map((report) => {
          const post = report.postId;
          const reporter = report.reportedBy;

          return (
            <div
              key={report._id}
              style={{
                background: '#1e293b',
                padding: '20px',
                borderRadius: '10px',
                marginBottom: '15px',
              }}
            >
              <h3>Report Details</h3>

              <p>
                <strong>Reason:</strong> {report.reason}
              </p>

              <p>
                <strong>Description:</strong>{' '}
                {report.details || 'No additional details'}
              </p>

              <p>
                <strong>Reported by:</strong>{' '}
                {reporter?.name || 'Unknown user'}
              </p>

              <p>
                <strong>Status:</strong> {report.status}
              </p>

              {post ? (
                <>
                  <hr style={{ borderColor: '#475569' }} />

                  <h3>Reported Post</h3>

                  <p>
                    <strong>Post author:</strong>{' '}
                    {post.authorId?.name || 'Unknown user'}
                  </p>

                  <p>
                    <strong>Caption:</strong>{' '}
                    {post.caption || 'No caption'}
                  </p>

                  <img
                    src={post.imageUrl}
                    alt="Reported post"
                    style={{
                      width: '200px',
                      maxWidth: '100%',
                      borderRadius: '8px',
                      marginTop: '10px',
                    }}
                  />

                  {!post.isRemoved && (
                    <div>
                      <button
                        style={{
                          ...buttonStyle,
                          background: '#dc2626',
                          color: 'white',
                        }}
                        onClick={() => handleRemovePost(post._id)}
                      >
                        Remove Post
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p style={{ color: '#f87171' }}>
                  The reported post is no longer available.
                </p>
              )}

              <div>
                {report.status !== 'resolved' && (
                  <button
                    style={{
                      ...buttonStyle,
                      background: '#16a34a',
                      color: 'white',
                    }}
                    onClick={() =>
                      handleReportStatus(report._id, 'resolved')
                    }
                  >
                    Mark Resolved
                  </button>
                )}

                {report.status !== 'dismissed' && (
                  <button
                    style={{
                      ...buttonStyle,
                      background: '#64748b',
                      color: 'white',
                    }}
                    onClick={() =>
                      handleReportStatus(report._id, 'dismissed')
                    }
                  >
                    Dismiss Report
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
      </>}
      </main>
    </div>
  );
};

export default AdminDashboard;
