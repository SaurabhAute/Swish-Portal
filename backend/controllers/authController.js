const { suspensionMessage } = require('../utils/activeUsers');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const LoginApproval = require('../models/LoginApproval');
const { validatePasswordStrength } = require('../utils/passwordValidator');
const { verifyCampusAccess, consumeInviteCode, releaseInviteCode } = require('../utils/campusVerification');
const {
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  EXISTING_WARNING_COOLDOWN_MS,
  LOGIN_APPROVAL_TTL_MS,
  LOGIN_APPROVAL_MAX_PER_HOUR,
  hashSha256,
  safeHashEqual,
  generateOtpCode,
  getClientIp,
  getDeviceInfo,
  isTrustedDevice,
  addTrustedDevice,
  getFrontendBaseUrl,
} = require('../utils/authHelpers');
const mailer = require('../services/mailer');
const googleAuth = require('../services/googleAuth');

const REGISTER_GENERIC_MESSAGE =
  'If this email is eligible, a 6-digit verification code has been sent.';
const INVALID_OTP_MESSAGE = 'Invalid or expired verification code';
const INVALID_APPROVAL_MESSAGE = 'Invalid or expired approval link';

// Generate JWT token
const generateToken = (userId, role) => {
  return jwt.sign({ id: userId, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

// @desc    Register a new user (sends 6-digit email OTP; never reveals existing accounts)
// @route   POST /api/auth/register
// @access  Public
const register = async (req, res) => {
  try {
    const { email, password, firstName, lastName, inviteCode } = req.body;

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ message: 'Please provide a valid email address' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Validate password strength
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });

    // If an active, verified account already exists, never modify it and never reveal it.
    // Warn the real owner by email (at most once per hour).
    if (existingUser && existingUser.isEmailVerified === true) {
      const lastWarn = existingUser.existingSignupWarningSentAt
        ? new Date(existingUser.existingSignupWarningSentAt).getTime()
        : 0;

      if (Date.now() - lastWarn >= EXISTING_WARNING_COOLDOWN_MS) {
        existingUser.existingSignupWarningSentAt = new Date();
        await existingUser.save({ validateBeforeSave: false });
        const { deviceLabel } = getDeviceInfo(req);
        try {
          await mailer.sendExistingAccountWarningEmail({
            to: existingUser.email,
            ip: getClientIp(req),
            device: deviceLabel,
          });
        } catch (mailError) {
          console.error('Existing account warning email error:', mailError.message);
        }
      }

      return res.status(202).json({
        success: true,
        message: REGISTER_GENERIC_MESSAGE,
      });
    }

    // Campus verification: require allowed email domain or valid admin-issued invite code
    const campusCheck = await verifyCampusAccess({ email: normalizedEmail, inviteCode });
    if (!campusCheck.verified) {
      return res.status(403).json({
        message: 'Registration requires an approved campus email domain or a valid invite code.',
      });
    }

    // Enforce 60-second cooldown if replacing a recent unverified sign-up
    if (existingUser && existingUser.isEmailVerified === false && existingUser.emailOtpLastSentAt) {
      const elapsed = Date.now() - new Date(existingUser.emailOtpLastSentAt).getTime();
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        return res.status(429).json({
          message: 'Please wait 60 seconds before requesting a new code.',
        });
      }
    }

    let consumedInviteId = null;
    if (campusCheck.method === 'invite_code') {
      const consumed = await consumeInviteCode(campusCheck.inviteId, normalizedEmail);
      if (!consumed) {
        return res.status(403).json({
          message: 'This invite code is invalid, expired, or has reached its usage limit.',
        });
      }
      consumedInviteId = consumed._id;
    }

    const otpCode = generateOtpCode();
    const otpHash = hashSha256(otpCode);
    const now = new Date();
    const otpExpire = new Date(now.getTime() + OTP_TTL_MS);

    let createdUserId = null;
    let previousUnverifiedState = null;

    try {
      if (existingUser && existingUser.isEmailVerified === false) {
        previousUnverifiedState = {
          passwordHash: existingUser.passwordHash,
          role: existingUser.role,
          verificationMethod: existingUser.verificationMethod,
          profile: existingUser.profile ? { ...existingUser.profile.toObject?.() || existingUser.profile } : {},
          emailOtpHash: existingUser.emailOtpHash,
          emailOtpExpire: existingUser.emailOtpExpire,
          emailOtpAttempts: existingUser.emailOtpAttempts,
          emailOtpLastSentAt: existingUser.emailOtpLastSentAt,
        };

        // Allow the real owner to replace an unverified sign-up
        existingUser.passwordHash = password;
        existingUser.role = 'user';
        existingUser.verificationMethod = campusCheck.method;
        existingUser.profile = {
          ...(existingUser.profile || {}),
          firstName: firstName || '',
          lastName: lastName || '',
        };
        existingUser.emailOtpHash = otpHash;
        existingUser.emailOtpExpire = otpExpire;
        existingUser.emailOtpAttempts = 0;
        existingUser.emailOtpLastSentAt = now;
        await existingUser.save();
      } else {
        const createdUser = await User.create({
          email: normalizedEmail,
          passwordHash: password,
          role: 'user',
          isEmailVerified: false,
          verificationMethod: campusCheck.method,
          emailOtpHash: otpHash,
          emailOtpExpire: otpExpire,
          emailOtpAttempts: 0,
          emailOtpLastSentAt: now,
          profile: {
            firstName: firstName || '',
            lastName: lastName || '',
          },
        });
        createdUserId = createdUser._id;
      }

      await mailer.sendVerificationCodeEmail({ to: normalizedEmail, code: otpCode });
    } catch (persistOrMailError) {
      if (consumedInviteId) {
        await releaseInviteCode(consumedInviteId).catch(() => {});
      }
      if (createdUserId) {
        await User.deleteOne({ _id: createdUserId, isEmailVerified: false }).catch(() => {});
      } else if (existingUser && previousUnverifiedState) {
        await User.updateOne(
          { _id: existingUser._id, isEmailVerified: false },
          { $set: previousUnverifiedState }
        ).catch(() => {});
      }
      throw persistOrMailError;
    }

    return res.status(202).json({
      success: true,
      message: REGISTER_GENERIC_MESSAGE,
    });
  } catch (error) {
    console.error('Register error:', error.message);
    return res.status(500).json({ message: 'Server error during registration' });
  }
};

