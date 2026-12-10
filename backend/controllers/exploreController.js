
const Post = require('../models/Post');
const User = require('../models/User');
const Follow = require('../models/Follow');

// GET /api/explore/trending
const getTrendingPosts = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

    const candidateLimit = Math.min(Math.max(limit * 3, 40), 80);

    const posts = await Post.find({ isRemoved: { $ne: true } })
      .select('imageUrl caption likes commentCount createdAt authorId')
      .sort({ createdAt: -1 })
      .limit(candidateLimit)
      .populate({
        path: 'authorId',
        select: 'profile.firstName profile.lastName profile.avatar',
      })
      .lean();

    const currentUserId = req.user._id || req.user.id;

    const trending = posts
      .sort((a, b) => {
        const scoreA = (a.likes?.length || 0) * 2 +
          Math.max(0, 24 - (Date.now() - new Date(a.createdAt).getTime()) / 3600000);
        const scoreB = (b.likes?.length || 0) * 2 +
          Math.max(0, 24 - (Date.now() - new Date(b.createdAt).getTime()) / 3600000);
        return scoreB - scoreA;
      })
      .slice(0, limit)
      .map((post) => {
        const author = post.authorId;
        const likes = post.likes || [];

        return {
          _id: post._id,
          imageUrl: post.imageUrl,
          caption: post.caption,
          likeCount: likes.length,
          commentCount: post.commentCount || 0,
          likedByMe: likes.some(
            (id) => id.toString() === currentUserId.toString()
          ),
          createdAt: post.createdAt,
          author: {
            id: author?._id,
            name: author
              ? `${author.profile?.firstName || ''} ${author.profile?.lastName || ''}`.trim() || 'User'
              : 'Unknown',
            profilePhotoUrl: author?.profile?.avatar || '',
          },
        };
      });

    res.status(200).json({ success: true, posts: trending });
  } catch (error) {
    console.error('getTrendingPosts error:', error.message);
    res.status(500).json({ message: 'Failed to fetch trending posts' });
  }
};

// GET /api/explore/users
const getSuggestedUsers = async (req, res) => {
  try {
    const currentUserId = req.user._id || req.user.id;
    const { search = '' } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

    const query = {
      _id: { $ne: currentUserId },
    };

    if (search.trim()) {
      query.$or = [
        { 'profile.firstName': { $regex: search.trim(), $options: 'i' } },
        { 'profile.lastName': { $regex: search.trim(), $options: 'i' } },
      ];
    }

    const users = await User.find(query)
      .select('profile.firstName profile.lastName profile.avatar profile.bio createdAt')
      .limit(50)
      .lean();

    const userIds = users.map((user) => user._id);

    const followCounts = await Follow.aggregate([
      { $match: { followingId: { $in: userIds } } },
      { $group: { _id: '$followingId', count: { $sum: 1 } } },
    ]);

    const following = await Follow.find({
      followerId: currentUserId,
      followingId: { $in: userIds },
    }).select('followingId');

    const countMap = new Map(
      followCounts.map((item) => [item._id.toString(), item.count])
    );

    const followingSet = new Set(
      following.map((item) => item.followingId.toString())
    );

    const suggestions = users
      .map((user) => ({
        id: user._id,
        name: `${user.profile?.firstName || ''} ${user.profile?.lastName || ''}`.trim() || 'User',
        avatar: user.profile?.avatar || '',
        bio: user.profile?.bio || '',
        followersCount: countMap.get(user._id.toString()) || 0,
        isFollowing: followingSet.has(user._id.toString()),
      }))
      .sort((a, b) => b.followersCount - a.followersCount)
      .slice(0, limit);

    res.status(200).json({
      success: true,
      users: suggestions,
    });
  } catch (error) {
    console.error('getSuggestedUsers error:', error.message);
    res.status(500).json({ message: 'Failed to fetch suggested users' });
  }
};

module.exports = {
  getTrendingPosts,
  getSuggestedUsers,
};
