const test = require('node:test');
const { api, call, person, post, assert, id } = require('./integration');
const Comment = require('../models/Comment');

test('reply pagination, retries, thread depth, ownership and unavailable parents', async () => {
  const a = await person(), b = await person(), v = await person();
  const item = await post(v), other = await post(v);
  const url = 'posts/'+item.id+'/comments';
  const parentId = (await call(a,url,'post').send({text:'Question'}).expect(201)).body.comment._id;
  const reply = { text:'Answer', parentId, requestId:'retry-key' };
  await api.post('/api/'+url).send(reply).expect(401);
  await call(b,'posts/'+other.id+'/comments','post').send(reply).expect(404);
  for (const [value,status] of [['bad',400],[id(),404]]) {
    await call(b,url,'post').send({...reply,parentId:value}).expect(status);
  }
  const first = (await call(b,url,'post').send(reply).expect(201)).body.comment;
  await call(b,url,'post').send(reply).expect(200);
  await call(b,url,'post').send({...reply,text:'Changed'}).expect(409);
  await call(b,url,'post').send({text:'nested',parentId:first._id}).expect(400);
  await call(b,url,'post').send({text:'Again',parentId}).expect(201);
  assert.equal((await call(v,url)).body.comments[0].replyCount,2);
  const page = (await call(v,url).query({parentId,limit:1})).body;
  assert.ok(page.hasMore);
  assert.equal((await call(v,url).query({parentId,cursor:page.nextCursor})).body.comments.length,1);
  await call(v,'users/preferences/mute/'+b.id,'put').expect(200);
  assert.equal((await call(v,'posts/user/'+v.id)).body.posts.find(p=>p._id===item.id).commentCount,1);
  await call(v,'users/preferences/block/'+a.id,'put').expect(200);
  await call(v,url,'post').send(reply).expect(404);
  await Comment.updateOne({_id:parentId},{isRemoved:true});
  await call(b,url,'post').send(reply).expect(404);
  await Comment.updateOne({_id:parentId},{isRemoved:false});
  await call(b,'comments/'+parentId,'delete').expect(403);
  await call(a,'comments/'+parentId,'delete').expect(404);
  await call(v,'users/preferences/block/'+a.id,'delete').expect(200);
  await call(a,'comments/'+parentId,'delete').expect(200);
  await call(b,url).query({parentId}).expect(404);
  assert.equal((await call(b,'posts/user/'+v.id)).body.posts.find(p=>p._id===item.id).commentCount,0);
  item.isRemoved = true;
  await item.save();
  await call(b,url,'post').send(reply).expect(404);
  await call(b,url).expect(404);
});
