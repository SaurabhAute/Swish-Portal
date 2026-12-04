
const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/verifyToken');
const requireRole = require('../middleware/requireRole');

const {
  getReports,
  removePost,
  updateReportStatus,
  getDashboardStats,
  getAllUsers,
  updateUserStatus,
} = require('../controllers/adminController');

// All admin routes require authentication and admin role.
router.use(verifyToken);
router.use(requireRole('admin'));

// Get dashboard statistics
router.get('/stats', getDashboardStats);

// Get all reports (optional filter: ?status=pending)
router.get('/reports', getReports);

// Remove a post
router.patch('/posts/:id/remove', removePost);

// Update report status
router.patch('/reports/:id/status', updateReportStatus);

// Admin user management
router.get('/users', getAllUsers);
router.patch('/users/:id/status', updateUserStatus);

module.exports = router;
