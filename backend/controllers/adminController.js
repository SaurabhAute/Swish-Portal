
const mongoose = require('mongoose');

const Report = require('../models/Report');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
const User = require('../models/User');
const verifyToken = require('../middleware/verifyToken');

// 1. Get all reports
const getReports = async (req, res) => {
  try {
    const { status } = req.query;

    const filter = {};

    if (status) {
      const allowedStatuses = [
        'pending',
        'reviewed',
        'resolved',
        'dismissed',
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          message: 'Invalid report status',
        });
      }

      filter.status = status;
    }

    const reports = await Report.find(filter)
      .populate({
        path: 'postId',
        select: 'caption imageUrl isRemoved authorId',
        populate: {
          path: 'authorId',
          select: 'email profile.firstName profile.lastName',
        },
      })
      .populate(
        'reportedBy',
        'email profile.firstName profile.lastName'
      )
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.status(200).json({
      count: reports.length,
      reports,
    });
  } catch (error) {
    console.error('getReports error:', error.message);

    return res.status(500).json({
      message: 'Server error while fetching reports',
    });
  }
};

// 2. Remove a post (soft removal)
const removePost = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid post ID',
      });
    }

    const post = await Post.findById(id);

    if (!post) {
      return res.status(404).json({
        message: 'Post not found',
      });
    }

    if (post.isRemoved) {
      return res.status(400).json({
        message: 'Post has already been removed',
      });
    }

    // Hide the post and its comments in parallel instead of permanently deleting.
    post.isRemoved = true;
    await Promise.all([
      post.save(),
      Comment.updateMany(
        { postId: id },
        { $set: { isRemoved: true } }
      ),
    ]);

    return res.status(200).json({
      message: 'Post removed successfully by admin',
    });
  } catch (error) {
    console.error('removePost error:', error.message);

    return res.status(500).json({
      message: 'Server error while removing post',
    });
  }
};

// 3. Update a report's status
const updateReportStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid report ID',
      });
    }

    const allowedStatuses = [
      'reviewed',
      'resolved',
      'dismissed',
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: 'Invalid status. Use reviewed, resolved, or dismissed.',
      });
    }

    const report = await Report.findByIdAndUpdate(
      id,
      { status },
      { returnDocument: 'after', runValidators: true }
    );

    if (!report) {
      return res.status(404).json({
        message: 'Report not found',
      });
    }

    return res.status(200).json({
      message: 'Report status updated successfully',
      report,
    });
  } catch (error) {
    console.error('updateReportStatus error:', error.message);

    return res.status(500).json({
      message: 'Server error while updating report',
    });
  }
};

// 4. Get admin dashboard statistics
const getDashboardStats = async (req, res) => {
  try {
    const [
      totalUsers,
      totalPosts,
      removedPosts,
      pendingReports,
      totalReports,
    ] = await Promise.all([
      User.countDocuments(),
      Post.countDocuments({ isRemoved: { $ne: true } }),
      Post.countDocuments({ isRemoved: true }),
      Report.countDocuments({ status: 'pending' }),
      Report.countDocuments(),
    ]);

    return res.status(200).json({
      stats: {
        totalUsers,
        totalPosts,
        removedPosts,
        pendingReports,
        totalReports,
      },
    });
  } catch (error) {
    console.error('getDashboardStats error:', error.message);

    return res.status(500).json({
      message: 'Server error while fetching dashboard statistics',
    });
  }
};

     // 5. Get all users for admin management
const getAllUsers = async (req, res) => {
  try {
    const { search, page = 1, limit = 20 } = req.query;

    const query = {};

    if (search) {
      query.$or = [
        { email: { $regex: search, $options: 'i' } },
        { 'profile.firstName': { $regex: search, $options: 'i' } },
        { 'profile.lastName': { $regex: search, $options: 'i' } },
      ];
    }

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(
      100,
      Math.max(1, parseInt(limit, 10) || 20)
    );

    const [users, total] = await Promise.all([
      User.find(query)
        .select('-passwordHash -resetPasswordToken -resetPasswordExpire')
        .sort({ createdAt: -1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit),
      User.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      count: users.length,
      total,
      page: parsedPage,
      pages: Math.ceil(total / parsedLimit),
      users,
    });
  } catch (error) {
    console.error('admin getAllUsers error:', error.message);

    return res.status(500).json({
      message: 'Server error while fetching users',
    });
  }
};

    // 6. Disable or reactivate a user account
const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isDisabled } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid user ID',
      });
    }

    if (typeof isDisabled !== 'boolean') {
      return res.status(400).json({
        message: 'isDisabled must be true or false',
      });
    }

    // Prevent an admin from disabling their own account.
    if (id === req.user._id.toString()) {
      return res.status(400).json({
        message: 'You cannot disable your own account',
      });
    }

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({
        message: 'User not found',
      });
    }

    // Prevent disabling another admin account.
    if (user.role === 'admin') {
      return res.status(403).json({
        message: 'Admin accounts cannot be disabled through this action',
      });
    }

    user.isDisabled = isDisabled;
    await user.save();
    verifyToken.invalidateUserCache(user._id);

    return res.status(200).json({
      success: true,
      message: isDisabled
        ? 'User account disabled successfully'
        : 'User account reactivated successfully',
      user: {
        _id: user._id,
        email: user.email,
        role: user.role,
        isDisabled: user.isDisabled,
        profile: user.profile,
      },
    });
  } catch (error) {
    console.error('updateUserStatus error:', error.message);

    return res.status(500).json({
      message: 'Server error while updating user status',
    });
  }
};

module.exports = {
  getReports,
  removePost,
  updateReportStatus,
  getDashboardStats,
  getAllUsers,
  updateUserStatus,
};
