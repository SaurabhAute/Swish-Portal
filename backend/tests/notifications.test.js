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

function mockUser(id = new mongoose.Types.ObjectId()) {
  return {
    _id: id,
    id: id.toString(),
  };
}

function dispatch(
  router,
  { method = 'GET', url = '/', headers = {}, body = {}, user = null } = {}
) {
  return new Promise((resolve) => {
    let settled = false;

    const done = (status, payload) => {
      if (!settled) {
        settled = true;
        resolve({ status, body: payload });
      }
    };

    const [pathPart, queryString = ''] = url.split('?');
    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([key, value]) => [
        key.toLowerCase(),
        value,
      ])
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

    const res = createMockRes();
    const originalJson = res.json.bind(res);
    const originalSend = res.send.bind(res);

    res.json = (data) => {
      originalJson(data);
      done(res.statusCode, data);
      return res;
    };

    res.send = (data) => {
      originalSend(data);
      done(res.statusCode, data);
      return res;
    };

    router(req, res, (error) => {
      if (error) {
        done(error.statusCode || 500, { message: error.message });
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
    then: (resolve, reject) =>
      Promise.resolve(rows).then(resolve, reject),
  };

  return query;
}

async function withMocks(patches, test) {
  const backups = patches.map(([target, property]) => ({
    target,
    property,
    hadOwn: Object.prototype.hasOwnProperty.call(target, property),
    original: target[property],
  }));

  for (const [target, property, mock] of patches) {
    target[property] = mock;
  }

  try {
    return await test();
  } finally {
    for (let i = backups.length - 1; i >= 0; i--) {
      const { target, property, hadOwn, original } = backups[i];
      if (hadOwn) {
        target[property] = original;
      } else {
        delete target[property];
      }
    }
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('Starting Person 5 Notification Tests');
  console.log('====================================================');

  let passed = 0;
  let total = 0;

  async function runCase(name, test) {
    total++;

    try {
      await test();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (error) {
      console.error(`❌ [FAIL] ${name}: ${error.message}`);
      throw error;
    }
  }

  await runCase(
    'All /api/notifications routes reject unauthenticated requests with 401',
    async () => {
      const getResponse = await dispatch(notificationRoutes, {
        method: 'GET',
        url: '/',
      });

      const readAllResponse = await dispatch(notificationRoutes, {
        method: 'PATCH',
        url: '/read-all',
      });

      const readOneResponse = await dispatch(notificationRoutes, {
        method: 'PATCH',
        url: `/${new mongoose.Types.ObjectId()}/read`,
      });

      assert.strictEqual(getResponse.status, 401);
      assert.strictEqual(readAllResponse.status, 401);
      assert.strictEqual(readOneResponse.status, 401);
    }
  );

  await runCase(
    'Notification schema contains required fields, defaults, and indexes',
    () => {
      const paths = Notification.schema.paths;

      for (const field of [
        'recipient',
        'sender',
        'type',
        'post',
        'comment',
        'isRead',
        'createdAt',
      ]) {
        assert.ok(paths[field], `Schema must have ${field}`);
      }

      const document = new Notification({
        recipient: new mongoose.Types.ObjectId(),
        sender: new mongoose.Types.ObjectId(),
        type: 'like',
        post: new mongoose.Types.ObjectId(),
      });

      assert.strictEqual(document.isRead, false);

      const indexes = Notification.schema.indexes();

      assert.ok(
        indexes.some(
          ([index]) => index.recipient === 1 && index.createdAt === -1
        ),
        'Expected compound index on { recipient: 1, createdAt: -1 }'
      );
    }
  );

  await runCase(
    'createNotification skips self-notifications',
    async () => {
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
    }
  );

  await runCase(
    'toggleLike creates a like notification for the post author',
    async () => {
      const authorId = new mongoose.Types.ObjectId();
      const likerId = new mongoose.Types.ObjectId();
      const postId = new mongoose.Types.ObjectId();
      let notificationPayload = null;

      await withMocks(
        [
          [
            Post,
            'findById',
            async () => ({
              _id: postId,
              authorId,
              isRemoved: false,
              likes: [],
            }),
          ],
          [
            Post,
            'findOneAndUpdate',
            async () => ({
              _id: postId,
              authorId,
              isRemoved: false,
              likes: [likerId],
            }),
          ],
          [
            Notification,
            'create',
            async (document) => {
              notificationPayload = document;
              return document;
            },
          ],
        ],
        async () => {
          const request = {
            params: { id: postId.toString() },
            user: mockUser(likerId),
          };

          const response = createMockRes();

          await toggleLike(request, response);

          assert.strictEqual(response.statusCode, 200);
          assert.ok(
            notificationPayload,
            'Notification should be created on like'
          );
          assert.strictEqual(notificationPayload.type, 'like');
          assert.strictEqual(
            notificationPayload.recipient.toString(),
            authorId.toString()
          );
          assert.strictEqual(
            notificationPayload.sender.toString(),
            likerId.toString()
          );
        }
      );
    }
  );

  await runCase(
    'addComment creates a comment notification for the post author',
    async () => {
      const authorId = new mongoose.Types.ObjectId();
      const commenterId = new mongoose.Types.ObjectId();
      const postId = new mongoose.Types.ObjectId();
      const commentId = new mongoose.Types.ObjectId();
      let notificationPayload = null;

      await withMocks(
        [
          [
            Post,
            'findById',
            async () => ({
              _id: postId,
              authorId,
              isRemoved: false,
            }),
          ],
          [
            Post,
            'findByIdAndUpdate',
            async () => ({
              _id: postId,
            }),
          ],
          [
            Comment,
            'create',
            async (document) => ({
              _id: commentId,
              postId: document.postId,
              authorId: {
                _id: commenterId,
                profile: {
                  firstName: 'Sam',
                  lastName: 'Lee',
                },
              },
              text: document.text,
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
            async (document) => {
              notificationPayload = document;
              return document;
            },
          ],
        ],
        async () => {
          const request = {
            params: { postId: postId.toString() },
            body: { text: 'Nice shot!' },
            user: mockUser(commenterId),
          };

          const response = createMockRes();

          await addComment(request, response);

          assert.strictEqual(response.statusCode, 201);
          assert.ok(
            notificationPayload,
            'Notification should be created on comment'
          );
          assert.strictEqual(notificationPayload.type, 'comment');
          assert.strictEqual(
            notificationPayload.recipient.toString(),
            authorId.toString()
          );
          assert.strictEqual(
            notificationPayload.comment.toString(),
            commentId.toString()
          );
        }
      );
    }
  );

  await runCase(
    'followUser creates a follow notification for the target user',
    async () => {
      const targetId = new mongoose.Types.ObjectId();
      const followerId = new mongoose.Types.ObjectId();
      let notificationPayload = null;

      await withMocks(
        [
          [
            User,
            'findById',
            async () => ({
              _id: targetId,
            }),
          ],
          [
            Follow,
            'create',
            async () => ({
              followerId,
              followingId: targetId,
            }),
          ],
          [
            Follow,
            'countDocuments',
            async () => 1,
          ],
          [
            Notification,
            'create',
            async (document) => {
              notificationPayload = document;
              return document;
            },
          ],
        ],
        async () => {
          const request = {
            params: { id: targetId.toString() },
            user: mockUser(followerId),
          };

          const response = createMockRes();

          await followUser(request, response);

          assert.strictEqual(response.statusCode, 200);
          assert.ok(
            notificationPayload,
            'Notification should be created on follow'
          );
          assert.strictEqual(notificationPayload.type, 'follow');
          assert.strictEqual(
            notificationPayload.recipient.toString(),
            targetId.toString()
          );
          assert.strictEqual(
            notificationPayload.sender.toString(),
            followerId.toString()
          );
        }
      );
    }
  );

  await runCase(
    'GET /api/notifications returns formatted notifications and unreadCount',
    async () => {
      const userId = new mongoose.Types.ObjectId();
      const senderId = new mongoose.Types.ObjectId();
      const notificationId = new mongoose.Types.ObjectId();

      const sampleNotification = {
        _id: notificationId,
        recipient: userId,
        sender: {
          _id: senderId,
          email: 'private@campus.edu',
          profile: {
            firstName: 'Jane',
            lastName: 'Doe',
            avatar: 'https://avatar.jpg',
          },
        },
        type: 'like',
        post: {
          _id: new mongoose.Types.ObjectId(),
          caption: 'Sunset',
          imageUrl: 'https://img.jpg',
        },
        isRead: false,
        createdAt: new Date(),
      };

      await withMocks(
        [
          [
            Notification,
            'find',
            () => createQueryMock([sampleNotification]),
          ],
          [
            Notification,
            'countDocuments',
            async (query) =>
              query && query.isRead === false ? 1 : 1,
          ],
        ],
        async () => {
          const request = {
            query: { limit: '10', page: '1' },
            user: mockUser(userId),
          };

          const response = createMockRes();

          await getNotifications(request, response);

          assert.strictEqual(response.statusCode, 200);
          assert.strictEqual(response.body.unreadCount, 1);
          assert.strictEqual(response.body.notifications.length, 1);
          assert.strictEqual(
            response.body.notifications[0].message,
            'Jane Doe liked your post'
          );
          assert.strictEqual(
            response.body.notifications[0].sender.email,
            undefined
          );
        }
      );
    }
  );

  await runCase(
    'PATCH /api/notifications/:id/read validates ID, handles 404/403, and allows owner',
    async () => {
      const ownerId = new mongoose.Types.ObjectId();
      const otherId = new mongoose.Types.ObjectId();
      const notificationId = new mongoose.Types.ObjectId();

      const invalidResponse = createMockRes();

      await markAsRead(
        {
          params: { id: 'not-a-valid-id' },
          user: mockUser(ownerId),
        },
        invalidResponse
      );

      assert.strictEqual(invalidResponse.statusCode, 400);

      await withMocks(
        [
          [
            Notification,
            'findById',
            async () => null,
          ],
        ],
        async () => {
          const missingResponse = createMockRes();

          await markAsRead(
            {
              params: { id: notificationId.toString() },
              user: mockUser(ownerId),
            },
            missingResponse
          );

          assert.strictEqual(missingResponse.statusCode, 404);
        }
      );

      const mockNotification = {
        _id: notificationId,
        recipient: ownerId,
        isRead: false,
        save: async function () {
          return this;
        },
      };

      await withMocks(
        [
          [
            Notification,
            'findById',
            async () => mockNotification,
          ],
        ],
        async () => {
          const forbiddenResponse = createMockRes();

          await markAsRead(
            {
              params: { id: notificationId.toString() },
              user: mockUser(otherId),
            },
            forbiddenResponse
          );

          assert.strictEqual(forbiddenResponse.statusCode, 403);
          assert.strictEqual(
            forbiddenResponse.body.message,
            'You can only modify your own notifications'
          );
          assert.strictEqual(mockNotification.isRead, false);

          const ownerResponse = createMockRes();

          await markAsRead(
            {
              params: { id: notificationId.toString() },
              user: mockUser(ownerId),
            },
            ownerResponse
          );

          assert.strictEqual(ownerResponse.statusCode, 200);
          assert.strictEqual(ownerResponse.body.notification.isRead, true);
        }
      );
    }
  );

  await runCase(
    'PATCH /api/notifications/read-all marks unread notifications for the current user',
    async () => {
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
          const response = createMockRes();

          await markAllAsRead(
            {
              user: mockUser(userId),
            },
            response
          );

          assert.strictEqual(response.statusCode, 200);
          assert.strictEqual(
            capturedFilter.recipient.toString(),
            userId.toString()
          );
          assert.strictEqual(capturedFilter.isRead, false);
          assert.ok(
            capturedUpdate,
            'Expected update payload passed to updateMany'
          );
          assert.strictEqual(response.body.modifiedCount, 3);
        }
      );
    }
  );

  console.log('====================================================');
  console.log(`Results: ${passed}/${total} test suites passed`);
  console.log('====================================================');
}

runTests().catch((error) => {
  console.error('Fatal test runner error:', error);
  process.exit(1);
});
