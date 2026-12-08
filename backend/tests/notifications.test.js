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

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    send(data) {
      this.body = data;
      return this;
    },
  };
}

function matchRouteParams(routePath, actualPath) {
  const routeParts = routePath.split('/').filter(Boolean);
  const actualParts = actualPath.split('/').filter(Boolean);
  if (routeParts.length !== actualParts.length) return null;

  const params = {};
  for (let i = 0; i < routeParts.length; i++) {
    if (routeParts[i].startsWith(':')) {
      params[routeParts[i].slice(1)] = decodeURIComponent(actualParts[i]);
    } else if (routeParts[i] !== actualParts[i]) {
      return null;
    }
  }
  return params;
}

function dispatch(router, { method = 'GET', url = '/', headers = {}, body = {}, user = null }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (status, payload) => {
      if (!settled) {
        settled = true;
        resolve({ status, body: payload });
      }
    };

    const queryIndex = url.indexOf('?');
    const pathPart = queryIndex >= 0 ? url.slice(0, queryIndex) : url;
    const queryString = queryIndex >= 0 ? url.slice(queryIndex + 1) : '';

    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );

    const req = {
      method: method.toUpperCase(),
      url,
      originalUrl: url,
      path: pathPart,
      headers: normalizedHeaders,
      header(name) {
        return this.headers[String(name).toLowerCase()];
      },
      get(name) {
        return this.header(name);
      },
      query: Object.fromEntries(new URLSearchParams(queryString)),
      body,
      user,
      params: {},
    };

    if (Array.isArray(router.stack)) {
      for (const layer of router.stack) {
        if (layer.route && layer.route.methods[req.method.toLowerCase()]) {
          const matched = matchRouteParams(layer.route.path, pathPart);
          if (matched) {
            req.params = matched;
            break;
          }
        }
      }
    }

    const res = createMockRes();
    const origJson = res.json.bind(res);
    const origSend = res.send.bind(res);

    res.json = (data) => {
      origJson(data);
      done(res.statusCode, data);
      return res;
    };

    res.send = (data) => {
      origSend(data);
      done(res.statusCode, data);
      return res;
    };

    router(req, res, (err) => {
      if (err) {
        done(err.statusCode || 500, { message: err.message });
      } else {
        done(404, { message: 'Route not handled' });
      }
    });
  });
}

function createQueryMock(rows) {
  const query = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    populate: () => query,
    select: () => query,
    lean: () => query,
    exec: () => Promise.resolve(rows),
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
  };
  return query;
}

