const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');

const AUTH_CACHE_TTL_MS = 15 * 1000;
const AUTH_CACHE_MAX_SIZE = 500;
const userCache = new Map();

function normalizeUser(user) {
  if (!user) return null;
  if (!user.id && user._id) {
    return { ...user, id: user._id.toString() };
  }
  return user;
}

const invalidateUserCache = (userId) => {
  if (!userId) return;
  userCache.delete(userId.toString());
};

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
    const cacheKey = decoded?.id ? decoded.id.toString() : '';
    const canUseCache = mongoose.connection.readyState === 1 && cacheKey;

    let user = null;
    if (canUseCache) {
      const cached = userCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        user = cached.user;
      } else if (cached) {
        userCache.delete(cacheKey);
      }
    }

    if (!user) {
      // Attach user to request (without password)
      const fetched = await User.findById(decoded.id, '-passwordHash', { lean: true });
      user = normalizeUser(fetched);

      if (canUseCache && user) {
        if (userCache.size >= AUTH_CACHE_MAX_SIZE) {
          userCache.clear();
        }
        userCache.set(cacheKey, {
          user,
          expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
        });
      }
    }

    req.user = user;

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
    if (req.user.isEmailVerified === false) {
      return res.status(403).json({
        message: 'Please verify your email address before accessing this resource.',
      });
    }

    next();
  } catch (error) {
    console.error('Token verification failed:', error.message);
    return res.status(401).json({ message: 'Not authorized, token invalid' });
  }
};

verifyToken.invalidateUserCache = invalidateUserCache;

module.exports = verifyToken;
