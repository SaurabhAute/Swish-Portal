import Skeleton from '../components/Skeleton';
import useDraft from '../useDraft';
import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { getComments, addComment, deleteComment } from '../services/api';

/**
 * CommentSection — expandable comment thread for PostCard.
 *
 * Implements FR-06, AC-04:
 * - Paginated list (oldest first, Load More cursor)
 * - Empty, loading, and error-with-retry states
 * - 300-character counter and validation
 * - Instant update on new comment submission
 * - Author-only delete with confirmation
 */
const CommentSection = ({ target, postId, isOpen, onCommentCountChange, parentId, onCancel }) => {
  const { user } = useAuth();
  const [thread, setThread] = useState(target?.parent || null);
  const focusId = parentId ? target?.id : target?.parent || target?.id;
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [error, setError] = useState('');

  // Comment input form
  const [text, setText, retryId] = useDraft(postId + '.' + (parentId || 'comment'));
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState({ type: '', text: '' });

  // Delete comment state
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const currentUserId = user?._id || user?.id;
  const hasFetched = useRef(false);

  // Fetch comments when opened
  useEffect(() => {
    if (!isOpen || hasFetched.current) return;

    let isMounted = true;
    setLoading(true);
    setError('');

    getComments(postId, { parentId, limit: 10, target: focusId })
      .then((data) => {
        if (isMounted) {
          setComments(data.comments || []);
          setNextCursor(data.nextCursor);
          setHasMore(Boolean(data.hasMore));
          hasFetched.current = true;
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load comments');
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
  }, [isOpen, postId, parentId, focusId]);

  const handleRetry = () => {
    setLoading(true);
    setError('');
    getComments(postId, { parentId, limit: 10, target: focusId })
      .then((data) => {
        setComments(data.comments || []);
        setNextCursor(data.nextCursor);
        setHasMore(Boolean(data.hasMore));
        hasFetched.current = true;
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Failed to load comments');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const data = await getComments(postId, { parentId, limit: 10, cursor: nextCursor });
      setComments(prev => [...new Map([...prev, ...data.comments].map(row => [row._id, row])).values()]);
      setNextCursor(data.nextCursor);
      setHasMore(Boolean(data.hasMore));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load more comments');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 300 || submitting) return;

    setSubmitting(true);
    setFeedbackMsg({ type: '', text: '' });

    try {
      const id = retryId || crypto.randomUUID();
      setText(text, id);
      const data = await addComment(postId, trimmed, parentId, id);
      const newComment = data.comment;
      setComments(prev => [...prev.filter(c => c._id !== newComment._id), newComment]);
      setText('');
      setFeedbackMsg({ type: 'success', text: parentId ? 'Reply posted!' : 'Comment posted!' });
      if (error) handleRetry();
      if (onCommentCountChange && !comments.some(row => row._id === newComment._id)) {
        onCommentCountChange((prev) => prev + 1);
      }
    } catch (err) {
      setFeedbackMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to post comment',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId) => {
    setDeletingId(commentId);
    try {
      const { removedCount } = await deleteComment(commentId);
      setFeedbackMsg({ type: 'success', text: 'Comment deleted.' });
      setComments((prev) => prev.filter((c) => c._id !== commentId));
      setConfirmDeleteId(null);
      if (onCommentCountChange) {
        onCommentCountChange((prev) => Math.max(0, prev - removedCount));
      }
    } catch (err) {
      setFeedbackMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to delete comment',
      });
    } finally {
      setDeletingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <section className="comments-section" id={`comments-${parentId || postId}`} aria-label={parentId ? 'Replies' : 'Comments'}>
      {/* ── New Comment Form ─────────────────── */}
      <form aria-describedby={feedbackMsg.text ? "feedback-" + (parentId || postId) : undefined} onSubmit={handleSubmit} className="comment-form">
        <div className="comment-input-wrapper">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={parentId ? 'Write a reply…' : 'Write a comment…'}
            rows="2"
            maxLength={300}
            className="comment-textarea"
            aria-label={parentId ? 'Write a reply' : 'Write a comment'}
            disabled={submitting}
          />
          <div className="comment-form-footer">
            {parentId && <button type="button" className="btn-outline-sm" disabled={submitting} onClick={onCancel}>Cancel</button>}
            <span
              className={`comment-char-count ${text.length > 280 ? 'char-warning' : ''}`}
              aria-live="polite"
            >
              {text.length}/300
            </span>
            <button
              type="submit"
              disabled={loading || submitting || !text.trim() || text.length > 300}
              className="btn-primary-sm btn-submit-comment"
              aria-label={parentId ? 'Submit reply' : 'Submit comment'}
            >
              {submitting ? 'Posting…' : parentId ? 'Reply' : 'Comment'}
            </button>
          </div>
        </div>

        {feedbackMsg.text && (
          <div
            id={'feedback-' + (parentId || postId)}
            className={`comment-feedback-banner ${
              feedbackMsg.type === 'success' ? 'feedback-success' : 'feedback-error'
            }`}
            role={feedbackMsg.type === 'success' ? 'status' : 'alert'}
          >
            {feedbackMsg.type === 'success' ? '✓ ' : '⚠️ '}
            {feedbackMsg.text}
          </div>
        )}
      </form>

      {/* ── Comment List ─────────────────────── */}
      {loading ? (
        <Skeleton compact />
      ) : error ? (
        <div className="comments-error" role="alert">
          <p>⚠️ {error}</p>
          <button type="button" onClick={handleRetry} className="btn-outline-sm">
            Try Again
          </button>
        </div>
      ) : comments.length === 0 ? (
        <div className="comments-empty">
          <p>{parentId ? 'No replies yet.' : 'No comments yet. Be the first to start the conversation!'}</p>
        </div>
      ) : (
        <div className="comments-list">
          {comments.map((comment) => {
            const author = comment.author || {};
            const authorId = author.id || comment.authorId;
            const authorName = author.name || 'Unknown';
            const authorAvatar = author.profilePhotoUrl || '';
            const isCommentOwner = Boolean(
              currentUserId && authorId && String(currentUserId) === String(authorId),
            );
            const initials =
              authorName
                .split(' ')
                .map((w) => w.charAt(0))
                .join('')
                .toUpperCase()
                .slice(0, 2) || '?';

            return (
              <div key={comment._id} className="comment-item" tabIndex={-1}
                ref={node => { if (node && target?.id === comment._id && !node.dataset.visited) { node.dataset.visited = 'true'; node.focus(); } }}
                data-highlight={target?.id === comment._id}>
                <div className="comment-avatar-link">
                  {authorAvatar ? (
                    <img src={authorAvatar} alt="" className="comment-avatar-img" />
                  ) : (
                    <div className="comment-avatar-fallback" aria-hidden="true">
                      {initials}
                    </div>
                  )}
                </div>

                <div className="comment-bubble">
                  <div className="comment-bubble-header">
                    <Link to={`/profile/${authorId}`} className="comment-author-name">
                      {authorName}
                    </Link>
                    <span className="comment-timestamp">
                      {formatCommentTime(comment.createdAt)}
                    </span>

                    {isCommentOwner && (
                      <div className="comment-owner-actions">
                        {confirmDeleteId === comment._id ? (
                          <div className="comment-delete-confirm">
                            <span className="confirm-prompt">{comment.replyCount ? 'Delete this thread?' : 'Delete?'}</span>
                            <button
                              type="button"
                              onClick={() => handleDelete(comment._id)}
                              disabled={deletingId === comment._id}
                              className="btn-danger-xs"
                              aria-label="Yes, confirm delete comment"
                            >
                              {deletingId === comment._id ? '…' : 'Yes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="btn-outline-xs"
                              aria-label="No, cancel delete"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(comment._id)}
                            className="btn-comment-delete"
                            title="Delete comment"
                            aria-label="Delete comment"
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="comment-text">{comment.text}</p>
                  {!parentId && <>
                    <button type="button" className="btn-outline-sm" id={'reply-' + comment._id}
                      aria-expanded={thread === comment._id}
                      onClick={() => setThread(thread === comment._id ? null : comment._id)}>
                      {thread === comment._id ? 'Hide replies' : 'Reply'} ({comment.replyCount})
                    </button>
                    {thread === comment._id && <CommentSection target={target} postId={postId} isOpen parentId={thread}
                      onCancel={() => {
                        setThread(null);
                        document.getElementById('reply-' + comment._id)?.focus();
                      }}
                      onCommentCountChange={update => {
                        setComments(rows => rows.map(row => row._id === comment._id
                          ? { ...row, replyCount: update(row.replyCount) } : row));
                        onCommentCountChange?.(update);
                      }} />}
                  </>}
                </div>
              </div>
            );
          })}

          {hasMore && (
            <div className="comments-load-more">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="btn-outline-sm btn-more-comments"
              >
                {loadingMore ? 'Loading more…' : 'Load more comments'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

function formatCommentTime(dateStr) {
  if (!dateStr) return 'just now';
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default CommentSection;
