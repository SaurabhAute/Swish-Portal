const test = require('node:test');
const { api, call, person, post, id, assert, User } = require('./integration');
const admin = () => person({ role: 'admin' });
const setDisabled = (a, u, isDisabled) => call(a, 'admin/users/' + u.id + '/status', 'patch').send({ isDisabled }).expect(200);

test('hidden authors disappear before pagination, including likes, follows and notifications', async () => {
  const a = await admin(), u = await person(), v = await person();
  const visible = await post(v), hidden = await post(u);
  await post(a);
  await call(u,'posts/' + visible.id + '/like','post').expect(200);
  await call(u,'posts/' + visible.id + '/comments','post').send({ text: 'secret' }).expect(201);
  await call(u,'users/' + v.id + '/follow','post').expect(200);
  await call(a,'users/' + v.id + '/follow','post').expect(200);
  await call(v,'users/' + a.id).expect(404);
  await call(a,'users/' + u.id).expect(200);
  await setDisabled(a,u,true);
  await call(u,'posts').expect(403);
  for (const url of ['users/' + u.id,'posts/user/' + u.id,'posts/' + hidden.id + '/comments']) await call(v,url).expect(404);
  for (const url of ['users','explore/users','explore/trending','notifications','users/' + v.id + '/followers']) {
    const res = await call(v,url).expect(200);
    assert.ok(!res.text.includes(a.id) && !res.text.includes(u.id), url);
  }
  assert.equal((await call(v,'notifications')).body.unreadCount,0);
  const feed = (await call(v,'posts?limit=1')).body;
  assert.equal(feed.posts[0]._id,visible.id);
  assert.equal(feed.posts[0].commentCount + feed.posts[0].likeCount,0);
  assert.equal(feed.hasMore,false);
  const path = 'admin/posts/' + hidden.id;
  await call(a,path + '/remove','patch').expect(200);
  await setDisabled(a,u,false);
  await call(u,'posts').expect(200);
  await call(v,'posts/' + hidden.id + '/comments').expect(404);
  await setDisabled(a,u,true);
  await call(a,path + '/restore','patch').expect(200);
  assert.ok(!(await call(v,'posts')).text.includes(hidden.id));
});

test('mute is private and directional, block removes both follows and protects stale links', async () => {
  const u = await person(), v = await person(), a = await admin();
  const item = await post(v), own = await post(u);
  const pref = (kind, method='put', target=v) => call(u,'users/preferences/' + kind + '/' + target.id,method);
  await api.get('/api/users/preferences').expect(401);
  for (const kind of ['mute','block']) await pref(kind,'put',u).expect(400);
  for (const [x,y] of [[u,v],[v,u]]) await call(x,'users/' + y.id + '/follow','post').expect(200);
  await pref('mute').expect(200);
  assert.ok(!(await call(u,'posts')).text.includes(item.id));
  assert.ok((await call(v,'posts')).text.includes(own.id));
  assert.equal((await call(u,'users/' + v.id)).body.user.isFollowing,true);
  assert.equal((await call(u,'notifications')).body.total,0);
  await pref('mute','delete').expect(200);
  await pref('block').expect(200);
  await pref('block').expect(200);
  assert.equal((await call(u,'users/preferences')).body.preferences.length,1);
  assert.equal((await call(v,'users/preferences')).body.preferences.length,0);
  for (const [x,y,z] of [[u,v,item],[v,u,own]]) {
    await call(x,'users/' + y.id).expect(404);
    await call(x,'users/' + y.id.toUpperCase() + '/follow','post').expect(404);
    await call(x,'users/' + y.id + '/follow','post').expect(404);
    await call(x,'posts/' + z.id + '/like','post').expect(404);
    await call(x,'posts/' + z.id + '/comments','post').send({text:'no'}).expect(404);
    assert.equal((await call(x,'notifications')).body.total,0);
  }
  await setDisabled(a,v,true);
  assert.equal((await call(u,'users/preferences')).body.preferences.length,0);
  await setDisabled(a,v,false);
  await call(u,'users/' + v.id).expect(404);
  await pref('block','delete').expect(200);
  assert.equal((await call(u,'users/' + v.id)).body.user.followersCount,0);
  await call(v,'users/' + u.id + '/follow','post').expect(200);
});

test('suspension is private, expires at request time and cannot override disable', async () => {
  const a = await admin(), u = await person(), v = await person();
  const path = 'admin/users/' + u.id + '/suspension';
  const data = { until: new Date(Date.now()+3600000).toISOString(), reason:'private reason' };
  await api.put('/api/'+path).expect(401);
  await call(v,path,'put').send(data).expect(403);
  await call(a,path,'put').send({...data,until:'bad'}).expect(400);
  await call(a,path,'put').send({...data,reason:' '}).expect(400);
  await call(a,'admin/users/'+id()+'/suspension','put').send(data).expect(404);
  await call(u,'posts').expect(200);
  await call(a,path,'put').send(data).expect(200);
  await call(a,path,'put').send(data).expect(409);
  assert.match((await call(u,'posts').expect(403)).text,/private reason/);
  assert.doesNotMatch((await call(v,'users/'+u.id).expect(404)).text,/private reason/);
  await call(a,path,'delete').expect(200);
  await call(a,path,'delete').expect(409);
  await call(u,'posts').expect(200);
  await call(a,path,'put').send(data).expect(200);
  await setDisabled(a,u,true);
  await User.updateOne({_id:u.id},{ $set:{'suspension.until':new Date(0)} });
  await call(u,'posts').expect(403);
  await setDisabled(a,u,false);
  await call(u,'posts').expect(200);
});

test('trusted member roles and production domain fallback', async () => {
  const a = await admin(), u = await person(), path = 'admin/users/'+u.id+'/role';
  await call(u,path,'put').send({role:'faculty'}).expect(403);
  await call(a,path,'put').send({role:'admin'}).expect(400);
  for (const role of ['faculty','student']) {
    await call(a,path,'put').send({role}).expect(200);
    await call(u,'users/me','put').send({role:'admin'}).expect(200);
    assert.equal((await call(u,'users/me')).body.user.role,role);
    await call(u,'admin/users').expect(403);
  }
  const domains = require('../utils/campusVerification');
  process.env.NODE_ENV='production';
  process.env.ALLOWED_EMAIL_DOMAINS='*,example.edu';
  try {
    assert.deepEqual(await domains.getAllowedDomains(),['example.edu']);
    await call(a,'admin/campus-settings','put').send({allowedDomains:['*']}).expect(400);
    await require('../models/CampusSettings').collection.insertOne({key:'default',allowedDomains:['*','campus.example']});
    assert.deepEqual(await domains.getAllowedDomains(),['campus.example']);
  } finally {
    process.env.NODE_ENV='test';
    process.env.ALLOWED_EMAIL_DOMAINS='example.com';
  }
});
