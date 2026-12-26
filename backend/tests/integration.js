const { before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const jwt = require('jsonwebtoken');

Object.assign(process.env, {
  NODE_ENV: 'test', JWT_SECRET: 'integration-only', FRONTEND_URL: 'http://localhost:5173',
  ALLOWED_EMAIL_DOMAINS: 'example.com', LOGIN_APPROVAL: 'false', TURNSTILE_SECRET_KEY: '',
  SMTP_HOST: 'smtp.invalid', SMTP_USER: 'fake', SMTP_PASS: 'fake', GOOGLE_CLIENT_ID: 'fake',
  CLOUDINARY_CLOUD_NAME: 'fake', CLOUDINARY_API_KEY: 'fake', CLOUDINARY_API_SECRET: 'fake',
});

const mail = {};
const capture = async data => Object.assign(mail, data);
const offline = () => { throw new Error('Unexpected external call'); };
Object.assign(require('../services/mailer'), {
  sendVerificationCodeEmail: capture, sendLoginApprovalEmail: capture, sendPasswordResetEmail: capture,
});
require('../services/googleAuth').verifyGoogleToken = offline;
require('../middleware/verifyTurnstile').verifyTurnstile = (req, res, next) => next();
Object.assign(require('../config/cloudinary').uploader, { upload: offline, upload_stream: offline, destroy: offline });
const api = require('supertest')(require('../server'));
const User = require('../models/User');
const Post = require('../models/Post');
const id = () => new mongoose.Types.ObjectId().toString();
let db;
before(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
});
after(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

async function person(data = {}) {
  const _id = new mongoose.Types.ObjectId();
  await User.collection.insertOne({
    _id, email: _id + '@example.com', role: 'user', passwordHash: 'fixture-only', isEmailVerified: true,
    profile: { firstName: 'Alice', lastName: 'Campus', phone: 'private' }, ...data,
  });
  return { id: String(_id), token: jwt.sign({ id: String(_id) }, process.env.JWT_SECRET) };
}

const call = (user, path, method = 'get') => api[method]('/api/' + path).auth(user.token, { type: 'bearer' });
const post = user => Post.create({ authorId: user.id, imageUrl: 'https://example.com/p', imagePublicId: id() });
module.exports = { api, call, person, post, id, mail, assert, User };
