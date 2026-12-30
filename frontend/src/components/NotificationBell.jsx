import Skeleton from './Skeleton';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, Heart, MessageCircle, UserPlus } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { notificationService, getApiErrorMessage } from '../services/api';

const NotificationBell = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [notice, setNotice] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [more, setMore] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState(null);

  const fetchNotifications = useCallback(
    async ({ showSpinner = false, page = 1 } = {}) => {
      if (!isAuthenticated) return;
      if (showSpinner) setLoading(true);
      setError('');

      try {
        const data = await notificationService.getNotifications({ limit: 15, page });
        setMore(data.hasMore ? page + 1 : null);
        setNotifications(prev => page === 1 ? data.notifications :
          [...new Map([...prev, ...data.notifications].map(item => [item._id, item])).values()]);
        setUnreadCount(data.unreadCount || 0);
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load notifications'));
      } finally {
        setLoading(false);
      }
    },
    [isAuthenticated],
  );

  // Initial fetch + gentle polling while authenticated
  useEffect(() => {
    if (!isAuthenticated || isOpen) return;
    let isMounted = true;

    notificationService
      .getNotifications({ limit: 15, page: 1 })
      .then((data) => {
        if (isMounted) {
          setNotifications(data.notifications || []);
          setUnreadCount(data.unreadCount || 0);
        }
      })
      .catch(() => {
        // Silent background error on initial badge poll; clicking bell shows error UI
      });

    const intervalId = setInterval(() => {
      if (!isOpen && document.visibilityState === 'visible') {
        notificationService
          .getNotifications({ limit: 15, page: 1 })
          .then((data) => {
            if (isMounted) {
              setNotifications(data.notifications || []);
              setUnreadCount(data.unreadCount || 0);
            }
          })
          .catch(() => {});
      }
    }, 60000);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [isAuthenticated, isOpen]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        containerRef.current?.querySelector('button')?.focus();
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setNotice('');
    setIsOpen(nextOpen);
    if (nextOpen) {
      fetchNotifications({ showSpinner: notifications.length === 0 });
    }
  };

  const handleMarkAsRead = async (notification, shouldNavigate = false) => {
    if (markingId || markingAll) return;
    if (!notification.isRead && markingId !== notification._id) {
      setMarkingId(notification._id);
      try {
        await notificationService.markAsRead(notification._id);
        setNotifications((prev) =>
          prev.map((item) => (item._id === notification._id ? { ...item, isRead: true } : item)),
        );
        setNotice('Marked as read.');
        if (!shouldNavigate) containerRef.current?.querySelector('button')?.focus();
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to mark notification as read'));
        return;
      } finally {
        setMarkingId(null);
      }
    }

    if (shouldNavigate) {
      setIsOpen(false);
      if (notification.type === 'follow' && notification.sender?.id) {
        navigate(`/profile/${notification.sender.id}`);
      } else {
        const query = new URLSearchParams();
        if (notification.commentId) query.set('comment', notification.commentId);
        if (notification.parentId) query.set('parent', notification.parentId);
        navigate(notification.post?.id ? '/posts/' + notification.post.id + '?' + query : '/dashboard');
      }
    }
  };

  const handleMarkAllAsRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setError('');
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
      setNotice('All notifications marked as read.');
      containerRef.current?.querySelector('button')?.focus();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to mark all notifications as read'));
    } finally {
      setMarkingAll(false);
    }
  };

  const getTypeIcon = (type) => {
    switch (type) {
      case 'like':
        return <Heart size={14} className="notif-type-icon notif-type-like" aria-hidden="true" />;
      case 'comment':
        return (
          <MessageCircle
            size={14}
            className="notif-type-icon notif-type-comment"
            aria-hidden="true"
          />
        );
      case 'follow':
        return (
          <UserPlus size={14} className="notif-type-icon notif-type-follow" aria-hidden="true" />
        );
      default:
        return null;
    }
  };

  return (
    <div className="notif-bell-wrapper" ref={containerRef}>
      <button
        type="button"
        className="notif-bell-btn"
        onClick={handleToggle}
        aria-expanded={isOpen}

        aria-controls={isOpen ? 'notifications-panel' : undefined}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
      >
        <Bell size={18} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            className="notif-badge"
            aria-hidden="true"
            data-count={unreadCount > 99 ? '99+' : unreadCount}
          />
        )}
      </button>

      {isOpen && (
        <section id="notifications-panel" className="notif-dropdown" aria-label="Notifications">
          <div className="notif-dropdown-header">
            <h2>Notifications</h2>
            <button
              type="button"
              onClick={handleMarkAllAsRead}
              disabled={Boolean(markingId) || markingAll || unreadCount === 0}
              className="notif-mark-all-btn"
            >
              <CheckCheck size={14} aria-hidden="true" />
              {markingAll ? 'Updating…' : 'Mark all read'}
            </button>
          </div>

          <p role="status">{markingId ? 'Marking as read…' : notice}</p>
          <div className="notif-dropdown-body">
            {loading ? (
              <Skeleton compact label="Loading notifications" />
            ) : error ? (
              <div className="notif-state-box notif-state-error" role="alert">
                <p>⚠️ {error}</p>
                <button
                  type="button"
                  onClick={() => fetchNotifications({ showSpinner: true })}
                  className="btn-outline-sm"
                >
                  Try Again
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="notif-state-box">
                <p>No notifications yet. You're all caught up!</p>
              </div>
            ) : (
              <ul className="notif-list">
                {notifications.map((notif) => {
                  const senderName = notif.sender?.name || 'Someone';
                  const initials =
                    senderName
                      .split(' ')
                      .map((w) => w.charAt(0))
                      .join('')
                      .toUpperCase()
                      .slice(0, 2) || '?';

                  return (
                    <li
                      key={notif._id}
                      className={`notif-item ${!notif.isRead ? 'notif-item-unread' : ''}`}
                    >
                      <button
                        type="button"
                        className="notif-item-main"
                        onClick={() => handleMarkAsRead(notif, true)}
                      >
                        <div className="notif-avatar-wrap">
                          {notif.sender?.profilePhotoUrl ? (
                            <img
                              src={notif.sender.profilePhotoUrl}
                              alt=""
                              aria-hidden="true"
                              className="notif-avatar-img"
                            />
                          ) : (
                            <div className="notif-avatar-fallback" aria-hidden="true">
                              {initials}
                            </div>
                          )}
                          <span className="notif-type-badge">{getTypeIcon(notif.type)}</span>
                        </div>

                        <div className="notif-item-content">
                          <p className="notif-item-text">
                            {!notif.isRead && <strong>Unread · </strong>}
                            {notif.message}
                          </p>
                          <span className="notif-item-time">
                            {formatNotifTime(notif.createdAt)}
                          </span>
                        </div>
                      </button>

                      {!notif.isRead && (
                        <button
                          type="button"
                          className="notif-read-btn"
                          onClick={() => handleMarkAsRead(notif, false)}
                          disabled={Boolean(markingId) || markingAll}
                          aria-label={`Mark notification from ${senderName} as read`}
                          title="Mark as read"
                        >
                          <Check size={14} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
                {more && <li><button className="btn-outline-sm" onClick={() =>
                  fetchNotifications({ page: more, showSpinner: true })}>Older notifications</button></li>}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

function formatNotifTime(dateStr) {
  if (!dateStr) return 'just now';
  const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default NotificationBell;
