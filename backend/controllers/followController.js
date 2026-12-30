const { fields, summary } = require('../utils/publicUser');
const mongoose = require('mongoose');
const User = require('../models/User');
const Follow = require('../models/Follow');
const { createNotification } = require('./notificationController');

// @desc    Follow a user (idempotent)
// @route   POST /api/users/:id/follow
// @access  Private
const followUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const currentUserId = req.user._id || req.user.id;
    if (currentUserId.toString() === id.toString().toLowerCase()) {
      return res.status(400).json({ message: 'You cannot follow yourself' });
    }

    const targetUser = await User.findById(id);
    if (!targetUser || req.visibility?.excludes(id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Idempotent follow using unique compound index
    try {
      await Follow.create({
        followerId: currentUserId,
        followingId: id,
      });
    } catch (err) {
      // 11000 is duplicate key error in MongoDB (already following)
      if (err.code !== 11000) {
        throw err;
      }
    }

    const followersCount = await Follow.countDocuments({ followingId: id, ...(req.visibility && { followerId: req.visibility.people }) });
    const followingCount = await Follow.countDocuments({ followerId: currentUserId, ...(req.visibility && { followingId: req.visibility.people }) });

    await createNotification({ recipient: id, sender: currentUserId, type: 'follow' });

    res.status(200).json({
      success: true,
      message: 'User followed successfully',
      isFollowing: true,
      followersCount,
      followingCount,
    });
  } catch (error) {
    console.error('followUser error:', error.message);
    res.status(500).json({ message: 'Server error while following user' });
  }
};

// @desc    Unfollow a user (idempotent)
// @route   DELETE /api/users/:id/follow
// @access  Private
const unfollowUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const currentUserId = req.user._id || req.user.id;
    if (currentUserId.toString() === id.toString().toLowerCase()) {
      return res.status(400).json({ message: 'You cannot unfollow yourself' });
    }

    const targetUser = await User.findById(id);
    if (!targetUser || req.visibility?.excludes(id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Idempotent unfollow
    await Follow.findOneAndDelete({
      followerId: currentUserId,
      followingId: id,
    });

    const followersCount = await Follow.countDocuments({ followingId: id, ...(req.visibility && { followerId: req.visibility.people }) });
    const followingCount = await Follow.countDocuments({ followerId: currentUserId, ...(req.visibility && { followingId: req.visibility.people }) });

    res.status(200).json({
      success: true,
      message: 'User unfollowed successfully',
      isFollowing: false,
      followersCount,
      followingCount,
    });
  } catch (error) {
    console.error('unfollowUser error:', error.message);
    res.status(500).json({ message: 'Server error while unfollowing user' });
  }
};

// @desc    Get paginated followers of a user
// @route   GET /api/users/:id/followers
// @access  Private
const getFollowers = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const targetUser = await User.findById(id);
    if (!targetUser || req.visibility?.excludes(id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const skip = (page - 1) * limit;

    const follows = await Follow.find({ followingId: id, ...(req.visibility && { followerId: req.visibility.people }) })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'followerId',
        select: fields,
      });

    const total = await Follow.countDocuments({ followingId: id, ...(req.visibility && { followerId: req.visibility.people }) });

    const users = follows
      .filter((f) => f.followerId)
      .map((f) => {
        const u = f.followerId;
        return summary(u);
      });

    res.status(200).json({
      users,
      total,
      page,
      pages: Math.ceil(total / limit),
      hasMore: skip + follows.length < total,
    });
  } catch (error) {
    console.error('getFollowers error:', error.message);
    res.status(500).json({ message: 'Server error while fetching followers' });
  }
};

// @desc    Get paginated following of a user
// @route   GET /api/users/:id/following
// @access  Private
const getFollowing = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const targetUser = await User.findById(id);
    if (!targetUser || req.visibility?.excludes(id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const skip = (page - 1) * limit;

    const follows = await Follow.find({ followerId: id, ...(req.visibility && { followingId: req.visibility.people }) })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'followingId',
        select: fields,
      });

    const total = await Follow.countDocuments({ followerId: id, ...(req.visibility && { followingId: req.visibility.people }) });

    const users = follows
      .filter((f) => f.followingId)
      .map((f) => {
        const u = f.followingId;
        return summary(u);
      });

    res.status(200).json({
      users,
      total,
      page,
      pages: Math.ceil(total / limit),
      hasMore: skip + follows.length < total,
    });
  } catch (error) {
    console.error('getFollowing error:', error.message);
    res.status(500).json({ message: 'Server error while fetching following' });
  }
};

module.exports = {
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
};
