const test = require('node:test');
const mongoose = require('mongoose');
const { api, call, person, mail, assert, User } = require('./integration');
const CampusSettings = require('../models/CampusSettings');
const InviteCode = require('../models/InviteCode');
const googleAuth = require('../services/googleAuth');
const mailer = require('../services/mailer');
const { resetAllRateLimiters } = require('../middleware/rateLimiter');

test('campus allowlist rejects wildcards, honors empty DB override, and blocks suffix tricks', async () => {
  const admin = await person({ role: 'admin' });
  const origEnv = process.env.ALLOWED_EMAIL_DOMAINS;

  try {
    // Even in test/dev mode, wildcard '*' in env is rejected
    process.env.ALLOWED_EMAIL_DOMAINS = '*,campus.edu';
    await CampusSettings.deleteMany({});

    // Exact match allowed
    await api.post('/api/auth/register').send({
      email: '  Student@CAMPUS.EDU ',
      password: 'Password1!',
      firstName: 'Sam',
    }).expect(202);

    // Similar-looking suffix & subdomain rejected (403)
    for (const badEmail of ['a@evilcampus.edu', 'a@sub.campus.edu', 'a@gmail.com', 'not-an-email']) {
      const expectedStatus = badEmail === 'not-an-email' ? 400 : 403;
      await api.post('/api/auth/register').send({
        email: badEmail,
        password: 'Password1!',
        firstName: 'Bad',
      }).expect(expectedStatus);
    }

    // Empty database CampusSettings overrides non-empty ALLOWED_EMAIL_DOMAINS
    await call(admin, 'admin/campus-settings', 'put').send({ allowedDomains: [] }).expect(200);
    const settingsRes = await call(admin, 'admin/campus-settings').expect(200);
    assert.deepEqual(settingsRes.body.allowedDomains, []);
    assert.equal(settingsRes.body.source, 'database');

    await api.post('/api/auth/register').send({
      email: 'blocked@campus.edu',
      password: 'Password1!',
      firstName: 'Blocked',
    }).expect(403);

    // Admin rejects wildcard and malformed domain lists
    await call(admin, 'admin/campus-settings', 'put').send({ allowedDomains: ['*'] }).expect(400);
    await call(admin, 'admin/campus-settings', 'put').send({ allowedDomains: ['bad domain'] }).expect(400);

    // Valid update normalizes case, leading @, and duplicates
    const updated = await call(admin, 'admin/campus-settings', 'put')
      .send({ allowedDomains: [' @Example.EDU ', 'example.edu'] })
      .expect(200);
    assert.deepEqual(updated.body.allowedDomains, ['example.edu']);
  } finally {
    process.env.ALLOWED_EMAIL_DOMAINS = origEnv;
    await CampusSettings.deleteMany({});
  }
});

