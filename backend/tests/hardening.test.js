const test = require('node:test');
const { api, call, person } = require('./integration');

test('Helmet headers and malformed JSON', async () => {
  await api.get('/api/health').expect('X-Content-Type-Options', 'nosniff').expect('X-Frame-Options', 'SAMEORIGIN');
  await api.post('/api/reports').type('json').send('{').expect(400);
});

test('only profile PUT accepts larger JSON and form payloads', async () => {
  const user = await person();
  const avatar = 'data:image/png;base64,' + 'A'.repeat(110000);
  for (const type of ['json', 'form']) {
    await api.post('/api/reports').type(type).send({ avatar }).expect(413);
    await api.post('/api/users/profile').type(type).send({ avatar }).expect(413);
    for (const path of ['users/profile', 'users/me']) {
      await api.put('/api/' + path).type(type).send({ avatar }).expect(401);
      await call(user, path, 'put').type(type).send({ avatar }).expect(400);
      await call(user, path, 'put').type(type).send({ avatar: 'A'.repeat(4194304) }).expect(413);
    }
  }
});
