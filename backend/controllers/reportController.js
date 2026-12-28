
const mongoose = require('mongoose');
const Report = require('../models/Report');
const Post = require('../models/Post');

// Submit a report for a post
const createReport = async (req, res) => {
  try {
    const { postId, reason, details = '' } = req.body || {};
    if (!Report.schema.path('reason').enumValues.includes(reason) ||
        typeof details !== 'string' || details.length > 300) {
      return res.status(400).json({ message: 'Choose a valid reason and enter at most 300 characters.' });
    }

    // Check required fields
    if (!postId || !reason) {
      return res.status(400).json({
        message: 'Post ID and report reason are required',
      });
    }

    // Validate post ID
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({
        message: 'Invalid post ID',
      });
    }

    // Check whether the post exists and is not removed
    const post = await Post.findOne(
      {
        _id: postId,
        authorId: req.visibility.people,
        isRemoved: { $ne: true },
      },
      'authorId',
      { lean: true }
    );

    if (!post) {
      return res.status(404).json({
        message: 'Post not found',
      });
    }

    // Prevent users from reporting their own posts
    if (post.authorId.toString() === req.user._id.toString()) {
      return res.status(400).json({
        message: 'You cannot report your own post',
      });
    }

    // Create the report
    const report = await Report.create({
      postId,
      reportedBy: req.user._id,
      reason,
      details,
    });

    return res.status(201).json({
      message: 'Post reported successfully',
      report,
    });
  } catch (error) {
    // Handle duplicate reports
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'You have already reported this post',
      });
    }

    console.error('createReport error:', error.message);

    return res.status(500).json({
      message: 'Server error while submitting report',
    });
  }
};

module.exports = {
  createReport,
};