test('invitations: 48h default, recipient binding, masking, concurrency, revocation, and rollback', async () => {
  resetAllRateLimiters();
  const admin = await person({ role: 'admin' });
  await CampusSettings.create({ key: 'default', allowedDomains: ['campus.edu'] });

  try {
    // Create single-use recipient-bound invite (default 48h expiry)
    const createRes = await call(admin, 'admin/invite-codes', 'post').send({
      allowedEmail: 'Teammate@OtherCollege.EDU',
      note: 'Demo teammate',
    }).expect(201);

    const created = createRes.body.inviteCode;
    assert.ok(created.code);
    assert.equal(created.maxUses, 1);
    assert.equal(created.allowedEmail, 'teammate@othercollege.edu');
    const hoursUntilExpiry = (new Date(created.expiresAt).getTime() - Date.now()) / 3600000;
    assert.ok(hoursUntilExpiry > 47 && hoursUntilExpiry <= 48.1);

    // List endpoint masks code and never leaks raw secret
    const listRes = await call(admin, 'admin/invite-codes').expect(200);
    const listed = listRes.body.inviteCodes.find((item) => item._id === created._id);
    assert.ok(listed);
    assert.equal(listed.code, undefined);
    assert.ok(listed.codePreview.includes('••••'));

    // Wrong recipient cannot redeem
    await api.post('/api/auth/register').send({
      email: 'wrongperson@othercollege.edu',
      password: 'Password1!',
      inviteCode: created.code,
    }).expect(403);

    // Simultaneous claims on single-use invite: only 1 succeeds
    const [r1, r2] = await Promise.all([
      api.post('/api/auth/register').send({
        email: 'teammate@othercollege.edu',
        password: 'Password1!',
        inviteCode: created.code,
      }),
      api.post('/api/auth/register').send({
        email: 'teammate@othercollege.edu',
        password: 'Password1!',
        inviteCode: created.code,
      }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [202, 403]);

    // Verify OTP activates teammate
    await api.post('/api/auth/verify-email').send({
      email: 'teammate@othercollege.edu',
      code: mail.code,
    }).expect(200);

    // Exhausted invite cannot be reused
    await api.post('/api/auth/register').send({
      email: 'teammate2@othercollege.edu',
      password: 'Password1!',
      inviteCode: created.code,
    }).expect(403);

    // Revoked invite fails
    const revRes = await call(admin, 'admin/invite-codes', 'post').send({ maxUses: 2 }).expect(201);
    await call(admin, `admin/invite-codes/${revRes.body.inviteCode._id}/revoke`, 'patch').expect(200);
    await api.post('/api/auth/register').send({
      email: 'someone@gmail.com',
      password: 'Password1!',
      inviteCode: revRes.body.inviteCode.code,
    }).expect(403);

    // Expired invite fails
    const expInvite = await InviteCode.create({
      code: 'EXPIRED-48H',
      maxUses: 1,
      expiresAt: new Date(Date.now() - 60000),
    });
    await api.post('/api/auth/register').send({
      email: 'someone@gmail.com',
      password: 'Password1!',
      inviteCode: expInvite.code,
    }).expect(403);

    // Legacy invite (no allowedEmail, no expiresAt) still works, and mail failure rolls back BOTH usedCount AND pending user, allowing immediate retry
    const legacy = await InviteCode.create({ code: 'LEGACY-OK', maxUses: 1, expiresAt: null });
    const origMail = mailer.sendVerificationCodeEmail;
    mailer.sendVerificationCodeEmail = async () => { throw new Error('SMTP down'); };
    await api.post('/api/auth/register').send({
      email: 'retry@gmail.com',
      password: 'Password1!',
      inviteCode: legacy.code,
    }).expect(500);
    mailer.sendVerificationCodeEmail = origMail;

    const afterFailInvite = await InviteCode.findById(legacy._id).lean();
    assert.equal(afterFailInvite.usedCount, 0);
    const orphanedUser = await User.findOne({ email: 'retry@gmail.com' }).lean();
    assert.equal(orphanedUser, null);

    // Immediate retry succeeds without 60s cooldown lock
    await api.post('/api/auth/register').send({
      email: 'retry@gmail.com',
      password: 'Password1!',
      inviteCode: legacy.code,
    }).expect(202);
    await api.post('/api/auth/verify-email').send({
      email: 'retry@gmail.com',
      code: mail.code,
    }).expect(200);

    // Concurrent multi-use invite (maxUses: 2) under 3 simultaneous claims -> 2 succeed, 1 fails
    resetAllRateLimiters();
    const multiInvite = await InviteCode.create({ code: 'MULTI-2', maxUses: 2 });
    const multiResults = await Promise.all([
      api.post('/api/auth/register').send({ email: 'm1@gmail.com', password: 'Password1!', inviteCode: multiInvite.code }),
      api.post('/api/auth/register').send({ email: 'm2@gmail.com', password: 'Password1!', inviteCode: multiInvite.code }),
      api.post('/api/auth/register').send({ email: 'm3@gmail.com', password: 'Password1!', inviteCode: multiInvite.code }),
    ]);
    const multiStatuses = multiResults.map((r) => r.status).sort();
    assert.deepEqual(multiStatuses, [202, 202, 403]);
  } finally {
    await CampusSettings.deleteMany({});
    await InviteCode.deleteMany({});
  }
});

test('googleLogin cannot activate an existing unverified outside account without valid invite', async () => {
  resetAllRateLimiters();
  await CampusSettings.create({ key: 'default', allowedDomains: ['campus.edu'] });
  const origVerify = googleAuth.verifyGoogleToken;
  try {
    await User.collection.insertOne({
      _id: new mongoose.Types.ObjectId(),
      email: 'unverified_outsider@gmail.com',
      passwordHash: 'hash',
      role: 'user',
      isEmailVerified: false,
      verificationMethod: 'domain',
    });

    googleAuth.verifyGoogleToken = async () => ({
      googleId: 'g-outside',
      email: 'unverified_outsider@gmail.com',
      firstName: 'Out',
      lastName: 'Sider',
      avatar: '',
    });

    await api.post('/api/auth/google').send({ accessToken: 'tok' }).expect(403);
    const check = await User.findOne({ email: 'unverified_outsider@gmail.com' }).lean();
    assert.equal(check.isEmailVerified, false);

    // Existing unverified outside account WITH valid recipient-bound invite succeeds via Google and consumes invite
    const gInvite = await InviteCode.create({
      code: 'GOOGLE-INV-1',
      allowedEmail: 'unverified_outsider@gmail.com',
      maxUses: 1,
    });
    const gOk = await api.post('/api/auth/google').send({
      accessToken: 'tok',
      inviteCode: gInvite.code,
    }).expect(200);
    assert.ok(gOk.body.token);
    const updatedInvite = await InviteCode.findById(gInvite._id).lean();
    assert.equal(updatedInvite.usedCount, 1);

    // Mismatched googleId for already linked account is rejected (403)
    googleAuth.verifyGoogleToken = async () => ({
      googleId: 'g-different-attacker',
      email: 'unverified_outsider@gmail.com',
      firstName: 'Attacker',
      lastName: 'X',
      avatar: '',
    });
    await api.post('/api/auth/google').send({ accessToken: 'tok' }).expect(403);
  } finally {
    googleAuth.verifyGoogleToken = origVerify;
    await CampusSettings.deleteMany({});
    await InviteCode.deleteMany({});
  }
});

test('non-admin roles (user, student, faculty) are blocked from all campus management endpoints', async () => {
  for (const role of ['user', 'student', 'faculty']) {
    const member = await person({ role });
    await call(member, 'admin/campus-settings').expect(403);
    await call(member, 'admin/campus-settings', 'put').send({ allowedDomains: ['evil.edu'] }).expect(403);
    await call(member, 'admin/invite-codes').expect(403);
    await call(member, 'admin/invite-codes', 'post').send({ maxUses: 1 }).expect(403);
    await call(member, `admin/invite-codes/${new mongoose.Types.ObjectId()}/revoke`, 'patch').expect(403);
  }
});
