
const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/verifyToken');
const {
  getTrendingPosts,
  getSuggestedUsers,
} = require('../controllers/exploreController');

router.use(verifyToken);

router.get('/trending', getTrendingPosts);
router.get('/users', getSuggestedUsers);

module.exports = router;
