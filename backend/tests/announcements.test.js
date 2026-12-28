const test = require('node:test');
const { api, person, call, assert, id } = require('./integration');
test('official announcements are plain text, versioned and restricted to verified members', async () => {
  const admin = await person({role:'admin'}), member = await person();
  const path = 'admin/announcements';
  const data = {title:'Campus gathering',body:'<b>Courtyard</b>',requestId:'announcement-1'};
  await api.get('/api/announcements').expect(401);
  await call(await person({isEmailVerified:false}),'announcements').expect(403);
  await call(await person({isDisabled:true}),'announcements').expect(403);
  await call(admin,path,'post').send({...data,title:' '}).expect(400);
  await call(admin,path,'post').send({...data,body:'x'.repeat(2001)}).expect(400);
  const row = (await call(admin,path,'post').send(data).expect(201)).body.id;
  await call(admin,path,'post').send(data).expect(200);
  const list = await call(member,'announcements').expect(200);
  assert.equal(list.body.announcements.length,1);
  assert.equal(list.body.announcements[0].body,data.body);
  assert.ok(!list.text.includes(admin.id));
  for (const method of ['post','patch','delete']) {
    const route = method==='post' ? path : path+'/'+row;
    await api[method]('/api/'+route).expect(401);
    await call(member,route,method).send(data).expect(403);
  }
  await call(admin,path+'/bad','delete').expect(400);
  await call(admin,path+'/'+id(),'patch').send(data).expect(404);
  await call(admin,path+'/'+row,'patch').send({...data,title:'Changed',version:0}).expect(200);
  await call(admin,path+'/'+row,'patch').send({...data,version:0}).expect(409);
  assert.equal((await call(member,'announcements')).body.announcements[0].title,'Changed');
  await call(admin,path+'/'+row,'delete').expect(200);
  await call(admin,path+'/'+row,'delete').expect(404);
  assert.deepEqual((await call(member,'announcements')).body.announcements,[]);
});
