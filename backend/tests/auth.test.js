const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-auth-secret-key';

const User = require('../models/User');
const CampusSettings = require('../models/CampusSettings');
const InviteCode = require('../models/InviteCode');
const LoginApproval = require('../models/LoginApproval');
const authRoutes = require('../routes/authRoutes');
const adminRoutes = require('../routes/adminRoutes');
const verifyToken = require('../middleware/verifyToken');
const { resetAllRateLimiters } = require('../middleware/rateLimiter');
const { setMailerTransport, resetMailerTransport } = require('../services/mailer');
const { setGoogleTokenVerifier, resetGoogleTokenVerifier } = require('../services/googleAuth');
const { setTurnstileVerifier, resetTurnstileVerifier } = require('../middleware/verifyTurnstile');
const { hashSha256 } = require('../utils/authHelpers');

function dispatch(router, { method = 'GET', url = '/', headers = {}, body = {}, ip = '127.0.0.1' }) {
  return new Promise((resolve) => {
    let settled = false;
    const responseHeaders = {};

    const done = (status, payload) => {
      if (!settled) {
        settled = true;
        resolve({ status, body: payload, headers: responseHeaders });
      }
    };

    const [pathPart, queryString = ''] = url.split('?');
    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );

    const req = {
      method: method.toUpperCase(),
      url,
      originalUrl: url,
      path: pathPart,
      ip,
      headers: normalizedHeaders,
      query: Object.fromEntries(new URLSearchParams(queryString)),
      body,
    };

    const res = {
      statusCode: 200,
      setHeader(name, value) {
        responseHeaders[name.toLowerCase()] = value;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        done(this.statusCode, data);
        return this;
      },
      send(data) {
        done(this.statusCode, data);
        return this;
      },
    };

    router(req, res, (err) => {
      if (err) {
        done(500, { message: err.message });
      } else {
        done(404, { message: 'Route not handled' });
      }
    });
  });
}

function extractOtpFromMail(mail) {
  const match = String(mail?.text || '').match(/\b(\d{6})\b/);
  return match ? match[1] : null;
}

function extractApprovalToken(mail, action) {
  const regex = new RegExp(`token=([a-f0-9]+)&action=${action}`);
  const match = String(mail?.text || '').match(regex);
  return match ? match[1] : null;
}

