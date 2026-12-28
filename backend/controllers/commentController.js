const { fields, summary } = require('../utils/publicUser');
const mongoose = require('mongoose');
const Comment = require('../models/Comment');
const Post = require('../models/Post');
const { createNotification } = require('./notificationController');

// @desc    Add a comment to a post
// @route   POST /api/posts/:postId/comments
// @access  Private
const addComment = async (req, res) => {
  try {
    const { postId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const post = await Post.findById(postId, 'authorId isRemoved', { lean: true });
    if (!post || post.isRemoved || req.visibility?.excludes(post.authorId)) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const rawText = req.body && req.body.text !== undefined ? req.body.text : '';
    const text = typeof rawText === 'string' ? rawText.trim() : '';

    if (!text || text.length === 0) {
      return res.status(400).json({ message: 'Comment text cannot be empty' });
    }

    if (text.length > 300) {
      return res.status(400).json({ message: 'Comment cannot exceed 300 characters' });
    }

    // Author ID is taken strictly from req.user, never from the request body
    const currentUserId = req.user._id || req.user.id;

    const comment = await Comment.create({
      postId,
      authorId: currentUserId,
      text,
    });

    const postUpdatePromise = Post.findByIdAndUpdate(postId, { $inc: { commentCount: 1 } });
    const populatePromise = comment.populate({
      path: 'authorId',
      select: fields,
    });
    const notifyPromise = post.authorId && post.authorId.toString() !== currentUserId.toString()
      ? createNotification({
          recipient: post.authorId,
          sender: currentUserId,
          type: 'comment',
          post: post._id,
          comment: comment._id,
        })
      : Promise.resolve();

    await Promise.all([postUpdatePromise, populatePromise, notifyPromise]);

    res.status(201).json({
      message: 'Comment added successfully',
      comment: formatComment(comment),
    });
  } catch (error) {
    console.error('addComment error:', error.message);
    res.status(500).json({ message: 'Server error while adding comment' });
  }
};

// @desc    Get comments for a post (paginated, oldest first, excludes isRemoved)
// @route   GET /api/posts/:postId/comments
// @access  Private
const getComments = async (req, res) => {
  try {
    const { postId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const cursor = req.query.cursor;
    if (cursor && !mongoose.Types.ObjectId.isValid(cursor)) {
      return res.status(400).json({ message: 'Invalid cursor value' });
    }

    const [post, cursorComment] = await Promise.all([
      Post.findById(postId, 'authorId isRemoved', { lean: true }),
      cursor ? Comment.findById(cursor, 'createdAt', { lean: true }) : Promise.resolve(null),
    ]);

    if (!post || post.isRemoved || req.visibility?.excludes(post.authorId)) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const query = { postId, ...(req.visibility && { authorId: req.visibility.feed }), isRemoved: { $ne: true } };

    if (cursorComment) {
      query.createdAt = { $gt: cursorComment.createdAt };
    }

    const comments = await Comment.find(query, null, { lean: true })
      .sort({ createdAt: 1 })
      .limit(limit + 1)
      .populate({
        path: 'authorId',
        select: fields,
      });

    const hasMore = comments.length > limit;
    const slicedComments = hasMore ? comments.slice(0, limit) : comments;
    const nextCursor = hasMore ? slicedComments[slicedComments.length - 1]._id : null;

    res.status(200).json({
      comments: slicedComments.map(formatComment),
      nextCursor,
      hasMore,
    });
  } catch (error) {
    console.error('getComments error:', error.message);
    res.status(500).json({ message: 'Server error while fetching comments' });
  }
};

// @desc    Delete a comment (author only)
// @route   DELETE /api/comments/:id
// @access  Private
const deleteComment = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid comment ID' });
    }

    const comment = await Comment.findById(id, 'authorId postId isRemoved', { lean: true });
    if (req.visibility && comment) {
      const post = await Post.findById(comment.postId);
      if (!post || post.isRemoved || req.visibility.excludes(post.authorId)) return res.status(404).json({ message: 'Comment not found' });
    }
    if (!comment || comment.isRemoved || req.visibility?.excludes(comment.authorId)) {
      return res.status(404).json({ message: 'Comment not found' });
    }

    // Only the author can delete their comment
    const currentUserId = req.user._id ? req.user._id.toString() : req.user.id.toString();
    const commentAuthorId = (comment.authorId && comment.authorId._id)
      ? comment.authorId._id.toString()
      : (comment.authorId ? comment.authorId.toString() : '');

    if (commentAuthorId !== currentUserId) {
      return res.status(403).json({ message: 'You can only delete your own comments' });
    }

    await Promise.all([
      Comment.findByIdAndDelete(id),
      Post.findOneAndUpdate(
        { _id: comment.postId, commentCount: { $gt: 0 } },
        { $inc: { commentCount: -1 } }
      ),
    ]);

    res.status(200).json({ message: 'Comment deleted successfully' });
  } catch (error) {
    console.error('deleteComment error:', error.message);
    res.status(500).json({ message: 'Server error while deleting comment' });
  }
};

/**
 * Format a comment document for API responses.
 * Extracts author summary; never exposes sensitive user fields.
 */
function formatComment(comment) {
  const author = comment.authorId;
  const isPopulated = author && typeof author === 'object' && author._id;
  const authorSummary = isPopulated ? summary(author)
    : { id: author || null, name: 'Unknown', profilePhotoUrl: '' };

  return {
    _id: comment._id,
    postId: comment.postId,
    authorId: authorSummary.id,
    author: authorSummary,
    text: comment.text,
    isRemoved: comment.isRemoved,
    createdAt: comment.createdAt,
  };
}

module.exports = {
  addComment,
  getComments,
  deleteComment,
  formatComment,
};
