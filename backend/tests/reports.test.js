const test = require('node:test');
const { api, call, person, post, id, assert } = require('./integration');

const Report = require('../models/Report');

test('report validation, duplicates, filtering and old records', async () => {
  const author = await person();
  const viewer = await person();
  const admin = await person({ role: 'admin' });
  const item = await post(author);
  const submit = data => call(viewer, 'reports', 'post').send({ postId: item.id, ...data });
  await api.post('/api/reports').expect(401);
  await api.get('/api/admin/reports').expect(401);
  await call(viewer, 'admin/reports').expect(403);
  await call(admin, 'admin/reports?reason=bad').expect(400);
  for (const data of [{}, { reason: 'bad' }, { reason: 'spam', details: 5 },
    { reason: 'spam', details: 'x'.repeat(301) }, { reason: 'spam', postId: 'bad' }]) {
    await submit(data).expect(400);
  }
  await submit({ reason: 'spam', postId: id() }).expect(404);
  await submit({ reason: 'harassment', details: 'x'.repeat(300) }).expect(201);
  await submit({ reason: 'spam' }).expect(409);
  await Report.collection.insertOne({ postId: item._id, reportedBy: item.authorId, description: 'legacy' });
  for (const [reason, details] of [['other', 'legacy'], ['harassment', 'x'.repeat(300)]]) {
    const res = await call(admin, 'admin/reports').query({ reason }).expect(200);
    assert.equal(res.body.count, 1);
    assert.equal(res.body.reports[0].reason, reason);
    assert.equal(res.body.reports[0].details, details);
    assert.doesNotMatch(res.text, /email|phone|password|device/i);
  }
});
