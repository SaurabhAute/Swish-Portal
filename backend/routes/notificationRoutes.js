const express = require('express');
const router = express.Router();
const verifyToken = require('../middleware/verifyToken');
const {
  getNotifications,
  markAsRead,
  markAllAsRead,
} = require('../controllers/notificationController');

// All notification routes require authentication
router.use(verifyToken);

// GET /api/notifications — fetch authenticated user's notifications
router.get('/', getNotifications);

// PATCH /api/notifications/read-all — mark all unread notifications as read
router.patch('/read-all', markAllAsRead);

// PATCH /api/notifications/:id/read — mark a specific notification as read
router.patch('/:id/read', markAsRead);

module.exports = router;
