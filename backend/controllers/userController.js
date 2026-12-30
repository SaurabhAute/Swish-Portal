const { fields, publicUser, nameFilter, userLimit } = require('../utils/publicUser');
const mongoose = require('mongoose');
const User = require('../models/User');
const Follow = require('../models/Follow');

// @desc    Get current user profile
// @route   GET /api/users/profile, GET /api/users/me
// @access  Private
const getUserProfile = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const user = await User.findById(userId);
    if (!user || req.visibility?.excludes(user._id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [followersCount, followingCount] = await Promise.all([
      Follow.countDocuments({ followingId: user._id, ...(req.visibility && { followerId: req.visibility.people }) }),
      Follow.countDocuments({ followerId: user._id, ...(req.visibility && { followingId: req.visibility.people }) }),
    ]);

    const userObj = user.toJSON();
    userObj.followersCount = followersCount;
    userObj.followingCount = followingCount;

    res.status(200).json({ success: true, user: userObj });
  } catch (error) {
    console.error('getUserProfile error:', error.message);
    res.status(500).json({ message: 'Server error while fetching profile' });
  }
};

// @desc    Update current user profile (bio, photo, basic info) - FR-02
// @route   PUT /api/users/profile, PUT /api/users/me
// @access  Private
const updateUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || req.visibility?.excludes(user._id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { firstName, lastName, bio, phone } = req.body;
    let { avatar } = req.body;

    // Validate bio length
    if (bio && bio.length > 500) {
      return res.status(400).json({ message: 'Bio cannot exceed 500 characters' });
    }

    if (avatar !== undefined && avatar !== '' && avatar !== user.profile?.avatar) {
      const match = typeof avatar === 'string' && /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(avatar);
      if (!match) return res.status(400).json({ message: 'Only JPEG, PNG, WebP, and GIF files are allowed.' });
      const input = Buffer.from(match[2], 'base64');
      if (input.length > 2 * 1024 * 1024) return res.status(400).json({ message: 'Maximum avatar size is 2 MB.' });
      try {
        const output = await require('../utils/images').normalize(input, match[1], true);
        avatar = 'data:image/webp;base64,' + output.toString('base64');
      } catch {
        return res.status(400).json({ message: 'Choose a valid still image matching its file type.' });
      }
    }

    // Update profile fields if provided
    if (user.profile) {
      if (firstName !== undefined) user.profile.firstName = firstName.trim();
      if (lastName !== undefined) user.profile.lastName = lastName.trim();
      if (bio !== undefined) user.profile.bio = bio.trim();
      if (avatar !== undefined) user.profile.avatar = avatar;
      if (phone !== undefined) user.profile.phone = phone.trim();
    } else {
      user.profile = {
        firstName: firstName ? firstName.trim() : '',
        lastName: lastName ? lastName.trim() : '',
        bio: bio ? bio.trim() : '',
        avatar: avatar || '',
        phone: phone ? phone.trim() : '',
      };
    }

    const updatedUser = await user.save();

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: updatedUser,
    });
  } catch (error) {
    console.error('updateUserProfile error:', error.message);
    res.status(500).json({ message: 'Server error while updating profile' });
  }
};

// @desc    Delete current user account / profile
// @route   DELETE /api/users/profile
// @access  Private
const deleteUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || req.visibility?.excludes(user._id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Fail closed if a delete is interrupted. A marker contains no profile or credentials.
    const DeletedMember = require('../models/DeletedMember');
    await DeletedMember.updateOne({ _id: user._id }, { $setOnInsert: { _id: user._id } }, { upsert: true });
    try {
      await User.findByIdAndDelete(req.user.id);
    } catch (error) {
      if (await User.exists({ _id: user._id })) await DeletedMember.deleteOne({ _id: user._id });
      throw error;
    }

    res.status(200).json({
      success: true,
      message: 'User account and profile deleted successfully',
    });
  } catch (error) {
    console.error('deleteUserProfile error:', error.message);
    res.status(500).json({ message: 'Server error while deleting account' });
  }
};

// @desc    Get user by ID (Public profile)
// @route   GET /api/users/:id
// @access  Private (or Public)
const getUserById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const user = await User.findById(req.params.id).select('-resetPasswordToken -resetPasswordExpire');
    if (!user || req.visibility?.excludes(user._id)) {
      return res.status(404).json({ message: 'User not found' });
    }

    const currentUserId = req.user ? (req.user._id || req.user.id) : null;
    const currentUserIdStr = currentUserId ? currentUserId.toString() : null;
    const isOwn = Boolean(currentUserIdStr && currentUserIdStr === user._id.toString());

    const [followersCount, followingCount, isFollowingDoc] = await Promise.all([
      Follow.countDocuments({ followingId: user._id, ...(req.visibility && { followerId: req.visibility.people }) }),
      Follow.countDocuments({ followerId: user._id, ...(req.visibility && { followingId: req.visibility.people }) }),
      currentUserId && !isOwn
        ? Follow.findOne({ followerId: currentUserId, followingId: user._id })
        : null,
    ]);

    const userObj = isOwn ? user.toJSON() : publicUser(user);
    userObj.followersCount = followersCount;
    userObj.followingCount = followingCount;

    if (!isOwn) {
      userObj.isFollowing = Boolean(isFollowingDoc);
    }

    res.status(200).json({
      success: true,
      user: userObj,
    });
  } catch (error) {
    console.error('getUserById error:', error.message);
    if (error.kind === 'ObjectId') {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(500).json({ message: 'Server error while fetching user' });
  }
};

// @desc    Get all users (with search and pagination support for discovery/admin)
// @route   GET /api/users
// @access  Private
const getAllUsers = async (req, res) => {
  try {
    const { search, limit = 20, page = 1 } = req.query;
    const query = { _id: req.visibility.people, ...nameFilter(search) };

    const parsedLimit = userLimit(limit);
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const users = await User.find(query).select(fields)
      .limit(parsedLimit)
      .skip(skip)
      .sort({ createdAt: -1 });

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      count: users.length,
      total,
      page: parsedPage,
      pages: Math.ceil(total / parsedLimit),
      users: users.map(publicUser),
    });
  } catch (error) {
    console.error('getAllUsers error:', error.message);
    res.status(500).json({ message: 'Server error while fetching users' });
  }
};

module.exports = {
  getUserProfile,
  updateUserProfile,
  deleteUserProfile,
  getUserById,
  getAllUsers,
};
