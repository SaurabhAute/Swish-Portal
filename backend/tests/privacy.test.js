const test = require('node:test');
const { api, call, person, post, id, assert } = require('./integration');

test('public profiles and populated summaries never expose private fields', async () => {
  const viewer = await person();
  const author = await person();
  const item = await post(author);
  await call(author, 'users/' + viewer.id + '/follow', 'post').expect(200);
  await call(viewer, 'users/' + author.id + '/follow', 'post').expect(200);
  await call(author, 'posts/' + item.id + '/comments', 'post').send({ text: 'Hello' }).expect(201);
  const profile = 'users/' + author.id;
  for (const path of ['users', profile, profile + '/followers', profile + '/following',
    'posts', 'posts/user/' + author.id, 'posts/' + item.id + '/comments',
    'explore/users', 'explore/trending', 'notifications']) {
    await api.get('/api/' + path).expect(401);
    const res = await call(viewer, path).expect(200);
    assert.match(res.text, /Alice/);
    assert.doesNotMatch(res.text, /email|phone|password|device|token|@example/i);
  }
  await call(viewer, 'users/bad').expect(400);
  await call(viewer, 'users/' + id()).expect(404);
});

test('literal name search and bounded pagination', async () => {
  const viewer = await person();
  await Promise.all(Array.from({ length: 51 }, () => person()));
  for (const path of ['users', 'explore/users']) {
    for (const search of ['(.*', '@example']) {
      assert.equal((await call(viewer, path).query({ search }).expect(200)).body.users.length, 0);
    }
    for (const [limit, count] of [[999, 50], [0, 1]]) {
      const res = await call(viewer, path).query({ search: 'campus', limit }).expect(200);
      assert.equal(res.body.users.length, count);
    }
  }
});

test('disabled users are absent from discovery, search and trending', async () => {
  const viewer = await person();
  const disabled = await person({ isDisabled: true, profile: { firstName: 'Hidden' } });
  await post(disabled);
  for (const path of ['users', 'explore/users', 'explore/trending']) {
    for (const search of ['', 'Hidden']) {
      const res = await call(viewer, path).query({ search }).expect(200);
      assert.ok(!res.text.includes(disabled.id));
      assert.doesNotMatch(res.text, /Hidden/);
    }
  }
});
