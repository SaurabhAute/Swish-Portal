
const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/verifyToken');
const requireRole = require('../middleware/requireRole');

const {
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
} = require('../controllers/adminController');

// All admin routes require authentication and admin role.
router.use(verifyToken);
router.use(requireRole('admin'));

const { publish } = require('../controllers/announcementController');
router.post('/announcements', publish);
router.route('/announcements/:id').patch(publish).delete(publish);

// Get dashboard statistics
router.get('/stats', getDashboardStats);

// Get all reports (optional filter: ?status=pending)
router.get('/reports', getReports);

// Remove a post
router.patch('/posts/:id/remove', removePost);
router.patch('/posts/:id/restore', restorePost);
router.get('/posts/removed', getRemovedPosts);

// Update report status
router.patch('/reports/:id/status', updateReportStatus);

const { manageMember } = require('../controllers/safetyController');
router.route('/users/:id/suspension').put(manageMember).delete(manageMember);
router.put('/users/:id/role', manageMember);

// Admin user management
router.get('/users', getAllUsers);
router.patch('/users/:id/status', updateUserStatus);

// Campus verification management
router.get('/campus-settings', getCampusSettings);
router.put('/campus-settings', updateCampusSettings);
router.get('/invite-codes', getInviteCodes);
router.post('/invite-codes', createInviteCode);
router.patch('/invite-codes/:id/revoke', revokeInviteCode);

module.exports = router;
