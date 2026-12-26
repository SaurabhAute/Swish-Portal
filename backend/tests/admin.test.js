const test = require('node:test');
const { api, call, person, post, id, assert } = require('./integration');

const router = require('../routes/adminRoutes');

test('every registered admin route rejects anonymous and ordinary users', async () => {
  const viewer = await person();
  const routes = router.stack.filter(layer => layer.route);
  assert.ok(routes.length >= 13);
  for (const { route } of routes) {
    const path = 'admin' + route.path.replace(':id', id());
    for (const method of Object.keys(route.methods)) {
      await api[method]('/api/' + path).expect(401);
      await call(viewer, path, method).expect(403);
    }
  }
});

test('AC-06 removal hides a previously visible post across all three views', async () => {
  const admin = await person({ role: 'admin' });
  const author = await person();
  const item = await post(author);
  const visible = async expected => {
    for (const path of ['posts', 'posts/user/' + author.id, 'explore/trending']) {
      const res = await call(author, path).expect(200);
      assert.equal(res.body.posts.some(row => row._id === item.id), expected, path);
    }
  };
  await visible(true);
  await call(admin, 'admin/posts/' + item.id + '/remove', 'patch').expect(200);
  await visible(false);
});

test('report submission, admin review and status validation', async () => {
  const admin = await person({ role: 'admin' });
  const author = await person();
  const viewer = await person();
  const item = await post(author);
  const result = await call(viewer, 'reports', 'post').send({ postId: item.id, reason: 'spam' }).expect(201);
  const key = result.body.report._id;
  const list = await call(admin, 'admin/reports?status=pending').expect(200);
  assert.ok(list.body.reports.some(row => row._id === key));
  const update = (target, status) => call(admin, 'admin/reports/' + target + '/status', 'patch').send({ status });
  await update('bad', 'resolved').expect(400);
  await update(id(), 'resolved').expect(404);
  await update(key, 'bad').expect(400);
  assert.equal((await update(key, 'resolved').expect(200)).body.report.status, 'resolved');
});

test('admin status changes and lists protect contacts and exclude disabled users from discovery', async () => {
  const admin = await person({ role: 'admin' });
  const viewer = await person();
  const target = await person({ profile: { firstName: 'Hidden', phone: 'private' } });
  const update = key => call(admin, 'admin/users/' + key + '/status', 'patch').send({ isDisabled: true });
  await update('bad').expect(400);
  await update(id()).expect(404);
  await update((await person({ role: 'admin' })).id).expect(403);
  const changed = await update(target.id).expect(200);
  assert.doesNotMatch(changed.text, /email|phone|private/i);
  const roster = await call(admin, 'admin/users?search=Hidden').expect(200);
  assert.equal(roster.body.users[0].isDisabled, true);
  assert.doesNotMatch(roster.text, /email|phone|private/i);
  for (const path of ['users', 'explore/users', 'explore/users?search=Hidden']) {
    const res = await call(viewer, path).expect(200);
    assert.doesNotMatch(res.text, /email|phone|private|Hidden/i);
    assert.ok(!res.text.includes(target.id));
  }
});
