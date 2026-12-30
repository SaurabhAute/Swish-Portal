const { fields, summary } = require('../utils/publicUser');
const mongoose = require('mongoose');
const Comment = require('../models/Comment');
const Post = require('../models/Post');
const { createNotification } = require('./notificationController');

async function validParent(id, postId, req, res) {
  if (id == null) return true;
  if (!mongoose.isObjectIdOrHexString(id)) {
    res.status(400).json({ message: 'Invalid parent ID' });
    return false;
  }
  const parent = await Comment.findOne({ _id: id, postId, authorId: req.visibility.feed, isRemoved: { $ne: true } });
  if (!parent || parent.parentId) {
    res.status(parent ? 400 : 404).json({ message: parent ? 'Reply to a top-level comment.' : 'Comment not found' });
    return false;
  }
  return parent;
}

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

    const { parentId = null, requestId } = req.body;
    const parent = await validParent(parentId, postId, req, res);
    if (!parent) return;
    if (requestId !== undefined) {
      if (typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(requestId)) {
        return res.status(400).json({ message: 'Invalid request ID' });
      }
      const prior = await Comment.findOne({ authorId: currentUserId, requestId }).populate('authorId', fields);
      if (prior) {
        if (prior.isRemoved || prior.text !== text || String(prior.postId) !== postId || String(prior.parentId) !== String(parentId)) {
          return res.status(409).json({ message: 'Submission changed. Refresh the discussion.' });
        }
        return res.json({ comment: formatComment(prior) });
      }
    }
    const comment = await Comment.create({
      parentId, requestId,
      postId,
      authorId: currentUserId,
      text,
    });

    const postUpdatePromise = Post.findByIdAndUpdate(postId, { $inc: { commentCount: 1 } });
    const populatePromise = comment.populate({
      path: 'authorId',
      select: fields,
    });
    const recipient = parentId ? parent.authorId : post.authorId;
    const notifyPromise = recipient && recipient.toString() !== currentUserId.toString()
      ? createNotification({
          recipient,
          sender: currentUserId,
          type: parentId ? 'reply' : 'comment',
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
    if (error.code === 11000) return res.status(409).json({ message: 'Already submitted. Retry to retrieve the comment.' });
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
    const parentId = req.query.parentId ?? null;
    if (!await validParent(parentId, postId, req, res)) return;
    const query = { postId, parentId, ...(req.visibility && { authorId: req.visibility.feed }), isRemoved: { $ne: true } };

    if (req.query.target && !cursor) {
      const { target } = req.query;
      if (!mongoose.isObjectIdOrHexString(target)) return res.status(400).json({ message: 'Invalid target.' });
      const row = await Comment.findOne({ ...query, _id: target }).lean();
      if (row) query.$or = [{ createdAt: { $gt: row.createdAt } }, { createdAt: row.createdAt, _id: { $gte: target } }];
    }
    if (cursorComment) {
      query.$or = [{ createdAt: { $gt: cursorComment.createdAt } }, { createdAt: cursorComment.createdAt, _id: { $gt: cursor } }];
    }

    const comments = await Comment.find(query, null, { lean: true })
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .populate({
        path: 'authorId',
        select: fields,
      });

    const hasMore = comments.length > limit;
    const slicedComments = hasMore ? comments.slice(0, limit) : comments;
    if (!parentId && req.visibility && slicedComments.length) {
      const counts = await Comment.aggregate([
        { $match: { parentId: { $in: slicedComments.map(c => c._id) }, authorId: req.visibility.feed, isRemoved: { $ne: true } } },
        { $group: { _id: '$parentId', count: { $sum: 1 } } },
      ]);
      for (const row of slicedComments) row.replyCount = counts.find(c => c._id.equals(row._id))?.count || 0;
    }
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

    const comment = await Comment.findById(id, 'authorId postId isRemoved parentId', { lean: true });
    if (req.visibility && comment) {
      if (!await validParent(comment.parentId, comment.postId, req, res)) return;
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

    const removedCount = req.visibility && !comment.parentId
      ? 1 + await Comment.countDocuments({ parentId: id, isRemoved: { $ne: true }, authorId: req.visibility.feed }) : 1;
    await Promise.all([
      Comment.findByIdAndDelete(id),
      Post.findOneAndUpdate(
        { _id: comment.postId, commentCount: { $gt: 0 } },
        { $inc: { commentCount: -1 } }
      ),
    ]);

    res.status(200).json({ removedCount, message: 'Comment deleted successfully' });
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
    parentId: comment.parentId || null,
    replyCount: comment.replyCount || 0,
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