// @desc    Verify 6-digit email OTP and activate account
// @route   POST /api/auth/verify-email
// @access  Public
const verifyEmail = async (req, res) => {
  try {
    const { email, code } = req.body;
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const submittedCode = typeof code === 'string' ? code.trim() : '';

    if (!normalizedEmail || !/^\d{6}$/.test(submittedCode)) {
      return res.status(400).json({ message: INVALID_OTP_MESSAGE });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (
      !user ||
      user.isEmailVerified === true ||
      !user.emailOtpHash ||
      !user.emailOtpExpire ||
      new Date(user.emailOtpExpire).getTime() <= Date.now() ||
      (user.emailOtpAttempts || 0) >= OTP_MAX_ATTEMPTS
    ) {
      return res.status(400).json({ message: INVALID_OTP_MESSAGE });
    }

    const submittedHash = hashSha256(submittedCode);
    if (!safeHashEqual(submittedHash, user.emailOtpHash)) {
      user.emailOtpAttempts = (user.emailOtpAttempts || 0) + 1;
      if (user.emailOtpAttempts >= OTP_MAX_ATTEMPTS) {
        // Lock code after 5 wrong attempts
        user.emailOtpHash = undefined;
        user.emailOtpExpire = undefined;
      }
      await user.save({ validateBeforeSave: false });
      return res.status(400).json({ message: INVALID_OTP_MESSAGE });
    }

    if (user.isDisabled) return res.status(403).json({ message: 'Your account has been disabled.' });
    if (user.verificationMethod !== 'invite_code' && user.verificationMethod !== 'seed') {
      const domainCheck = await verifyCampusAccess({ email: user.email });
      if (!domainCheck.verified) {
        return res.status(403).json({
          message: 'Registration requires an approved campus email domain or a valid invite code.',
        });
      }
    }
    const { deviceHash, deviceLabel } = getDeviceInfo(req);
    user.isEmailVerified = true;
    user.emailOtpHash = undefined;
    user.emailOtpExpire = undefined;
    user.emailOtpAttempts = 0;
    addTrustedDevice(user, deviceHash, deviceLabel);
    await user.save({ validateBeforeSave: false });

    if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
    const token = generateToken(user._id, user.role);

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully',
      token,
      user,
    });
  } catch (error) {
    console.error('VerifyEmail error:', error.message);
    return res.status(500).json({ message: 'Server error during email verification' });
  }
};