async function runTests() {
  console.log('====================================================');
  console.log('🔐 Starting Auth, OTP & Login Approval Tests');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;
  const sentEmails = [];

  setMailerTransport({
    sendMail: async (mail) => {
      sentEmails.push(mail);
      return { accepted: [mail.to] };
    },
  });

  async function test(name, fn) {
    total += 1;
    resetAllRateLimiters();
    sentEmails.length = 0;
    process.env.LOGIN_APPROVAL = 'true';
    try {
      await fn();
      passed += 1;
      console.log(`✅ [PASS] ${name}`);
    } catch (err) {
      console.error(`❌ [FAIL] ${name}`);
      console.error('   ', err.stack || err.message);
      process.exitCode = 1;
    }
  }

  const origUserFindOne = User.findOne;
  const origUserFindById = User.findById;
  const origUserCreate = User.create;
  const origCampusFindOne = CampusSettings.findOne;
  const origCampusFindOneAndUpdate = CampusSettings.findOneAndUpdate;
  const origInviteFindOne = InviteCode.findOne;
  const origInviteFindOneAndUpdate = InviteCode.findOneAndUpdate;
  const origInviteCreate = InviteCode.create;
  const origApprovalCreate = LoginApproval.create;
  const origApprovalFindOne = LoginApproval.findOne;
  const origApprovalFindOneAndUpdate = LoginApproval.findOneAndUpdate;

  const adminId = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const adminToken = jwt.sign({ id: adminId.toString(), role: 'admin' }, process.env.JWT_SECRET);
  const studentToken = jwt.sign({ id: studentId.toString(), role: 'user' }, process.env.JWT_SECRET);

  try {
    // ── B1 / AC-01 + OTP Sign-up ─────────────────────────────────────────────
    await test('AC-01 + OTP: Registration with campus domain sends 6-digit hashed OTP, returns 202 without token, and verifies once', async () => {
      let storedUser = null;
      User.findOne = async ({ email }) => (storedUser && storedUser.email === email ? storedUser : null);
      CampusSettings.findOne = () => ({
        lean: async () => ({ key: 'default', allowedDomains: ['campus.edu'] }),
      });
      User.create = async (doc) => {
        storedUser = {
          _id: new mongoose.Types.ObjectId(),
          ...doc,
          save: async () => storedUser,
        };
        return storedUser;
      };

      const regRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/register',
        headers: { 'x-device-id': 'dev-1', 'user-agent': 'Chrome Windows' },
        body: {
          email: 'Student@Campus.EDU',
          password: 'Password1',
          firstName: 'Sam',
          lastName: 'Student',
          role: 'admin',
        },
      });

      assert.strictEqual(regRes.status, 202);
      assert.strictEqual(regRes.body.token, undefined);
      assert.strictEqual(storedUser.role, 'user');
      assert.strictEqual(storedUser.isEmailVerified, false);
      assert.strictEqual(sentEmails.length, 1);

      const otpCode = extractOtpFromMail(sentEmails[0]);
      assert.ok(otpCode && /^\d{6}$/.test(otpCode));
      assert.notStrictEqual(storedUser.emailOtpHash, otpCode);
      assert.strictEqual(storedUser.emailOtpHash, hashSha256(otpCode));

      const verifyRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/verify-email',
        headers: { 'x-device-id': 'dev-1', 'user-agent': 'Chrome Windows' },
        body: { email: 'student@campus.edu', code: otpCode },
      });

      assert.strictEqual(verifyRes.status, 200);
      assert.ok(verifyRes.body.token);
      assert.strictEqual(storedUser.isEmailVerified, true);
      assert.strictEqual(storedUser.emailOtpHash, undefined);
      assert.strictEqual(storedUser.trustedDevices.length, 1);

      // Reusing the same code fails with the standard error
      const reuseRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/verify-email',
        body: { email: 'student@campus.edu', code: otpCode },
      });
      assert.strictEqual(reuseRes.status, 400);
      assert.strictEqual(reuseRes.body.message, 'Invalid or expired verification code');
    });

    await test('OTP rules: Wrong, expired, and 5-attempt locked codes return identical 400 error', async () => {
      const validHash = hashSha256('123456');
      const userDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'sam@campus.edu',
        isEmailVerified: false,
        emailOtpHash: validHash,
        emailOtpExpire: new Date(Date.now() + 10 * 60 * 1000),
        emailOtpAttempts: 0,
        save: async () => userDoc,
      };
      User.findOne = async () => userDoc;

      // Wrong tries 1..5 -> locks code on 5th
      for (let i = 0; i < 5; i++) {
        const res = await dispatch(authRoutes, {
          method: 'POST',
          url: '/verify-email',
          body: { email: 'sam@campus.edu', code: '999999' },
        });
        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.body.message, 'Invalid or expired verification code');
      }
      assert.strictEqual(userDoc.emailOtpHash, undefined);

      // Even the real code now fails because it is locked
      const lockedRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/verify-email',
        body: { email: 'sam@campus.edu', code: '123456' },
      });
      assert.strictEqual(lockedRes.status, 400);
      assert.strictEqual(lockedRes.body.message, 'Invalid or expired verification code');

      // Expired code returns the exact same error
      userDoc.emailOtpHash = validHash;
      userDoc.emailOtpAttempts = 0;
      userDoc.emailOtpExpire = new Date(Date.now() - 1000);
      const expiredRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/verify-email',
        body: { email: 'sam@campus.edu', code: '123456' },
      });
      assert.strictEqual(expiredRes.status, 400);
      assert.strictEqual(expiredRes.body.message, 'Invalid or expired verification code');
    });

    await test('OTP resend: 60-second cooldown returns 429', async () => {
      const userDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'sam@campus.edu',
        isEmailVerified: false,
        emailOtpLastSentAt: new Date(),
        save: async () => userDoc,
      };
      User.findOne = async () => userDoc;

      const blocked = await dispatch(authRoutes, {
        method: 'POST',
        url: '/resend-code',
        body: { email: 'sam@campus.edu' },
      });
      assert.strictEqual(blocked.status, 429);

      userDoc.emailOtpLastSentAt = new Date(Date.now() - 61 * 1000);
      const allowed = await dispatch(authRoutes, {
        method: 'POST',
        url: '/resend-code',
        body: { email: 'sam@campus.edu' },
      });
      assert.strictEqual(allowed.status, 200);
      assert.strictEqual(sentEmails.length, 1);
    });

    await test('Existing verified email: register gives same 202 reply, warns owner, and leaves account unchanged', async () => {
      const existingUser = {
        _id: new mongoose.Types.ObjectId(),
        email: 'owner@campus.edu',
        passwordHash: 'original-hash',
        isEmailVerified: true,
        existingSignupWarningSentAt: null,
        save: async () => existingUser,
      };
      User.findOne = async () => existingUser;

      const res = await dispatch(authRoutes, {
        method: 'POST',
        url: '/register',
        ip: '203.0.113.5',
        body: {
          email: 'owner@campus.edu',
          password: 'AttackerPassword1',
          firstName: 'Attacker',
        },
      });

      assert.strictEqual(res.status, 202);
      assert.strictEqual(existingUser.passwordHash, 'original-hash');
      assert.strictEqual(sentEmails.length, 1);
      assert.match(sentEmails[0].subject, /sign-up attempt/i);
    });

    await test('Unverified sign-up: can be replaced later and cannot log in or use protected routes', async () => {
      const unverifiedUser = {
        _id: new mongoose.Types.ObjectId(),
        email: 'newbie@campus.edu',
        passwordHash: 'old-hash',
        role: 'user',
        isDisabled: false,
        isEmailVerified: false,
        emailOtpLastSentAt: new Date(Date.now() - 120 * 1000),
        comparePassword: async () => true,
        save: async () => unverifiedUser,
      };
      User.findOne = () => {
        const result = Promise.resolve(unverifiedUser);
        result.select = async () => unverifiedUser;
        return result;
      };
      CampusSettings.findOne = () => ({
        lean: async () => ({ key: 'default', allowedDomains: ['campus.edu'] }),
      });

      // Cannot log in while unverified
      const loginRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login',
        body: { email: 'newbie@campus.edu', password: 'Password1' },
      });
      assert.strictEqual(loginRes.status, 403);
      assert.strictEqual(loginRes.body.requiresVerification, true);

      // Cannot access protected route while unverified
      User.findById = async () => ({
        _id: unverifiedUser._id,
        id: unverifiedUser._id.toString(),
        role: 'user',
        isDisabled: false,
        isEmailVerified: false,
      });
      let nextCalled = false;
      const mockReq = { headers: { authorization: `Bearer ${studentToken}` } };
      let resStatus = 200;
      const mockRes = {
        status(c) { resStatus = c; return this; },
        json() { return this; },
      };
      await verifyToken(mockReq, mockRes, () => { nextCalled = true; });
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(resStatus, 403);

      // Can replace unverified sign-up
      const replaceRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/register',
        body: { email: 'newbie@campus.edu', password: 'NewPassword1', firstName: 'Real' },
      });
      assert.strictEqual(replaceRes.status, 202);
      assert.strictEqual(unverifiedUser.passwordHash, 'NewPassword1');
      assert.strictEqual(sentEmails.length, 1);
    });

    await test('AC-01: Non-campus email rejected (403); valid invite code succeeds (202)', async () => {
      User.findOne = async () => null;
      CampusSettings.findOne = () => ({
        lean: async () => ({ key: 'default', allowedDomains: ['campus.edu'] }),
      });

      const rejected = await dispatch(authRoutes, {
        method: 'POST',
        url: '/register',
        body: { email: 'outsider@gmail.com', password: 'Password1' },
      });
      assert.strictEqual(rejected.status, 403);

      const inviteId = new mongoose.Types.ObjectId();
      InviteCode.findOne = () => ({
        lean: async () => ({
          _id: inviteId,
          code: 'SWISH-2026',
          maxUses: 5,
          usedCount: 0,
          isActive: true,
          expiresAt: null,
        }),
      });
      InviteCode.findOneAndUpdate = async () => ({ _id: inviteId, usedCount: 1 });
      User.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });

      const accepted = await dispatch(authRoutes, {
        method: 'POST',
        url: '/register',
        body: { email: 'outsider@gmail.com', password: 'Password1', inviteCode: 'swish-2026' },
      });
      assert.strictEqual(accepted.status, 202);
      assert.strictEqual(sentEmails.length, 1);
    });

    // ── New-device login approval ────────────────────────────────────────────
    await test('New-device approval: password alone returns 202 without token; approve issues JWT once', async () => {
      const userDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'alice@campus.edu',
        passwordHash: 'hashed',
        role: 'user',
        isDisabled: false,
        isEmailVerified: true,
        trustedDevices: [],
        loginApprovalTimestamps: [],
        comparePassword: async () => true,
        save: async () => userDoc,
      };
      User.findOne = () => ({ select: async () => userDoc });
      User.findById = async () => userDoc;

      let storedApproval = null;
      LoginApproval.create = async (doc) => {
        storedApproval = { _id: new mongoose.Types.ObjectId(), ...doc };
        return storedApproval;
      };
      LoginApproval.findOne = async ({ pollIdHash }) =>
        storedApproval && storedApproval.pollIdHash === pollIdHash ? storedApproval : null;
      LoginApproval.findOneAndUpdate = async (filter, update) => {
        if (!storedApproval) return null;
        if (filter.tokenHash && storedApproval.tokenHash !== filter.tokenHash) return null;
        if (filter.status && storedApproval.status !== filter.status) return null;
        if (filter.expiresAt && storedApproval.expiresAt <= new Date()) return null;
        storedApproval.status = update.$set.status;
        return storedApproval;
      };

      const loginRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login',
        ip: '198.51.100.2',
        headers: { 'x-device-id': 'unknown-dev', 'user-agent': 'Firefox Linux' },
        body: { email: 'alice@campus.edu', password: 'Password1' },
      });

      assert.strictEqual(loginRes.status, 202);
      assert.strictEqual(loginRes.body.token, undefined);
      assert.strictEqual(loginRes.body.requiresApproval, true);
      assert.ok(loginRes.body.pollId);
      assert.strictEqual(sentEmails.length, 1);

      const approveToken = extractApprovalToken(sentEmails[0], 'approve');
      assert.ok(approveToken);

      // Polling before approval returns pending without token
      const pendingRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-status',
        body: { pollId: loginRes.body.pollId },
      });
      assert.strictEqual(pendingRes.status, 200);
      assert.strictEqual(pendingRes.body.status, 'pending');
      assert.strictEqual(pendingRes.body.token, undefined);

      // Owner approves
      const approveRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-approval',
        body: { token: approveToken, action: 'approve' },
      });
      assert.strictEqual(approveRes.status, 200);
      assert.strictEqual(approveRes.body.status, 'approved');
      assert.strictEqual(userDoc.trustedDevices.length, 1);

      // Reusing approval link fails
      const reuseLinkRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-approval',
        body: { token: approveToken, action: 'approve' },
      });
      assert.strictEqual(reuseLinkRes.status, 400);
      assert.strictEqual(reuseLinkRes.body.message, 'Invalid or expired approval link');

      // Polling after approval returns token once
      const doneRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-status',
        body: { pollId: loginRes.body.pollId },
      });
      assert.strictEqual(doneRes.status, 200);
      assert.ok(doneRes.body.token);

      // Second poll fails because approval was consumed
      const secondPollRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-status',
        body: { pollId: loginRes.body.pollId },
      });
      assert.strictEqual(secondPollRes.status, 400);
    });

    await test('New-device approval: deny blocks login and expired link fails', async () => {
      const userDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'alice@campus.edu',
        passwordHash: 'hashed',
        role: 'user',
        isDisabled: false,
        isEmailVerified: true,
        trustedDevices: [],
        loginApprovalTimestamps: [],
        comparePassword: async () => true,
        save: async () => userDoc,
      };
      User.findOne = () => ({ select: async () => userDoc });

      let storedApproval = null;
      LoginApproval.create = async (doc) => {
        storedApproval = { _id: new mongoose.Types.ObjectId(), ...doc };
        return storedApproval;
      };
      LoginApproval.findOne = async () => storedApproval;
      LoginApproval.findOneAndUpdate = async (filter, update) => {
        if (!storedApproval || storedApproval.status !== filter.status) return null;
        if (storedApproval.expiresAt <= new Date()) return null;
        storedApproval.status = update.$set.status;
        return storedApproval;
      };

      const loginRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login',
        headers: { 'x-device-id': 'attacker-dev' },
        body: { email: 'alice@campus.edu', password: 'Password1' },
      });
      const denyToken = extractApprovalToken(sentEmails[0], 'deny');

      const denyRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-approval',
        body: { token: denyToken, action: 'deny' },
      });
      assert.strictEqual(denyRes.status, 200);
      assert.strictEqual(denyRes.body.status, 'denied');

      const pollRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-status',
        body: { pollId: loginRes.body.pollId },
      });
      assert.strictEqual(pollRes.status, 403);
      assert.strictEqual(pollRes.body.status, 'denied');

      // Expired link fails with same error message
      storedApproval.status = 'pending';
      storedApproval.expiresAt = new Date(Date.now() - 1000);
      const expiredRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-approval',
        body: { token: denyToken, action: 'approve' },
      });
      assert.strictEqual(expiredRes.status, 400);
      assert.strictEqual(expiredRes.body.message, 'Invalid or expired approval link');
    });

    await test('New-device approval: max 3 emails per hour per account; LOGIN_APPROVAL=false bypasses', async () => {
      const now = Date.now();
      const userDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'alice@campus.edu',
        passwordHash: 'hashed',
        role: 'user',
        isDisabled: false,
        isEmailVerified: true,
        trustedDevices: [],
        loginApprovalTimestamps: [new Date(now - 1000), new Date(now - 2000), new Date(now - 3000)],
        comparePassword: async () => true,
        save: async () => userDoc,
      };
      User.findOne = () => ({ select: async () => userDoc });

      const cappedRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login',
        headers: { 'x-device-id': 'new-dev' },
        body: { email: 'alice@campus.edu', password: 'Password1' },
      });
      assert.strictEqual(cappedRes.status, 429);

      process.env.LOGIN_APPROVAL = 'false';
      const bypassRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login',
        headers: { 'x-device-id': 'new-dev' },
        body: { email: 'alice@campus.edu', password: 'Password1' },
      });
      assert.strictEqual(bypassRes.status, 200);
      assert.ok(bypassRes.body.token);
    });

    await test('Password reset forgets all trusted devices & forgot-password hides token', async () => {
      const userDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'alice@campus.edu',
        passwordHash: 'hashed',
        role: 'user',
        isDisabled: false,
        trustedDevices: [{ deviceHash: 'abc', label: 'Chrome', lastUsedAt: new Date() }],
        getResetPasswordToken() {
          this.resetPasswordToken = hashSha256('raw-reset-token');
          this.resetPasswordExpire = new Date(Date.now() + 15 * 60 * 1000);
          return 'raw-reset-token';
        },
        save: async () => userDoc,
      };
      User.findOne = async ({ email, resetPasswordToken }) => {
        if (email === 'alice@campus.edu') return userDoc;
        if (resetPasswordToken === hashSha256('raw-reset-token')) return userDoc;
        return null;
      };

      const forgotRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/forgot-password',
        body: { email: 'alice@campus.edu' },
      });
      assert.strictEqual(forgotRes.status, 200);
      assert.strictEqual(forgotRes.body.resetToken, undefined);
      assert.strictEqual(sentEmails.length, 1);

      const resetRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/reset-password/raw-reset-token',
        body: { password: 'NewStrongPassword1' },
      });
      assert.strictEqual(resetRes.status, 200);
      assert.strictEqual(userDoc.trustedDevices.length, 0);
    });

    // ── Rate limiting & startup checks ───────────────────────────────────────
    await test('Rate limits return 429 on /verify-email and /login-approval when exceeded', async () => {
      User.findOne = async () => null;
      for (let i = 0; i < 10; i++) {
        const res = await dispatch(authRoutes, {
          method: 'POST',
          url: '/verify-email',
          ip: '10.1.1.1',
          body: { email: 'a@campus.edu', code: '123456' },
        });
        assert.strictEqual(res.status, 400);
      }
      const blockedVerify = await dispatch(authRoutes, {
        method: 'POST',
        url: '/verify-email',
        ip: '10.1.1.1',
        body: { email: 'a@campus.edu', code: '123456' },
      });
      assert.strictEqual(blockedVerify.status, 429);

      LoginApproval.findOneAndUpdate = async () => null;
      for (let i = 0; i < 15; i++) {
        const res = await dispatch(authRoutes, {
          method: 'POST',
          url: '/login-approval',
          ip: '10.1.1.2',
          body: { token: 'bad', action: 'approve' },
        });
        assert.strictEqual(res.status, 400);
      }
      const blockedApproval = await dispatch(authRoutes, {
        method: 'POST',
        url: '/login-approval',
        ip: '10.1.1.2',
        body: { token: 'bad', action: 'approve' },
      });
      assert.strictEqual(blockedApproval.status, 429);
    });

    await test('B1 Admin & B5 Startup: Admin campus-settings requires admin role; missing JWT_SECRET exits 1', async () => {
      User.findById = () =>
        Promise.resolve({
          _id: adminId,
          id: adminId.toString(),
          role: 'admin',
          isDisabled: false,
          isEmailVerified: true,
        });
      CampusSettings.findOneAndUpdate = async (_f, u) => ({ allowedDomains: u.$set.allowedDomains });

      const adminRes = await dispatch(adminRoutes, {
        method: 'PUT',
        url: '/campus-settings',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { allowedDomains: ['campus.edu'] },
      });
      assert.strictEqual(adminRes.status, 200);

      const serverPath = path.join(__dirname, '..', 'server.js');
      const result = spawnSync(process.execPath, [serverPath], {
        cwd: path.join(__dirname, '..'),
        env: { ...process.env, JWT_SECRET: '' },
        encoding: 'utf8',
        timeout: 15000,
      });
      assert.strictEqual(result.status, 1);
      assert.match(result.stderr, /JWT_SECRET/i);
    });

    // ── Google Sign-In ───────────────────────────────────────────────────────
    await test('Google Sign-In: campus domain creates verified user; non-campus rejected; existing user logs in', async () => {
      CampusSettings.findOne = () => ({
        lean: async () => ({ key: 'default', allowedDomains: ['campus.edu'] }),
      });

      // 1. Non-campus Google account without invite code -> 403
      User.findOne = async () => null;
      setGoogleTokenVerifier(async () => ({
        googleId: 'g-outsider',
        email: 'outsider@gmail.com',
        firstName: 'Out',
        lastName: 'Sider',
        avatar: '',
      }));
      const blockedGoogle = await dispatch(authRoutes, {
        method: 'POST',
        url: '/google',
        body: { accessToken: 'fake-access-token' },
      });
      assert.strictEqual(blockedGoogle.status, 403);

      // 2. Campus Google account -> 200 with JWT
      let createdGoogleUser = null;
      User.create = async (doc) => {
        createdGoogleUser = { _id: new mongoose.Types.ObjectId(), ...doc };
        return createdGoogleUser;
      };
      setGoogleTokenVerifier(async () => ({
        googleId: 'g-student-1',
        email: 'gstudent@campus.edu',
        firstName: 'Grace',
        lastName: 'Hopper',
        avatar: 'https://example.com/a.jpg',
      }));
      const okGoogle = await dispatch(authRoutes, {
        method: 'POST',
        url: '/google',
        headers: { 'x-device-id': 'g-dev-1', 'user-agent': 'Chrome Windows' },
        body: { accessToken: 'valid-access-token', role: 'admin' },
      });
      assert.strictEqual(okGoogle.status, 200);
      assert.ok(okGoogle.body.token);
      assert.strictEqual(createdGoogleUser.authProvider, 'google');
      assert.strictEqual(createdGoogleUser.isEmailVerified, true);
      assert.strictEqual(createdGoogleUser.role, 'user');

      // 3. Existing user logs in with Google -> trusts device & returns JWT
      const existingDoc = {
        _id: new mongoose.Types.ObjectId(),
        email: 'gstudent@campus.edu',
        role: 'user',
        isDisabled: false,
        isEmailVerified: false,
        trustedDevices: [],
        save: async () => existingDoc,
      };
      User.findOne = async () => existingDoc;
      const existingGoogle = await dispatch(authRoutes, {
        method: 'POST',
        url: '/google',
        headers: { 'x-device-id': 'g-dev-2', 'user-agent': 'Chrome Windows' },
        body: { idToken: 'valid-id-token' },
      });
      assert.strictEqual(existingGoogle.status, 200);
      assert.ok(existingGoogle.body.token);
      assert.strictEqual(existingDoc.isEmailVerified, true);
      assert.strictEqual(existingDoc.googleId, 'g-student-1');
      assert.strictEqual(existingDoc.trustedDevices.length, 1);
    });

    // ── Cloudflare Turnstile ─────────────────────────────────────────────────
    await test('Turnstile: missing token returns 400, failed check returns 403, valid token proceeds', async () => {
      User.findOne = async () => null;
      setTurnstileVerifier(async (token) => ({ success: token === 'good-turnstile-token' }));

      const missingRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/forgot-password',
        body: { email: 'alice@campus.edu' },
      });
      assert.strictEqual(missingRes.status, 400);

      const failedRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/forgot-password',
        body: { email: 'alice@campus.edu', turnstileToken: 'bad-token' },
      });
      assert.strictEqual(failedRes.status, 403);

      const okRes = await dispatch(authRoutes, {
        method: 'POST',
        url: '/forgot-password',
        body: { email: 'alice@campus.edu', turnstileToken: 'good-turnstile-token' },
      });
      assert.strictEqual(okRes.status, 200);
    });
  } finally {
    resetMailerTransport();
    resetGoogleTokenVerifier();
    resetTurnstileVerifier();
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    User.create = origUserCreate;
    CampusSettings.findOne = origCampusFindOne;
    CampusSettings.findOneAndUpdate = origCampusFindOneAndUpdate;
    InviteCode.findOne = origInviteFindOne;
    InviteCode.findOneAndUpdate = origInviteFindOneAndUpdate;
    InviteCode.create = origInviteCreate;
    LoginApproval.create = origApprovalCreate;
    LoginApproval.findOne = origApprovalFindOne;
    LoginApproval.findOneAndUpdate = origApprovalFindOneAndUpdate;
  }

  console.log('\n====================================================');
  console.log(`Results: ${passed}/${total} auth test suites passed`);
  console.log('====================================================');
  if (passed !== total) {
    process.exit(1);
  }
}

runTests();
