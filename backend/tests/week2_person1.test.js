const test = require('node:test');
const { api, mail, assert } = require('./integration');

test('registration, OTP, login, protected profile and password lifecycle', async () => {
  const email = 'alice@example.com';
  const password = 'Campus!Glass72';
  const newPassword = 'Forest!Leaf78';
  const reset = 'Sky!Mountain56';
  const login = value => api.post('/api/auth/login').send({ email, password: value });
  await api.post('/api/auth/register').send({ email, password, firstName: 'Alice', lastName: 'Tester' }).expect(202);
  await api.post('/api/auth/verify-email').send({ email, code: mail.code }).expect(200);
  const { body } = await login(password).expect(200);
  const auth = 'Bearer ' + body.token;
  const profile = '/api/users/profile';
  const me = await api.get(profile).set('Authorization', auth).expect(200);
  assert.equal(me.body.user.email, email);
  const updated = await api.put(profile).set('Authorization', auth)
    .send({ firstName: 'Updated', lastName: 'Tester', bio: 'Hello', phone: '1234567890' }).expect(200);
  assert.equal(updated.body.user.profile.bio, 'Hello');
  assert.equal(updated.body.user.profile.firstName, 'Updated');
  await api.get('/api/users/' + me.body.user._id).set('Authorization', auth).expect(200);
  await api.put('/api/users/change-password').set('Authorization', auth)
    .send({ currentPassword: password, newPassword }).expect(200);
  await login(password).expect(401);
  await login(newPassword).expect(200);
  const forgot = await api.post('/api/auth/forgot-password').send({ email }).expect(200);
  assert.equal(forgot.body.resetToken, undefined);
  await api.post('/api/auth/reset-password/' + mail.resetUrl.split('/').pop()).send({ password: reset }).expect(200);
  const fresh = await login(reset).expect(200);
  await api.delete(profile).set('Authorization', 'Bearer ' + fresh.body.token).expect(200);
  await login(reset).expect(401);
});