// @desc    Resend 6-digit verification code (60-second cooldown)
// @route   POST /api/auth/resend-code
// @access  Public
const resendCode = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ message: 'Please provide an email address' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user || user.isEmailVerified === true) {
      return res.status(200).json({
        success: true,
        message: 'If an unverified account exists for this email, a new verification code has been sent.',
      });
    }

    if (user.emailOtpLastSentAt) {
      const elapsed = Date.now() - new Date(user.emailOtpLastSentAt).getTime();
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        return res.status(429).json({
          message: 'Please wait 60 seconds before requesting a new code.',
        });
      }
    }

    const otpCode = generateOtpCode();
    const now = new Date();
    user.emailOtpHash = hashSha256(otpCode);
    user.emailOtpExpire = new Date(now.getTime() + OTP_TTL_MS);
    user.emailOtpAttempts = 0;
    user.emailOtpLastSentAt = now;
    await user.save({ validateBeforeSave: false });

    await mailer.sendVerificationCodeEmail({ to: normalizedEmail, code: otpCode });

    return res.status(200).json({
      success: true,
      message: 'If an unverified account exists for this email, a new verification code has been sent.',
    });
  } catch (error) {
    console.error('ResendCode error:', error.message);
    return res.status(500).json({ message: 'Server error while resending code' });
  }
};

