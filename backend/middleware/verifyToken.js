const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { visibility, suspensionMessage } = require('../utils/activeUsers');

// Verify JWT token and attach user to req.user
const verifyToken = async (req, res, next) => {
  try {
    let token;

    // Check for token in Authorization header (Bearer <token>)
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({ message: 'Not authorized, no token provided' });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id, '-passwordHash', { lean: true });
    req.user = user && { ...user, id: String(user._id || user.id) };

    if (!req.user) {
      return res.status(401).json({ message: 'Not authorized, user not found' });
    }

    // Prevent disabled users from accessing protected routes
    if (req.user.isDisabled) {
      return res.status(403).json({
        message: 'Your account has been disabled. Please contact the administrator.',
      });
    }

    // Prevent unverified accounts from accessing protected routes
    if (req.user.isEmailVerified !== true) {
      return res.status(403).json({
        message: 'Please verify your email address before accessing this resource.',
      });
    }

    const message = suspensionMessage(user);
    if (message) return res.status(403).json({ message });
    if (/^\/api\/(users|posts|comments|notifications|explore|reports|media)$/i.test(req.baseUrl)) {
      req.visibility = await visibility(user);
    }
    next();
  } catch (error) {
    console.error('Token verification failed:', error.message);
    return res.status(401).json({ message: 'Not authorized, token invalid' });
  }
};



module.exports = verifyToken;