async function withMocks(patches, fn) {
  const backups = patches.map(([target, prop]) => ({
    target,
    prop,
    original: target[prop],
  }));

  for (const [target, prop, mockFn] of patches) {
    target[prop] = mockFn;
  }

  try {
    return await fn();
  } finally {
    for (const { target, prop, original } of backups) {
      target[prop] = original;
    }
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('🔔 Starting Person 5 (FR-10 Notifications) Tests');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;

  async function runCase(name, fn) {
    total++;
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ [FAIL] ${name}: ${err.message}`);
    }
  }

  // 1. Auth guards
  await runCase('All /api/notifications routes reject unauthenticated requests with 401', async () => {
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
  await runCase('Notification schema contains required fields, defaults, and indexes', () => {
    const paths = Notification.schema.paths;
    for (const field of ['recipient', 'sender', 'type', 'post', 'comment', 'isRead', 'createdAt']) {
      assert.ok(paths[field], `Schema must have ${field}`);
    }

    const doc = new Notification({
      recipient: new mongoose.Types.ObjectId(),
      sender: new mongoose.Types.ObjectId(),
      type: 'like',
      post: new mongoose.Types.ObjectId(),
    });
    assert.strictEqual(doc.isRead, false);

    const indexes = Notification.schema.indexes();
    assert.ok(
      indexes.some(([idx]) => idx.recipient === 1 && idx.createdAt === -1),
      'Expected compound index on { recipient: 1, createdAt: -1 }'
    );
  });

  // 3. Self-notification skipped
  await runCase('createNotification skips self-notifications when recipient equals sender', async () => {
    const userId = new mongoose.Types.ObjectId();
    let created = false;

    await withMocks(
      [
        [
          Notification,
          'create',
          async () => {
            created = true;
            return {};
          },
        ],
      ],
      async () => {
        const result = await createNotification({
          recipient: userId,
          sender: userId,
          type: 'like',
          post: new mongoose.Types.ObjectId(),
        });
        assert.strictEqual(result, null);
        assert.strictEqual(created, false);
      }
    );
  });

  // 4. Like triggers notification for another user's post
  await runCase('toggleLike creates a like notification for post author', async () => {
    const authorId = new mongoose.Types.ObjectId();
    const likerId = new mongoose.Types.ObjectId();
    const postId = new mongoose.Types.ObjectId();
    let notifPayload = null;

    await withMocks(
      [
        [Post, 'findById', async () => ({ _id: postId, authorId, isRemoved: false, likes: [] })],
        [
          Post,
          'findOneAndUpdate',
          async () => ({ _id: postId, authorId, isRemoved: false, likes: [likerId] }),
        ],
        [
          Notification,
          'create',
          async (doc) => {
            notifPayload = doc;
            return doc;
          },
        ],
      ],
      async () => {
        const req = {
          params: { id: postId.toString() },
          user: { _id: likerId, id: likerId.toString() },
        };
        const res = createMockRes();
        await toggleLike(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.ok(notifPayload, 'Notification should be created on like');
        assert.strictEqual(notifPayload.type, 'like');
        assert.strictEqual(notifPayload.recipient.toString(), authorId.toString());
        assert.strictEqual(notifPayload.sender.toString(), likerId.toString());
      }
    );
  });

  // 5. Comment triggers notification
  await runCase('addComment creates a comment notification for post author', async () => {
    const authorId = new mongoose.Types.ObjectId();
    const commenterId = new mongoose.Types.ObjectId();
    const postId = new mongoose.Types.ObjectId();
    const commentId = new mongoose.Types.ObjectId();
    let notifPayload = null;

    await withMocks(
      [
        [Post, 'findById', async () => ({ _id: postId, authorId, isRemoved: false })],
        [Post, 'findByIdAndUpdate', async () => ({ _id: postId })],
        [
          Comment,
          'create',
          async (doc) => ({
            _id: commentId,
            postId: doc.postId,
            authorId: { _id: commenterId, profile: { firstName: 'Sam', lastName: 'Lee' } },
            text: doc.text,
            isRemoved: false,
            createdAt: new Date(),
            populate: async function () {
              return this;
            },
          }),
        ],
        [
          Notification,
          'create',
          async (doc) => {
            notifPayload = doc;
            return doc;
          },
        ],
      ],
      async () => {
        const req = {
          params: { postId: postId.toString() },
          body: { text: 'Nice shot!' },
          user: { _id: commenterId, id: commenterId.toString() },
        };
        const res = createMockRes();
        await addComment(req, res);

        assert.strictEqual(res.statusCode, 201);
        assert.ok(notifPayload, 'Notification should be created on comment');
        assert.strictEqual(notifPayload.type, 'comment');
        assert.strictEqual(notifPayload.recipient.toString(), authorId.toString());
        assert.strictEqual(notifPayload.comment.toString(), commentId.toString());
      }
    );
  });

  // 6. Follow triggers notification
  await runCase('followUser creates a follow notification for target user', async () => {
    const targetId = new mongoose.Types.ObjectId();
    const followerId = new mongoose.Types.ObjectId();
    let notifPayload = null;

    await withMocks(
      [
        [User, 'findById', async () => ({ _id: targetId })],
        [Follow, 'create', async () => ({ followerId, followingId: targetId })],
        [Follow, 'countDocuments', async () => 1],
        [
          Notification,
          'create',
          async (doc) => {
            notifPayload = doc;
            return doc;
          },
        ],
      ],
      async () => {
        const req = {
          params: { id: targetId.toString() },
          user: { _id: followerId, id: followerId.toString() },
        };
        const res = createMockRes();
        await followUser(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.ok(notifPayload, 'Notification should be created on follow');
        assert.strictEqual(notifPayload.type, 'follow');
        assert.strictEqual(notifPayload.recipient.toString(), targetId.toString());
        assert.strictEqual(notifPayload.sender.toString(), followerId.toString());
      }
    );
  });

  // 7. GET /api/notifications returns sanitized notifications & unreadCount
  await runCase('GET /api/notifications returns formatted notifications and unreadCount without private fields', async () => {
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

    await withMocks(
      [
        [Notification, 'find', () => createQueryMock([sampleNotif])],
        [Notification, 'countDocuments', async (query) => (query && query.isRead === false ? 1 : 1)],
      ],
      async () => {
        const req = {
          query: { limit: '10', page: '1' },
          user: { _id: userId, id: userId.toString() },
        };
        const res = createMockRes();

        await getNotifications(req, res);
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.body.unreadCount, 1);
        assert.strictEqual(res.body.notifications.length, 1);
        assert.strictEqual(res.body.notifications[0].message, 'Jane Doe liked your post');
        assert.strictEqual(res.body.notifications[0].sender.email, undefined);
      }
    );
  });

  // 8. PATCH /api/notifications/:id/read validation, 404, ownership (403), and owner update (200)
  await runCase('PATCH /api/notifications/:id/read validates id, handles 404/403, and allows owner', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const notifId = new mongoose.Types.ObjectId();

    // Invalid ID -> 400
    const badRes = createMockRes();
    await markAsRead(
      { params: { id: 'not-a-valid-id' }, user: { _id: ownerId, id: ownerId.toString() } },
      badRes
    );
    assert.strictEqual(badRes.statusCode, 400);

    // Missing notification -> 404
    await withMocks([[Notification, 'findById', async () => null]], async () => {
      const missingRes = createMockRes();
      await markAsRead(
        { params: { id: notifId.toString() }, user: { _id: ownerId, id: ownerId.toString() } },
        missingRes
      );
      assert.strictEqual(missingRes.statusCode, 404);
    });

    // Existing notification: 403 for non-owner, 200 for owner
    const mockNotif = {
      _id: notifId,
      recipient: ownerId,
      isRead: false,
      save: async function () {
        return this;
      },
    };

    await withMocks([[Notification, 'findById', async () => mockNotif]], async () => {
      const res1 = createMockRes();
      await markAsRead(
        { params: { id: notifId.toString() }, user: { _id: otherId, id: otherId.toString() } },
        res1
      );
      assert.strictEqual(res1.statusCode, 403);
      assert.strictEqual(res1.body.message, 'You can only modify your own notifications');
      assert.strictEqual(mockNotif.isRead, false);

      const res2 = createMockRes();
      await markAsRead(
        { params: { id: notifId.toString() }, user: { _id: ownerId, id: ownerId.toString() } },
        res2
      );
      assert.strictEqual(res2.statusCode, 200);
      assert.strictEqual(res2.body.notification.isRead, true);
    });
  });

  // 9. PATCH /api/notifications/read-all
  await runCase('PATCH /api/notifications/read-all marks current user unread notifications as read', async () => {
    const userId = new mongoose.Types.ObjectId();
    let capturedFilter = null;
    let capturedUpdate = null;

    await withMocks(
      [
        [
          Notification,
          'updateMany',
          async (filter, update) => {
            capturedFilter = filter;
            capturedUpdate = update;
            return { modifiedCount: 3 };
          },
        ],
      ],
      async () => {
        const res = createMockRes();
        await markAllAsRead({ user: { _id: userId, id: userId.toString() } }, res);
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(capturedFilter.recipient.toString(), userId.toString());
        assert.strictEqual(capturedFilter.isRead, false);
        assert.ok(capturedUpdate, 'Expected update payload passed to updateMany');
        assert.strictEqual(res.body.modifiedCount, 3);
      }
    );
  });

  console.log('\n====================================================');
  console.log(`Results: ${passed}/${total} test suites passed`);
  console.log('====================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
