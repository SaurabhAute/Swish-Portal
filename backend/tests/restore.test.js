const test = require('node:test');
const { api, call, person, post, id, assert } = require('./integration');

const Post = require('../models/Post');
const Comment = require('../models/Comment');

test('admin-only removal, listing and restoration preserve comment moderation', async () => {
  const admin = await person({ role: 'admin' });
  const user = await person();
  const item = await post(user);
  const list = 'admin/posts/removed';
  await api.get('/api/' + list).expect(401);
  await call(user, list).expect(403);
  await call(admin, list + '?page=0').expect(400);
  const comments = 'posts/' + item.id + '/comments';
  for (const isRemoved of [false, true]) {
    await Comment.create({ postId: item.id, authorId: user.id, text: String(isRemoved), isRemoved });
  }
  for (const action of ['remove', 'restore']) {
    const path = key => 'admin/posts/' + key + '/' + action;
    const url = path(item.id);
    await api.patch('/api/' + url).expect(401);
    await call(user, url, 'patch').expect(403);
    await call(admin, path('bad'), 'patch').expect(400);
    await call(admin, path(id()), 'patch').expect(404);
    await call(admin, url, 'patch').send({ note: 5, removalReason: 5 }).expect(400);
    await call(admin, url, 'patch').send({ removalReason: 'spam', note: 'reviewed' }).expect(200);
    await call(admin, url, 'patch').expect(400);
    const doc = await Post.findById(item.id).select('+restoreNote');
    const res = await call(admin, list).expect(200);
    if (action === 'remove') {
      assert.equal(res.body.posts[0]._id, item.id);
      assert.equal(String(doc.removedBy), admin.id);
      assert.ok(doc.removedAt);
      assert.equal(doc.removalReason, 'spam');
      await call(user, comments).expect(404);
    } else {
      assert.equal(res.body.posts.length, 0);
      assert.equal(doc.restoreNote, 'reviewed');
      assert.equal(doc.isRemoved, false);
      for (const key of ['removedBy', 'removedAt', 'removalReason']) assert.equal(doc[key], undefined);
      assert.equal((await call(user, comments).expect(200)).body.comments.length, 1);
      assert.ok((await call(user, 'posts').expect(200)).text.includes(item.id));
    }
  }
});