// @desc    Login user (requires verified email and new-device approval if enabled)
// @route   POST /api/auth/login
// @access  Public
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (!user.passwordHash) {
      return res.status(401).json({ message: 'Please sign in with Google or reset your password' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
    if (user.isDisabled) {
      return res.status(403).json({
        message: 'Your account has been disabled. Please contact the administrator.',
      });
    }

    if (user.isEmailVerified === false) {
      return res.status(403).json({
        message: 'Please verify your email address before logging in.',
        requiresVerification: true,
      });
    }

    const approvalEnabled = process.env.LOGIN_APPROVAL !== 'false';
    if (approvalEnabled) {
      const { deviceHash, deviceLabel } = getDeviceInfo(req);

      if (!isTrustedDevice(user, deviceHash)) {
        const oneHourAgo = Date.now() - 60 * 60 * 1000;
        const recentTimestamps = (user.loginApprovalTimestamps || []).filter(
          (ts) => new Date(ts).getTime() > oneHourAgo
        );

        if (recentTimestamps.length >= LOGIN_APPROVAL_MAX_PER_HOUR) {
          return res.status(429).json({
            message: 'Too many login approval requests for this account. Please try again later.',
          });
        }

        const rawToken = crypto.randomBytes(32).toString('hex');
        const rawPollId = crypto.randomBytes(32).toString('hex');
        const ipAddress = getClientIp(req);
        const now = new Date();

        await LoginApproval.create({
          userId: user._id,
          tokenHash: hashSha256(rawToken),
          pollIdHash: hashSha256(rawPollId),
          deviceHash,
          deviceLabel,
          ipAddress,
          status: 'pending',
          expiresAt: new Date(now.getTime() + LOGIN_APPROVAL_TTL_MS),
        });

        recentTimestamps.push(now);
        user.loginApprovalTimestamps = recentTimestamps;
        await user.save({ validateBeforeSave: false });

        const baseUrl = getFrontendBaseUrl();
        const approveUrl = `${baseUrl}/approve-login?token=${rawToken}&action=approve`;
        const denyUrl = `${baseUrl}/approve-login?token=${rawToken}&action=deny`;

        await mailer.sendLoginApprovalEmail({
          to: user.email,
          approveUrl,
          denyUrl,
          device: deviceLabel,
          ip: ipAddress,
          time: now.toUTCString(),
        });

        return res.status(202).json({
          requiresApproval: true,
          pollId: rawPollId,
          message: 'New device detected. Check your email to approve or deny this login.',
        });
      }
    }

    if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
    const token = generateToken(user._id, user.role);

    return res.status(200).json({
      message: 'Login successful',
      token,
      user,
    });
  } catch (error) {
    console.error('Login error:', error.message);
    return res.status(500).json({ message: 'Server error during login' });
  }
};

// @desc    Sign in or register using Google OAuth token
// @route   POST /api/auth/google
// @access  Public
const googleLogin = async (req, res) => {
  try {
    const { idToken, accessToken, inviteCode } = req.body;

    const googleProfile = await googleAuth.verifyGoogleToken({ idToken, accessToken });
    const { googleId, email, firstName, lastName, avatar } = googleProfile;
    const { deviceHash, deviceLabel } = getDeviceInfo(req);

    let user = await User.findOne({ email });

    if (user) {
      if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
      if (user.isDisabled) {
        return res.status(403).json({
          message: 'Your account has been disabled. Please contact the administrator.',
        });
      }
      if (user.googleId && user.googleId !== googleId) {
        return res.status(403).json({
          message: 'This email is linked to a different Google account.',
        });
      }

      if (!user.googleId) {
        user.googleId = googleId;
      }
      let consumedInviteId = null;
      if (user.isEmailVerified === false) {
        const campusCheck = await verifyCampusAccess({ email, inviteCode });
        if (!campusCheck.verified) {
          return res.status(403).json({
            message: 'Registration requires an approved campus email domain or a valid invite code.',
          });
        }
        if (campusCheck.method === 'invite_code') {
          const consumed = await consumeInviteCode(campusCheck.inviteId, email);
          if (!consumed) {
            return res.status(403).json({
              message: 'This invite code is invalid, expired, or has reached its usage limit.',
            });
          }
          consumedInviteId = consumed._id;
        }
        user.verificationMethod = campusCheck.method;
        user.isEmailVerified = true;
        user.emailOtpHash = undefined;
        user.emailOtpExpire = undefined;
        user.emailOtpAttempts = 0;
      }
      addTrustedDevice(user, deviceHash, deviceLabel);
      try {
        await user.save({ validateBeforeSave: false });
      } catch (saveError) {
        if (consumedInviteId) {
          await releaseInviteCode(consumedInviteId).catch(() => {});
        }
        throw saveError;
      }
    } else {
      const campusCheck = await verifyCampusAccess({ email, inviteCode });
      if (!campusCheck.verified) {
        return res.status(403).json({
          message: 'Registration requires an approved campus email domain or a valid invite code.',
        });
      }

      let consumedInviteId = null;
      if (campusCheck.method === 'invite_code') {
        const consumed = await consumeInviteCode(campusCheck.inviteId, email);
        if (!consumed) {
          return res.status(403).json({
            message: 'This invite code is invalid, expired, or has reached its usage limit.',
          });
        }
        consumedInviteId = consumed._id;
      }

      try {
        user = await User.create({
          email,
          authProvider: 'google',
          googleId,
          role: 'user',
          isEmailVerified: true,
          verificationMethod: campusCheck.method,
          trustedDevices: [{ deviceHash, label: deviceLabel, lastUsedAt: new Date() }],
          profile: {
            firstName,
            lastName,
            avatar,
          },
        });
      } catch (createError) {
        if (consumedInviteId) {
          await releaseInviteCode(consumedInviteId).catch(() => {});
        }
        throw createError;
      }
    }

    if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
    const token = generateToken(user._id, user.role);
    return res.status(200).json({
      message: 'Login successful',
      token,
      user,
    });
  } catch (error) {
    const status = error.statusCode || 500;
    if (status === 500) {
      console.error('GoogleLogin error:', error.message);
      return res.status(500).json({ message: 'Server error during Google sign-in' });
    }
    return res.status(status).json({ message: error.message });
  }
};

// @desc    Approve or deny a new-device login attempt from email link
// @route   POST /api/auth/login-approval
// @access  Public
const respondLoginApproval = async (req, res) => {
  try {
    const { token, action } = req.body;
    if (
      typeof token !== 'string' ||
      !token.trim() ||
      (action !== 'approve' && action !== 'deny')
    ) {
      return res.status(400).json({ message: INVALID_APPROVAL_MESSAGE });
    }

    const tokenHash = hashSha256(token.trim());
    const nextStatus = action === 'approve' ? 'approved' : 'denied';

    const approval = await LoginApproval.findOneAndUpdate(
      {
        tokenHash,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: nextStatus } },
      { returnDocument: 'after' }
    );

    if (!approval) {
      return res.status(400).json({ message: INVALID_APPROVAL_MESSAGE });
    }

    if (action === 'approve') {
      const user = await User.findById(approval.userId);
      if (user) {
        addTrustedDevice(user, approval.deviceHash, approval.deviceLabel);
        await user.save({ validateBeforeSave: false });
      }
      return res.status(200).json({
        success: true,
        status: 'approved',
        message: 'Login approved. You can return to your browser.',
      });
    }

    return res.status(200).json({
      success: true,
      status: 'denied',
      message: 'Login attempt blocked.',
    });
  } catch (error) {
    console.error('RespondLoginApproval error:', error.message);
    return res.status(500).json({ message: 'Server error while processing login approval' });
  }
};

