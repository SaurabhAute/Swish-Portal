const { fields, publicUser, nameFilter, userLimit } = require('../utils/publicUser');

const mongoose = require('mongoose');

const Report = require('../models/Report');
const Post = require('../models/Post');
const User = require('../models/User');
const CampusSettings = require('../models/CampusSettings');
const InviteCode = require('../models/InviteCode');
const {
  normalizeDomain,
  isValidDomain,
  getEffectiveAllowlist,
  generateInviteCodeString,
  maskInviteCode,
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

// Comment routes check the parent post, preserving individual moderation decisions.
const changeRemoval = removing => async (req, res) => {
  try {
    const { id } = req.params;
    const { removalReason, reason, note } = req.body || {};
    const text = removing ? (removalReason ?? reason) : note;
    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }
    if (text !== undefined && (typeof text !== 'string' || text.length > 300)) {
      return res.status(400).json({ message: 'Enter at most 300 characters' });
    }

    const update = removing ? {
      $set: { isRemoved: true, removedAt: new Date(), removedBy: req.user.id, removalReason: text?.trim() || '' },
      $unset: { restoreNote: 1 },
    } : {
      $set: { isRemoved: false, restoreNote: text?.trim() || '' },
      $unset: { removedAt: 1, removedBy: 1, removalReason: 1 },
    };
    const result = await Post.updateOne(
      { _id: id, isRemoved: removing ? { $ne: true } : true }, update
    );
    if (!result.matchedCount) {
      if (!await Post.exists({ _id: id })) return res.status(404).json({ message: 'Post not found' });
      return res.status(400).json({ message: removing ? 'Post already removed' : 'Post is not removed' });
    }
    return res.json({ message: removing ? 'Post removed successfully' : 'Post restored successfully' });
  } catch (error) {
    console.error('Post moderation error:', error.message);
    return res.status(500).json({ message: 'Unable to update post' });
  }
};

const removePost = changeRemoval(true);
const restorePost = changeRemoval(false);

const getRemovedPosts = async (req, res) => {
  try {
    const page = Number(req.query.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1) {
      return res.status(400).json({ message: 'Invalid page' });
    }
    const posts = await Post.find({ isRemoved: true })
      .select('imageUrl caption removedAt removalReason')
      .sort({ removedAt: -1, _id: -1 }).skip((page - 1) * 20).limit(21).lean();
    res.json({ posts: posts.slice(0, 20), hasMore: posts.length > 20 });
  } catch (error) {
    console.error('getRemovedPosts error:', error.message);
    res.status(500).json({ message: 'Unable to load removed posts' });
  }
};

// 3. Update a report's status
const updateReportStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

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
        .select(fields + ' isDisabled suspension')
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
      users: users.map(user => ({ ...publicUser(user), role: user.role, suspension: user.suspension?.until > new Date() ? user.suspension : null, isDisabled: user.isDisabled })),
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
    const { isDisabled } = req.body || {};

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

    return res.status(200).json({
      success: true,
      message: isDisabled
        ? 'User account disabled successfully'
        : 'User account reactivated successfully',
      user: {
        ...publicUser(user),
        isDisabled: user.isDisabled,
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
    const { allowedDomains, source } = await getEffectiveAllowlist();
    return res.status(200).json({
      success: true,
      allowedDomains,
      source,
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

    if (!Array.isArray(allowedDomains) || allowedDomains.some((d) => typeof d !== 'string' || !normalizeDomain(d))) {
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
      source: 'database',
    });
  } catch (error) {
    console.error('updateCampusSettings error:', error.message);
    return res.status(500).json({
      message: 'Server error while updating campus settings',
    });
  }
};

// 9. List invite codes (masked; never exposes raw codes in list payloads)
const getInviteCodes = async (req, res) => {
  try {
    const rows = await InviteCode.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const inviteCodes = rows.map((row) => ({
      _id: row._id,
      codePreview: maskInviteCode(row.code),
      allowedEmail: row.allowedEmail || null,
      note: row.note || '',
      maxUses: row.maxUses,
      usedCount: row.usedCount,
      isActive: row.isActive,
      expiresAt: row.expiresAt || null,
      createdAt: row.createdAt,
      isLegacy: !row.allowedEmail && !row.expiresAt,
    }));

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

// 10. Create an invite code (defaults: single-use, 48-hour expiry)
const createInviteCode = async (req, res) => {
  try {
    const {
      code,
      maxUses = 1,
      expiresAt,
      expiresInHours = 48,
      allowedEmail,
      note = '',
    } = req.body || {};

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
    if (!Number.isInteger(parsedMaxUses) || parsedMaxUses < 1 || parsedMaxUses > 100) {
      return res.status(400).json({
        message: 'maxUses must be an integer between 1 and 100',
      });
    }

    let normalizedAllowedEmail = null;
    if (typeof allowedEmail === 'string' && allowedEmail.trim()) {
      normalizedAllowedEmail = allowedEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedAllowedEmail)) {
        return res.status(400).json({
          message: 'Please enter a valid recipient email address',
        });
      }
    }

    const trimmedNote = typeof note === 'string' ? note.trim() : '';
    if (trimmedNote.length > 200) {
      return res.status(400).json({
        message: 'Note must not exceed 200 characters',
      });
    }

    let parsedExpiresAt;
    if (expiresAt !== undefined && expiresAt !== null && expiresAt !== '') {
      parsedExpiresAt = new Date(expiresAt);
      if (Number.isNaN(parsedExpiresAt.getTime()) || parsedExpiresAt <= new Date()) {
        return res.status(400).json({
          message: 'expiresAt must be a valid future date',
        });
      }
    } else {
      const hours = Number(expiresInHours);
      if (!Number.isFinite(hours) || hours < 1 || hours > 24 * 30) {
        return res.status(400).json({
          message: 'expiresInHours must be between 1 and 720 hours',
        });
      }
      parsedExpiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
    }

    const existing = await InviteCode.findOne({ code: normalizedCode });
    if (existing) {
      return res.status(400).json({
        message: 'An invite code with that value already exists',
      });
    }

    const created = await InviteCode.create({
      code: normalizedCode,
      allowedEmail: normalizedAllowedEmail,
      note: trimmedNote,
      maxUses: parsedMaxUses,
      expiresAt: parsedExpiresAt,
      createdBy: req.user._id || req.user.id,
    });

    return res.status(201).json({
      success: true,
      message: 'Invite code created successfully',
      inviteCode: {
        _id: created._id,
        code: created.code,
        codePreview: maskInviteCode(created.code),
        allowedEmail: created.allowedEmail,
        note: created.note,
        maxUses: created.maxUses,
        usedCount: created.usedCount,
        isActive: created.isActive,
        expiresAt: created.expiresAt,
        createdAt: created.createdAt,
      },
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
  restorePost,
  getRemovedPosts,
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
