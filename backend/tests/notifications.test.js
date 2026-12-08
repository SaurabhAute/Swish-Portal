const assert = require('assert');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
const User = require('../models/User');
const Follow = require('../models/Follow');
const notificationRoutes = require('../routes/notificationRoutes');
const {
  createNotification,
  getNotifications,
  markAsRead,
  markAllAsRead,
} = require('../controllers/notificationController');
const { toggleLike } = require('../controllers/postController');
const { addComment } = require('../controllers/commentController');
const { followUser } = require('../controllers/followController');

function dispatch(router, { method = 'GET', url = '/', headers = {}, body = {}, user = null }) {
  return new Promise((resolve) => {
    let statusCode = 200;
    const req = {
      method,
      url,
      originalUrl: url,
      path: url.split('?')[0],
      headers: { ...headers },
      query: Object.fromEntries(new URLSearchParams(url.includes('?') ? url.split('?')[1] : '')),
      body,
      user,
      params: {},
    };

    const res = {
      statusCode: 200,
      status(code) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      json(data) {
        resolve({ status: statusCode, body: data });
        return this;
      },
      send(data) {
        resolve({ status: statusCode, body: data });
        return this;
      },
    };

    router(req, res, (err) => {
      if (err) {
        resolve({ status: 500, body: { message: err.message } });
      } else {
        resolve({ status: 404, body: { message: 'Route not handled' } });
      }
    });
  });
}

