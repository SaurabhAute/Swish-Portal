import PostTools, { Caption } from './PostTools';
import PostImage from '../components/PostImage';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { toggleLike, reportService } from '../services/api';
import CommentSection from './CommentSection';

/**
 * PostCard — displays a single post in the feed.
 *
 * Props:
 *   post       - post object from the API
 *   onDelete   - callback(postId) when the user deletes their own post
 *
 */
const PostCard = ({ post: original, onDelete, onUnsave, target }) => {
  const [edited, onEdit] = useState(null);
  const post = edited || original;
  const { user } = useAuth();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Report post state
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('spam');
  const [reportDescription, setReportDescription] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportMessage, setReportMessage] = useState('');
  const [reportError, setReportError] = useState('');
  const [hasReported, setHasReported] = useState(false);

  // Likes state (Person 3 - FR-05, AC-03)
  const [optimisticLike, setOptimisticLike] = useState(null);
  const [likeLoading, setLikeLoading] = useState(false);
  const [likeError, setLikeError] = useState('');

  // Comments state (Person 3 - FR-06, AC-04)
  const [showComments, setShowComments] = useState(Boolean(target));
  const [commentCount, setCommentCount] = useState(post.commentCount || 0);

  const isLiked = optimisticLike !== null ? optimisticLike.liked : Boolean(post.likedByMe);
  const currentLikeCount =
    optimisticLike !== null
      ? optimisticLike.count
      : (post.likeCount ?? (Array.isArray(post.likes) ? post.likes.length : 0));

  const handleLike = async () => {
    if (likeLoading) return;
    setLikeLoading(true);
    setLikeError('');

    // Optimistic UI update
    const nextLiked = !isLiked;
    const nextCount = nextLiked ? currentLikeCount + 1 : Math.max(0, currentLikeCount - 1);
    setOptimisticLike({ liked: nextLiked, count: nextCount });

    try {
      const res = await toggleLike(post._id);
      if (res && typeof res.liked === 'boolean' && typeof res.likeCount === 'number') {
        setOptimisticLike({ liked: res.liked, count: res.likeCount });
      }
    } catch (err) {
      // Rollback on failure
      setOptimisticLike(optimisticLike);
      setLikeError(err.response?.data?.message || 'Failed to update like. Please try again.');
    } finally {
      setLikeLoading(false);
    }
  };

  const handleReport = async (e) => {
    e.preventDefault();

    if (reportLoading || hasReported) return;

    setReportLoading(true);
    setReportError('');
    setReportMessage('');

    try {
      const response = await reportService.createReport(post._id, reportReason, reportDescription);

      setHasReported(true);
      setShowReportForm(false);
      setReportDescription('');
      setReportMessage(response.message || 'Post reported successfully.');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to report post.';

      setReportError(message);

      if (err.response?.status === 409) {
        setShowReportForm(false);
        setHasReported(true);
      }
    } finally {
      setReportLoading(false);
    }
  };

  const currentUserId = user?._id || user?.id;
  const postAuthorId = post.author?.id || post.authorId;
  const isOwner = Boolean(
    currentUserId && postAuthorId && String(currentUserId) === String(postAuthorId),
  );

  const authorName = post.author?.name || 'Unknown';
  const authorAvatar = post.author?.profilePhotoUrl || '';
  const initials =
    authorName
      .split(' ')
      .map((w) => w.charAt(0))
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?';

  // Relative timestamp
  const timeAgo = getRelativeTime(post.createdAt);

  const [deleteError, setDeleteError] = useState('');
  const handleDelete = async () => {
    setDeleteError('');
    setDeleting(true);
    try {
      await onDelete(post._id);
    } catch {
      setDeleteError('Could not delete this post. Please try again.');
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <article className="post-card" aria-label={`Post by ${authorName}`}>
      {/* ── Author Header ──────────────────────── */}
      <div className="post-card-header">
        <Link to={`/profile/${postAuthorId}`} className="post-author-link">
          {authorAvatar ? (
            <img src={authorAvatar} alt={`${authorName}'s avatar`} className="post-avatar-img" />
          ) : (
            <div className="post-avatar-fallback" aria-hidden="true">
              {initials}
            </div>
          )}
          <div className="post-author-info">
            <span className="post-author-name">{authorName}</span>
            <span className="post-timestamp">{timeAgo}</span>
          </div>
        </Link>

        {isOwner && (
          <div className="post-actions-menu">
            {showDeleteConfirm ? (
              <div className="post-delete-confirm">
                <span className="delete-confirm-text">Delete this post?</span>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="btn-danger-sm"
                  aria-label="Yes, confirm delete post"
                >
                  {deleting ? 'Deleting…' : 'Yes'}
                </button>
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="btn-outline-sm"
                  aria-label="No, cancel delete"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="btn-outline-sm btn-delete-trigger"
                aria-label="Delete post"
              >
                🗑️
              </button>
            )}
          </div>
        )}
      </div>

      {deleteError && <p role="alert">{deleteError}</p>}
      {/* ── Post Image ─────────────────────────── */}
      <div className="post-image-container">
        <PostImage
          src={post.imageUrl}
          alt={post.caption ? `Post: ${post.caption.slice(0, 80)}` : `Photo by ${authorName}`}
          className="post-image"
          decoding="async"
        />
      </div>

      {/* ── Caption ────────────────────────────── */}
      {post.caption && (
        <div className="post-caption">
          <span className="post-caption-author">{authorName}</span> <Caption post={post} />
        </div>
      )}

      <PostTools post={post} owner={isOwner} onEdit={onEdit} onUnsave={onUnsave} />
      {/* ── Engagement Row ──────────────────────────── */}
      <div className="post-engagement-row">
        {likeError && (
          <div className="like-error-tooltip" role="alert">
            <span>{likeError}</span>
          </div>
        )}
        {/* Report Post Section */}
        {!isOwner && (
          <div className="report">
            {!hasReported && !showReportForm && (
              <button
                type="button"
                onClick={() => {
                  setReportError('');
                  setReportMessage('');
                  setShowReportForm(true);
                }}
                className="btn-outline-sm"
              >
                Report Post
              </button>
            )}

            {showReportForm && (
              <form onSubmit={handleReport}>
                <h2>Report this post</h2>

                <fieldset disabled={reportLoading}>
                  <legend>Reason</legend>
                  {['spam', 'harassment', 'inappropriate', 'other'].map((value) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="reason"
                        value={value}
                        checked={reportReason === value}
                        onChange={() => setReportReason(value)}
                      />
                      {value}{' '}
                    </label>
                  ))}
                </fieldset>

                <label htmlFor={`report-description-${post._id}`}>
                  Additional details (optional)
                </label>

                <textarea
                  id={`report-description-${post._id}`}
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  maxLength={300}
                  placeholder="Explain why you are reporting this post..."
                  rows={3}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: '10px',
                    margin: '8px 0',
                    resize: 'vertical',
                  }}
                />

                <button
                  type="submit"
                  disabled={reportLoading || hasReported}
                  className="btn-danger-sm"
                >
                  {reportLoading ? 'Submitting...' : 'Submit Report'}
                </button>

                <button
                  type="button"
                  disabled={reportLoading}
                  onClick={() => setShowReportForm(false)}
                  className="btn-outline-sm"
                  style={{ marginLeft: '8px' }}
                >
                  Cancel
                </button>
              </form>
            )}

            {reportMessage && (
              <p className="notif-success" role="status">
                {reportMessage}
              </p>
            )}

            {reportError && <p role="alert">{reportError}</p>}

            {hasReported && !reportMessage && <p>You've already reported this post.</p>}
          </div>
        )}
        <button
          type="button"
          onClick={handleLike}
          disabled={likeLoading}
          aria-pressed={isLiked}

          className={`btn-like ${isLiked ? 'btn-like-active' : ''}`}
        >
          <svg
            className={`like-heart-icon ${isLiked ? 'heart-liked' : ''}`}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill={isLiked ? 'currentColor' : 'none'}
            stroke={isLiked ? 'currentColor' : 'currentColor'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
          <span className="visually-hidden">{isLiked ? 'Unlike post' : 'Like post'}</span>
          <span aria-live="polite" className="like-count-text">
            {currentLikeCount} {currentLikeCount === 1 ? 'like' : 'likes'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowComments((prev) => !prev)}
          aria-expanded={showComments}
          aria-controls={showComments ? `comments-${post._id}` : undefined}
          className={`btn-comment-toggle ${showComments ? 'btn-comment-active' : ''}`}
        >
          <svg
            className="comment-icon"
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span className="post-comment-count">
            {commentCount} {commentCount === 1 ? 'comment' : 'comments'}
          </span>
        </button>
      </div>

      {/* ── Comment Section (Person 3) ──────────── */}
      <CommentSection
        postId={post._id}
        target={target}
        isOpen={showComments}
        onCommentCountChange={setCommentCount}
      />
    </article>
  );
};

/**
 * Returns a human-readable relative time string.
 */
function getRelativeTime(dateStr) {
  if (!dateStr) return 'just now';
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffSec = Math.floor(diffMs / 1000);

  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: diffDay > 365 ? 'numeric' : undefined,
  });
}

export default PostCard;
