const express = require('express');
const router = express.Router();
const {
  register,
  verifyEmail,
  resendCode,
  login,
  googleLogin,
  respondLoginApproval,
  getLoginStatus,
  getMe,
  forgotPassword,
  resetPassword,
  changePassword,
} = require('../controllers/authController');
const verifyToken = require('../middleware/verifyToken');
const { createRateLimiter } = require('../middleware/rateLimiter');
const { verifyTurnstile } = require('../middleware/verifyTurnstile');

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'auth:login',
  message: 'Too many login attempts. Please try again in 15 minutes.',
});

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'auth:register',
  message: 'Too many registration attempts. Please try again in 15 minutes.',
});

const verifyEmailLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'auth:verify-email',
  message: 'Too many verification attempts. Please try again in 15 minutes.',
});

const resendCodeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'auth:resend-code',
  message: 'Too many code requests. Please try again in 15 minutes.',
});

const loginApprovalLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'auth:login-approval',
  message: 'Too many approval requests. Please try again in 15 minutes.',
});

const loginStatusLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  keyPrefix: 'auth:login-status',
  message: 'Too many status checks. Please try again in 15 minutes.',
});

const passwordResetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'auth:reset',
  message: 'Too many password reset attempts. Please try again in 15 minutes.',
});

// Public routes
router.post('/register', registerLimiter, verifyTurnstile, register);
router.post('/verify-email', verifyEmailLimiter, verifyEmail);
router.post('/resend-code', resendCodeLimiter, verifyTurnstile, resendCode);
router.post('/login', loginLimiter, verifyTurnstile, login);
router.post('/google', loginLimiter, googleLogin);
router.post('/login-approval', loginApprovalLimiter, respondLoginApproval);
router.post('/login-status', loginStatusLimiter, getLoginStatus);
router.post('/forgot-password', passwordResetLimiter, verifyTurnstile, forgotPassword);
router.post('/reset-password/:token', passwordResetLimiter, resetPassword);

// Protected routes
router.get('/me', verifyToken, getMe);
router.put('/change-password', verifyToken, changePassword);

module.exports = router;