// @desc    Poll new-device login approval status
// @route   POST /api/auth/login-status
// @access  Public
const getLoginStatus = async (req, res) => {
  try {
    const { pollId } = req.body;
    if (typeof pollId !== 'string' || !pollId.trim()) {
      return res.status(400).json({ status: 'expired', message: 'Invalid or expired approval request.' });
    }

    const pollIdHash = hashSha256(pollId.trim());
    const approval = await LoginApproval.findOne({ pollIdHash });

    if (!approval || new Date(approval.expiresAt).getTime() <= Date.now()) {
      return res.status(400).json({ status: 'expired', message: 'Approval request has expired.' });
    }

    if (approval.status === 'pending') {
      return res.status(200).json({ status: 'pending' });
    }

    if (approval.status === 'denied') {
      return res.status(403).json({
        status: 'denied',
        message: 'Login was denied by the account owner.',
      });
    }

    if (approval.status === 'consumed') {
      return res.status(400).json({
        status: 'expired',
        message: 'Approval request has already been used.',
      });
    }

    // Atomically consume the approved request so a JWT is issued only once
    const consumed = await LoginApproval.findOneAndUpdate(
      { _id: approval._id, status: 'approved' },
      { $set: { status: 'consumed' } },
      { returnDocument: 'after' }
    );

    if (!consumed) {
      return res.status(400).json({
        status: 'expired',
        message: 'Approval request has already been used.',
      });
    }

    const user = await User.findById(approval.userId);
    if (!user || user.isDisabled) {
      return res.status(403).json({ message: 'Account unavailable.' });
    }

    if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
    const token = generateToken(user._id, user.role);
    return res.status(200).json({
      status: 'approved',
      token,
      user,
    });
  } catch (error) {
    console.error('GetLoginStatus error:', error.message);
    return res.status(500).json({ message: 'Server error while checking login status' });
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.status(200).json({ user });
  } catch (error) {
    console.error('GetMe error:', error.message);
    return res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Request password reset link by email
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ message: 'Please provide an email address' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (user && !user.isDisabled) {
      const resetToken = user.getResetPasswordToken();
      await user.save({ validateBeforeSave: false });
      const resetUrl = `${getFrontendBaseUrl()}/reset-password/${resetToken}`;
      try {
        await mailer.sendPasswordResetEmail({ to: user.email, resetUrl });
      } catch (mailError) {
        console.error('Password reset email error:', mailError.message);
      }
    }

    // Always return the same response whether or not the email exists
    return res.status(200).json({
      success: true,
      message: 'If an account with that email exists, password reset instructions have been sent.',
    });
  } catch (error) {
    console.error('ForgotPassword error:', error.message);
    return res.status(500).json({ message: 'Server error during password reset request' });
  }
};

// @desc    Reset password using token (forgets all trusted devices)
// @route   POST /api/auth/reset-password/:token
// @access  Public
const resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    const hashedToken = crypto
      .createHash('sha256')
      .update(token)
      .digest('hex');

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired password reset token' });
    }

    if (user.isDisabled) return res.status(403).json({ message: 'Your account has been disabled.' });
    if (suspensionMessage(user)) return res.status(403).json({ message: suspensionMessage(user) });
    user.passwordHash = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    user.trustedDevices = []; // Forget all trusted devices on password reset
    await user.save();

    const authToken = generateToken(user._id, user.role);

    return res.status(200).json({
      success: true,
      message: 'Password reset successful',
      token: authToken,
      user,
    });
  } catch (error) {
    console.error('ResetPassword error:', error.message);
    return res.status(500).json({ message: 'Server error during password reset' });
  }
};

// @desc    Change password for authenticated user
// @route   PUT /api/auth/change-password
// @access  Private
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Please provide both current and new passwords' });
    }

    const passwordCheck = validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ message: 'New password must be different from current password' });
    }

    user.passwordHash = newPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    console.error('ChangePassword error:', error.message);
    return res.status(500).json({ message: 'Server error while changing password' });
  }
};

module.exports = {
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
};
