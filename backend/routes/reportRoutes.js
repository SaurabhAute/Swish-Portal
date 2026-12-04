
const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/verifyToken');
const { createReport } = require('../controllers/reportController');

// All report routes require authentication
router.use(verifyToken);

// Submit a report
router.post('/', createReport);

module.exports = router;
