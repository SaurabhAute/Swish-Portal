const { fields, summary } = require('../utils/publicUser');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');

/**
 * Create a notification safely without breaking caller engagement flows.
 * Skips self-notifications and skips unmocked DB writes when Mongoose is disconnected (e.g. unit tests).
 */
const createNotification = async ({ recipient, sender, type, post = null, comment = null }) => {
  try {
    if (!recipient || !sender || !type) return null;

    if (recipient.toString() === sender.toString()) {
      return null;
    }

    const isMocked = Notification.create !== mongoose.Model.create;
    if (mongoose.connection.readyState !== 1 && !isMocked) {
      return null;
    }

    if (mongoose.connection.readyState === 1 && await require('../models/Preference').exists({
      $or: [{ owner: recipient, target: sender }, { owner: sender, target: recipient, kind: 'block' }],
    })) return null;
    return await Notification.create({
      recipient,
      sender,
      type,
      post,
      comment,
    });
  } catch (error) {
    console.error('createNotification error:', error.message);
    return null;
  }
};

function formatSenderSummary(sender) {
  return sender?._id ? summary(sender) : { id: sender || null, name: 'Someone', profilePhotoUrl: '' };
}

function buildNotificationMessage(senderName, type) {
  switch (type) {
    case 'like':
      return `${senderName} liked your post`;
    case 'reply':
      return senderName + ' replied to your comment';
    case 'comment':
      return `${senderName} commented on your post`;
    case 'follow':
      return `${senderName} started following you`;
    default:
      return `${senderName} interacted with you`;
  }
}

function formatNotification(notification) {
  const senderSummary = formatSenderSummary(notification.sender);
  const postObj = notification.post;
  const isPostPopulated = postObj && typeof postObj === 'object' && postObj._id;

  return {
    _id: notification._id,
    type: notification.type,
    message: buildNotificationMessage(senderSummary.name, notification.type),
    isRead: Boolean(notification.isRead),
    createdAt: notification.createdAt,
    sender: senderSummary,
    post: isPostPopulated
      ? {
          id: postObj._id,
          caption: postObj.isRemoved ? '' : (postObj.caption || ''),
          imageUrl: postObj.isRemoved ? '' : (postObj.imageUrl || ''),
          isRemoved: Boolean(postObj.isRemoved),
        }
      : postObj
        ? { id: postObj, caption: '', imageUrl: '', isRemoved: false }
        : null,
    commentId: notification.comment || null,
    parentId: notification.thread?.parentId || null,
  };
}

// @desc    Get authenticated user's notifications
// @route   GET /api/notifications
// @access  Private
const getNotifications = async (req, res) => {
  try {
    const currentUserId = req.user._id || req.user.id;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const skip = (page - 1) * limit;

    if (req.visibility) {
      // Filter destinations before pagination and counts, including a reply's parent.
      const join = (from, localField, as) => [
        { $lookup: { from, localField, foreignField: '_id', as } },
        { $unwind: { path: '$' + as, preserveNullAndEmptyArrays: true } },
      ];
      const available = (key, ref) => ({ $match: { $or: [
        { [ref]: null },
        { [key + '._id']: { $exists: true }, [key + '.isRemoved']: { $ne: true },
          [key + '.authorId']: req.visibility.feed },
      ] } });
      const [pageData] = await Notification.aggregate([
        { $match: { recipient: currentUserId, sender: req.visibility.feed } },
        { $sort: { createdAt: -1, _id: -1 } },
        ...join('posts','post','destination'), available('destination','post'),
        ...join('comments','comment','thread'), available('thread','comment'),
        ...join('comments','thread.parentId','parent'), available('parent','thread.parentId'),
        { $facet: {
          rows: [{ $skip: skip }, { $limit: limit }, { $project: {
            type: 1, sender: 1, post: '$destination', comment: 1, 'thread.parentId': 1, createdAt: 1, isRead: 1,
          } }],
          counts: [{ $group: { _id: null, total: { $sum: 1 }, unread: { $sum: { $cond: ['$isRead', 0, 1] } } } }],
        } },
      ]);
      const { total = 0, unread = 0 } = pageData.counts[0] || {};
      await Notification.populate(pageData.rows, { path: 'sender', select: fields });
      return res.json({ notifications: pageData.rows.map(formatNotification), total, unreadCount: unread,
        page, pages: Math.ceil(total / limit) || 1, hasMore: skip + pageData.rows.length < total });
    }
    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find({ ...(req.visibility && { sender: req.visibility.feed }), recipient: currentUserId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'sender',
          select: fields,
        })
        .populate({
          path: 'post',
          select: 'caption imageUrl isRemoved',
        })
        .lean(),
      Notification.countDocuments({ ...(req.visibility && { sender: req.visibility.feed }), recipient: currentUserId }),
      Notification.countDocuments({ ...(req.visibility && { sender: req.visibility.feed }), recipient: currentUserId, isRead: false }),
    ]);

    res.status(200).json({
      notifications: notifications.map(formatNotification),
      unreadCount,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      hasMore: skip + notifications.length < total,
    });
  } catch (error) {
    console.error('getNotifications error:', error.message);
    res.status(500).json({ message: 'Server error while fetching notifications' });
  }
};

// @desc    Mark a single notification as read (recipient only)
// @route   PATCH /api/notifications/:id/read
// @access  Private
const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid notification ID' });
    }

    const notification = await Notification.findById(id);
    if (!notification || req.visibility?.quiet.some(id => String(id) === String(notification.sender))) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    const currentUserId = (req.user._id || req.user.id).toString();
    const recipientId = notification.recipient?._id
      ? notification.recipient._id.toString()
      : notification.recipient.toString();

    if (recipientId !== currentUserId) {
      return res.status(403).json({ message: 'You can only modify your own notifications' });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      await notification.save();
    }

    res.status(200).json({
      message: 'Notification marked as read',
      notification: {
        _id: notification._id,
        isRead: notification.isRead,
      },
    });
  } catch (error) {
    console.error('markAsRead error:', error.message);
    res.status(500).json({ message: 'Server error while updating notification' });
  }
};

// @desc    Mark all notifications as read for current user
// @route   PATCH /api/notifications/read-all
// @access  Private
const markAllAsRead = async (req, res) => {
  try {
    const currentUserId = req.user._id || req.user.id;
    const result = await Notification.updateMany(
      { ...(req.visibility && { sender: req.visibility.feed }), recipient: currentUserId, isRead: false },
      { $set: { isRead: true } }
    );

    res.status(200).json({
      message: 'All notifications marked as read',
      modifiedCount: result?.modifiedCount || 0,
    });
  } catch (error) {
    console.error('markAllAsRead error:', error.message);
    res.status(500).json({ message: 'Server error while marking notifications as read' });
  }
};

module.exports = {
  createNotification,
  getNotifications,
  markAsRead,
  markAllAsRead,
};