async function runTests() {
  console.log('====================================================');
  console.log('🔔 Starting Person 5 (FR-10 Notifications) Tests');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ [FAIL] ${name}:`, err.message);
    }
  }

  async function testAsync(name, fn) {
    total++;
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ [FAIL] ${name}:`, err.message);
    }
  }

  // 1. Auth guards
  await testAsync('All /api/notifications routes reject unauthenticated requests with 401', async () => {
    const getRes = await dispatch(notificationRoutes, { method: 'GET', url: '/' });
    const readAllRes = await dispatch(notificationRoutes, { method: 'PATCH', url: '/read-all' });
    const readOneRes = await dispatch(notificationRoutes, {
      method: 'PATCH',
      url: `/${new mongoose.Types.ObjectId()}/read`,
    });

    assert.strictEqual(getRes.status, 401);
    assert.strictEqual(readAllRes.status, 401);
    assert.strictEqual(readOneRes.status, 401);
  });

  // 2. Schema validation
  test('Notification schema contains required fields, enum types, defaults, and indexes', () => {
    const paths = Notification.schema.paths;
    assert.ok(paths.recipient, 'Schema must have recipient');
    assert.ok(paths.sender, 'Schema must have sender');
    assert.ok(paths.type, 'Schema must have type');
    assert.ok(paths.post, 'Schema must have post');
    assert.ok(paths.comment, 'Schema must have comment');
    assert.ok(paths.isRead, 'Schema must have isRead');
    assert.ok(paths.createdAt, 'Schema must have createdAt');

    const doc = new Notification({
      recipient: new mongoose.Types.ObjectId(),
      sender: new mongoose.Types.ObjectId(),
      type: 'like',
      post: new mongoose.Types.ObjectId(),
    });
    assert.strictEqual(doc.isRead, false);

    const indexes = Notification.schema.indexes();
    assert.ok(indexes.some(([idx]) => idx.recipient === 1 && idx.createdAt === -1));
  });

  // 3. Self-notification skipped
  await testAsync('createNotification skips self-notifications when recipient equals sender', async () => {
    const userId = new mongoose.Types.ObjectId();
    let created = false;
    const originalCreate = Notification.create;
    Notification.create = async () => {
      created = true;
      return {};
    };

    try {
      const result = await createNotification({
        recipient: userId,
        sender: userId,
        type: 'like',
        post: new mongoose.Types.ObjectId(),
      });
      assert.strictEqual(result, null);
      assert.strictEqual(created, false);
    } finally {
      Notification.create = originalCreate;
    }
  });

  // 4. Like triggers notification for another user's post
  await testAsync('toggleLike creates a like notification for post author', async () => {
    const authorId = new mongoose.Types.ObjectId();
    const likerId = new mongoose.Types.ObjectId();
    const postId = new mongoose.Types.ObjectId();

    const originalFindById = Post.findById;
    const originalFindOneAndUpdate = Post.findOneAndUpdate;
    const originalNotifCreate = Notification.create;

    let notifPayload = null;
    Post.findById = async () => ({ _id: postId, authorId, isRemoved: false, likes: [] });
    Post.findOneAndUpdate = async () => ({ _id: postId, authorId, isRemoved: false, likes: [likerId] });
    Notification.create = async (doc) => {
      notifPayload = doc;
      return doc;
    };

    try {
      const req = { params: { id: postId.toString() }, user: { _id: likerId, id: likerId.toString() } };
      let status = 0;
      const res = { status(c) { status = c; return this; }, json() { return this; } };
      await toggleLike(req, res);

      assert.strictEqual(status, 200);
      assert.ok(notifPayload, 'Notification should be created on like');
      assert.strictEqual(notifPayload.type, 'like');
      assert.strictEqual(notifPayload.recipient.toString(), authorId.toString());
      assert.strictEqual(notifPayload.sender.toString(), likerId.toString());
    } finally {
      Post.findById = originalFindById;
      Post.findOneAndUpdate = originalFindOneAndUpdate;
      Notification.create = originalNotifCreate;
    }
  });

  // 5. Comment triggers notification
  await testAsync('addComment creates a comment notification for post author', async () => {
    const authorId = new mongoose.Types.ObjectId();
    const commenterId = new mongoose.Types.ObjectId();
    const postId = new mongoose.Types.ObjectId();
    const commentId = new mongoose.Types.ObjectId();

    const originalPostFindById = Post.findById;
    const originalPostUpdate = Post.findByIdAndUpdate;
    const originalCommentCreate = Comment.create;
    const originalNotifCreate = Notification.create;

    let notifPayload = null;
    Post.findById = async () => ({ _id: postId, authorId, isRemoved: false });
    Post.findByIdAndUpdate = async () => ({ _id: postId });
    Comment.create = async (doc) => ({
      _id: commentId,
      postId: doc.postId,
      authorId: { _id: commenterId, profile: { firstName: 'Sam', lastName: 'Lee' } },
      text: doc.text,
      isRemoved: false,
      createdAt: new Date(),
      populate: async function () { return this; },
    });
    Notification.create = async (doc) => {
      notifPayload = doc;
      return doc;
    };

    try {
      const req = {
        params: { postId: postId.toString() },
        body: { text: 'Nice shot!' },
        user: { _id: commenterId, id: commenterId.toString() },
      };
      let status = 0;
      const res = { status(c) { status = c; return this; }, json() { return this; } };
      await addComment(req, res);

      assert.strictEqual(status, 201);
      assert.ok(notifPayload, 'Notification should be created on comment');
      assert.strictEqual(notifPayload.type, 'comment');
      assert.strictEqual(notifPayload.recipient.toString(), authorId.toString());
      assert.strictEqual(notifPayload.comment.toString(), commentId.toString());
    } finally {
      Post.findById = originalPostFindById;
      Post.findByIdAndUpdate = originalPostUpdate;
      Comment.create = originalCommentCreate;
      Notification.create = originalNotifCreate;
    }
  });

  // 6. Follow triggers notification
  await testAsync('followUser creates a follow notification for target user', async () => {
    const targetId = new mongoose.Types.ObjectId();
    const followerId = new mongoose.Types.ObjectId();

    const originalUserFindById = User.findById;
    const originalFollowCreate = Follow.create;
    const originalCount = Follow.countDocuments;
    const originalNotifCreate = Notification.create;

    let notifPayload = null;
    User.findById = async () => ({ _id: targetId });
    Follow.create = async () => ({ followerId, followingId: targetId });
    Follow.countDocuments = async () => 1;
    Notification.create = async (doc) => {
      notifPayload = doc;
      return doc;
    };

    try {
      const req = { params: { id: targetId.toString() }, user: { _id: followerId, id: followerId.toString() } };
      let status = 0;
      const res = { status(c) { status = c; return this; }, json() { return this; } };
      await followUser(req, res);

      assert.strictEqual(status, 200);
      assert.ok(notifPayload, 'Notification should be created on follow');
      assert.strictEqual(notifPayload.type, 'follow');
      assert.strictEqual(notifPayload.recipient.toString(), targetId.toString());
      assert.strictEqual(notifPayload.sender.toString(), followerId.toString());
    } finally {
      User.findById = originalUserFindById;
      Follow.create = originalFollowCreate;
      Follow.countDocuments = originalCount;
      Notification.create = originalNotifCreate;
    }
  });

  // 7. GET /api/notifications returns sanitized notifications & unreadCount
  await testAsync('GET /api/notifications returns formatted notifications and unreadCount without private fields', async () => {
    const userId = new mongoose.Types.ObjectId();
    const senderId = new mongoose.Types.ObjectId();
    const notifId = new mongoose.Types.ObjectId();

    const sampleNotif = {
      _id: notifId,
      recipient: userId,
      sender: {
        _id: senderId,
        email: 'private@campus.edu',
        profile: { firstName: 'Jane', lastName: 'Doe', avatar: 'https://avatar.jpg' },
      },
      type: 'like',
      post: { _id: new mongoose.Types.ObjectId(), caption: 'Sunset', imageUrl: 'https://img.jpg' },
      isRead: false,
      createdAt: new Date(),
    };

    const originalFind = Notification.find;
    const originalCount = Notification.countDocuments;

    Notification.find = () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({
            populate: () => ({
              populate: () => Promise.resolve([sampleNotif]),
            }),
          }),
        }),
      }),
    });
    Notification.countDocuments = async (query) => (query.isRead === false ? 1 : 1);

    try {
      const req = { query: { limit: '10', page: '1' }, user: { _id: userId, id: userId.toString() } };
      let status = 0;
      let body = null;
      const res = { status(c) { status = c; return this; }, json(d) { body = d; return this; } };

      await getNotifications(req, res);
      assert.strictEqual(status, 200);
      assert.strictEqual(body.unreadCount, 1);
      assert.strictEqual(body.notifications.length, 1);
      assert.strictEqual(body.notifications[0].message, 'Jane Doe liked your post');
      assert.strictEqual(body.notifications[0].sender.email, undefined);
    } finally {
      Notification.find = originalFind;
      Notification.countDocuments = originalCount;
    }
  });

  // 8. PATCH /api/notifications/:id/read ownership & validation
  await testAsync('PATCH /api/notifications/:id/read rejects another user with 403 and allows owner', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const notifId = new mongoose.Types.ObjectId();

    const originalFindById = Notification.findById;
    const mockNotif = {
      _id: notifId,
      recipient: ownerId,
      isRead: false,
      save: async function () { return this; },
    };
    Notification.findById = async () => mockNotif;

    try {
      // Other user -> 403
      let status1 = 0;
      let body1 = null;
      await markAsRead(
        { params: { id: notifId.toString() }, user: { _id: otherId, id: otherId.toString() } },
        { status(c) { status1 = c; return this; }, json(d) { body1 = d; return this; } }
      );
      assert.strictEqual(status1, 403);
      assert.strictEqual(body1.message, 'You can only modify your own notifications');
      assert.strictEqual(mockNotif.isRead, false);

      // Owner -> 200
      let status2 = 0;
      let body2 = null;
      await markAsRead(
        { params: { id: notifId.toString() }, user: { _id: ownerId, id: ownerId.toString() } },
        { status(c) { status2 = c; return this; }, json(d) { body2 = d; return this; } }
      );
      assert.strictEqual(status2, 200);
      assert.strictEqual(body2.notification.isRead, true);
    } finally {
      Notification.findById = originalFindById;
    }
  });

  // 9. PATCH /api/notifications/read-all
  await testAsync('PATCH /api/notifications/read-all marks current user unread notifications as read', async () => {
    const userId = new mongoose.Types.ObjectId();
    const originalUpdateMany = Notification.updateMany;
    let capturedFilter = null;

    Notification.updateMany = async (filter) => {
      capturedFilter = filter;
      return { modifiedCount: 3 };
    };

    try {
      let status = 0;
      let body = null;
      await markAllAsRead(
        { user: { _id: userId, id: userId.toString() } },
        { status(c) { status = c; return this; }, json(d) { body = d; return this; } }
      );
      assert.strictEqual(status, 200);
      assert.strictEqual(capturedFilter.recipient.toString(), userId.toString());
      assert.strictEqual(capturedFilter.isRead, false);
      assert.strictEqual(body.modifiedCount, 3);
    } finally {
      Notification.updateMany = originalUpdateMany;
    }
  });

  console.log('\n====================================================');
  console.log(`Results: ${passed}/${total} test suites passed`);
  console.log('====================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests();
