const { fields, publicUser, nameFilter, userLimit } = require('../utils/publicUser');

const mongoose = require('mongoose');

const Report = require('../models/Report');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
const User = require('../models/User');
const CampusSettings = require('../models/CampusSettings');
const InviteCode = require('../models/InviteCode');
const verifyToken = require('../middleware/verifyToken');
const {
  normalizeDomain,
  isValidDomain,
  getAllowedDomains,
  generateInviteCodeString,
} = require('../utils/campusVerification');

// Earlier clients stored title-case labels and a description.
const reasonGroups = {
  spam: ['spam', 'Spam'],
  harassment: ['harassment', 'Harassment'],
  inappropriate: ['inappropriate', 'Inappropriate content'],
};

// 1. Get all reports
const getReports = async (req, res) => {
  try {
    const { status } = req.query;

    const filter = {};
    const { reason } = req.query;
    if (reason !== undefined) {
      if (!Report.schema.path('reason').enumValues.includes(reason)) {
        return res.status(400).json({ message: 'Invalid report reason' });
      }
      filter.reason = reason === 'other'
        ? { $nin: Object.values(reasonGroups).flat() }
        : { $in: reasonGroups[reason] };
    }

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
          select: fields,
        },
      })
      .populate(
        'reportedBy',
        fields
      )
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.status(200).json({
      count: reports.length,
      reports: reports.map(report => {
        report.reason = Object.keys(reasonGroups).find(key => reasonGroups[key].includes(report.reason)) || 'other';
        report.details = report.details ?? report.description ?? '';
        delete report.description;
        report.reportedBy = publicUser(report.reportedBy);
        if (report.postId) report.postId.authorId = publicUser(report.postId.authorId);
        return report;
      }),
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

    const query = nameFilter(search);

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = userLimit(limit);

    const [users, total] = await Promise.all([
      User.find(query)
        .select(fields + ' isDisabled')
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
      users: users.map(user => ({ ...publicUser(user), isDisabled: user.isDisabled })),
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
        name: publicUser(user).name,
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

// 7. Get campus verification settings (allowed email domains)
const getCampusSettings = async (req, res) => {
  try {
    const allowedDomains = await getAllowedDomains();
    return res.status(200).json({
      success: true,
      allowedDomains,
    });
  } catch (error) {
    console.error('getCampusSettings error:', error.message);
    return res.status(500).json({
      message: 'Server error while fetching campus settings',
    });
  }
};

// 8. Update allowed campus email domains
const updateCampusSettings = async (req, res) => {
  try {
    const { allowedDomains } = req.body;

    if (!Array.isArray(allowedDomains)) {
      return res.status(400).json({
        message: 'allowedDomains must be an array of domain strings',
      });
    }

    const normalized = [...new Set(allowedDomains.map(normalizeDomain).filter(Boolean))];
    const invalid = normalized.filter((d) => !isValidDomain(d));
    if (invalid.length > 0) {
      return res.status(400).json({
        message: `Invalid email domain(s): ${invalid.join(', ')}`,
      });
    }

    const settings = await CampusSettings.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          allowedDomains: normalized,
          updatedBy: req.user._id || req.user.id,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Campus allowed domains updated successfully',
      allowedDomains: settings.allowedDomains,
    });
  } catch (error) {
    console.error('updateCampusSettings error:', error.message);
    return res.status(500).json({
      message: 'Server error while updating campus settings',
    });
  }
};

// 9. List invite codes
const getInviteCodes = async (req, res) => {
  try {
    const inviteCodes = await InviteCode.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.status(200).json({
      success: true,
      count: inviteCodes.length,
      inviteCodes,
    });
  } catch (error) {
    console.error('getInviteCodes error:', error.message);
    return res.status(500).json({
      message: 'Server error while fetching invite codes',
    });
  }
};

// 10. Create an invite code
const createInviteCode = async (req, res) => {
  try {
    const { code, maxUses = 1, expiresAt = null } = req.body;

    const normalizedCode =
      typeof code === 'string' && code.trim()
        ? code.trim().toUpperCase()
        : generateInviteCodeString();

    if (!/^[A-Z0-9_-]{4,32}$/.test(normalizedCode)) {
      return res.status(400).json({
        message: 'Invite code must be 4-32 characters using letters, numbers, hyphens, or underscores',
      });
    }

    const parsedMaxUses = Number(maxUses);
    if (!Number.isInteger(parsedMaxUses) || parsedMaxUses < 1 || parsedMaxUses > 1000) {
      return res.status(400).json({
        message: 'maxUses must be an integer between 1 and 1000',
      });
    }

    let parsedExpiresAt = null;
    if (expiresAt) {
      parsedExpiresAt = new Date(expiresAt);
      if (Number.isNaN(parsedExpiresAt.getTime()) || parsedExpiresAt <= new Date()) {
        return res.status(400).json({
          message: 'expiresAt must be a valid future date',
        });
      }
    }

    const existing = await InviteCode.findOne({ code: normalizedCode });
    if (existing) {
      return res.status(400).json({
        message: 'An invite code with that value already exists',
      });
    }

    const inviteCode = await InviteCode.create({
      code: normalizedCode,
      maxUses: parsedMaxUses,
      expiresAt: parsedExpiresAt,
      createdBy: req.user._id || req.user.id,
    });

    return res.status(201).json({
      success: true,
      message: 'Invite code created successfully',
      inviteCode,
    });
  } catch (error) {
    console.error('createInviteCode error:', error.message);
    return res.status(500).json({
      message: 'Server error while creating invite code',
    });
  }
};

// 11. Revoke / deactivate an invite code
const revokeInviteCode = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: 'Invalid invite code ID',
      });
    }

    const inviteCode = await InviteCode.findByIdAndUpdate(
      id,
      { $set: { isActive: false } },
      { returnDocument: 'after' }
    );

    if (!inviteCode) {
      return res.status(404).json({
        message: 'Invite code not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Invite code revoked successfully',
      inviteCode,
    });
  } catch (error) {
    console.error('revokeInviteCode error:', error.message);
    return res.status(500).json({
      message: 'Server error while revoking invite code',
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
  getCampusSettings,
  updateCampusSettings,
  getInviteCodes,
  createInviteCode,
  revokeInviteCode,
};
