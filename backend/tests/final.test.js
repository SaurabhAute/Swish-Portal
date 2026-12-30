const test = require('node:test');
const { api, call, person, post, assert, id, User } = require('./integration');
const Post = require('../models/Post');
const Preference = require('../models/Preference');
const Announcement = require('../models/Announcement');

test('private saves, detail, edit conflicts and filtered search', async () => {
  const a = await person(), v = await person(), admin = await person({role:'admin'});
  const entry = await post(a);
  const path = 'posts/' + entry.id;
  const discover = 'posts/discover';
  await api.get('/api/' + path).expect(401);
  await api.get('/api/' + discover).expect(401);
  await call(v,'posts/bad/save','put').expect(400);
  await call(v,'posts/'+id()).expect(404);
  for (const user of [v,admin]) await call(user,path,'patch').send({caption:'x',revision:0}).expect(403);
  await call(a,path,'patch').send({caption:'x'.repeat(501),revision:0}).expect(400);
  await call(a,path,'patch').send({caption:'New #Café, #CAFÉ #Art',revision:0}).expect(200);
  await call(a,path,'patch').send({caption:'stale',revision:0}).expect(409);
  for (let i=0;i<2;i++) await call(v,path+'/save','put').expect(200);
  const query = async (kind, q) => (await call(v,discover).query({kind,q}).expect(200)).body;
  assert.equal((await call(a,discover)).body.posts.length,0);
  assert.equal((await query('saved')).posts.length,1);
  const result = (await call(v,path)).body.posts[0];
  assert.ok(result.saved && result.editedAt);
  assert.deepEqual(result.tags,['café','art']);
  assert.equal(result.imageUrl,entry.imageUrl);
  await call(v,path+'/like','post').expect(200);
  assert.equal((await call(v,path)).body.posts[0].likedByMe,true);
  await call(a,path,'patch').send({caption:'New #Art',revision:1}).expect(200);
  const changed = (await call(v,path)).body.posts[0];
  assert.equal(changed.likeCount,1);
  assert.equal(changed.saved,true);
  assert.equal(changed.createdAt,result.createdAt);
  assert.deepEqual(changed.tags,['art']);
  await call(a,path,'patch').send({caption:'New #Café #Art',revision:2}).expect(200);
  await call(v,path+'/like','post').expect(200);
  assert.equal((await call(v,path)).body.posts[0].likeCount,0);
  assert.equal((await query('tag','CAFÉ')).posts.length,1);
  assert.equal((await query('people','Alice Campus')).people.some(row=>row.id===admin.id),false);
  assert.equal((await query('people','@example.com')).people.length,0);
  await call(v,discover).query({q:'x'.repeat(81)}).expect(400);
  await Preference.create({owner:v.id,target:a.id,kind:'mute'});
  assert.equal((await query('posts','New')).posts.length,0);
  assert.equal((await query('saved')).posts.length,1);
  await Preference.deleteMany({owner:v.id});
  async function hidden() {
    await call(v,path).expect(404);
    assert.equal((await query('saved')).posts.length,0);
    assert.equal((await query('tag','art')).posts.length,0);
    assert.equal((await query('tags')).tags.length,0);
    assert.equal((await query('posts','New')).posts.length,0);
  }
  await call(v,'reports','post').send({postId:entry.id,reason:'spam'}).expect(201);
  await call(admin,'admin/'+path+'/remove','patch').expect(200);
  await hidden();
  await User.updateOne({_id:a.id},{isDisabled:true});
  await call(admin,'admin/'+path+'/restore','patch').expect(200);
  await hidden();
  await User.updateOne({_id:a.id},{isDisabled:false,'suspension.until':new Date(Date.now()+60000)});
  await hidden();
  await User.updateOne({_id:a.id},{$unset:{suspension:1}});
  await Preference.create({owner:a.id,target:v.id,kind:'block'});
  await hidden();
  await Preference.deleteMany({owner:a.id});
  assert.equal((await query('saved')).posts.length,1);
  for (let i=0;i<2;i++) await call(v,path+'/save','delete').expect(200);
  assert.equal((await query('saved')).posts.length,0);
});

test('equal timestamps and bounded saved, tag and announcement pages', async () => {
  const a = await person();
  const createdAt = new Date(Date.now()+1000);
  for(let i=0;i<3;i++) {
    const row = await Post.create({authorId:a.id,caption:'#Final',createdAt,imageUrl:'/image',imagePublicId:id()});
    await call(a,'posts/'+row.id+'/save','put').expect(200);
  }
  for(const path of ['posts?limit=1','posts/discover?limit=1','posts/discover?kind=tag&q=final&limit=1']) {
    const seen = new Set();
    let cursor;
    for(let i=0;i<3;i++) {
      const page = (await call(a,path).query({cursor}).expect(200)).body;
      seen.add(page.posts[0]._id);
      cursor = page.nextCursor;
    }
    assert.equal(seen.size,3);
  }
  await Announcement.insertMany(Array.from({length:7},()=>({author:a.id,title:'News',body:'Open'})));
  const page = (await call(a,'announcements')).body;
  assert.equal(page.announcements.length,5);
  assert.equal((await call(a,'announcements?cursor='+page.nextCursor)).body.announcements.length,2);
});

test('reply retries notify once and hidden threads disappear from unread totals',async()=>{
  const a = await person(), v = await person(), other = await person();
  const entry = await post(other);
  const path = 'posts/'+entry.id+'/comments';
  const parent = (await call(a,path,'post').send({text:'Parent'}).expect(201)).body.comment;
  const reply = () => call(v,path,'post').send({text:'Reply',parentId:parent._id,requestId:'same-request'});
  await reply().expect(201);
  await reply().expect(200);
  const alerts = async () => (await call(a,'notifications').expect(200)).body;
  const page = await alerts();
  assert.equal(page.unreadCount,1);
  assert.equal(page.notifications[0].type,'reply');
  assert.equal(page.notifications[0].parentId,parent._id);
  await call(a,'comments/'+parent._id,'delete').expect(200);
  assert.equal((await alerts()).unreadCount,0);
});

test('legacy dry run, preservation, verified import, retry and tag backfill', async () => {
  const { migrate, backfill } = require('../scripts/legacy');
  const sharp = require('sharp');
  const bytes = await sharp({create:{width:10,height:10,channels:3,background:'red'}}).png().toBuffer();
  const row = await post(await person());
  await Post.collection.updateOne({_id:row._id},{$unset:{tags:1},$set:{caption:'#Earlier'}});
  assert.equal(await backfill(true),1);
  assert.equal(await backfill(true),0);
  assert.deepEqual((await Post.findById(row._id)).tags,['earlier']);
  assert.equal((await migrate()).migrated,0);
  let stored;
  const records = [];
  const options = {
    apply:true, journal: record => records.push(record),
    source: async key => {
      if (!key.equals(row._id)) throw new Error('No exported original');
      return { bytes, mime:'image/png' };
    },
    provider:{ store: async data => { stored = data; return 'new'; }, download: async () => stored },
  };
  assert.equal((await migrate(options)).migrated,1);
  assert.equal(records[0].original.imageUrl,row.imageUrl);
  assert.equal((await migrate(options)).migrated,0);
  assert.equal((await Post.findById(row._id)).imageUrl,'/media/posts/'+row.id);
});

test('profile changes persist, public data stays minimal and both sides see follows',async()=>{
  const a = await person(), v = await person();
  const sharp = require('sharp');
  const png = await sharp({create:{width:8,height:8,channels:3,background:'blue'}}).png().toBuffer();
  await call(a,'users/me','put').send({bio:'New bio',avatar:'data:image/png;base64,'+png.toString('base64')}).expect(200);
  const profile = (await call(v,'users/'+a.id)).body.user;
  assert.equal(profile.bio,'New bio');
  assert.equal(profile.email,undefined);
  assert.equal(profile.phone,undefined);
  await call(a,'users/me','put').send({avatar:''}).expect(200);
  assert.equal((await call(a,'users/me')).body.user.profile.avatar,'');
  for (const method of ['post','delete']) {
    await call(v,'users/'+a.id+'/follow',method).expect(200);
    const expected = method === 'post' ? 1 : 0;
    assert.equal((await call(a,'users/'+a.id+'/followers')).body.total,expected);
    assert.equal((await call(v,'users/'+v.id+'/following')).body.total,expected);
  }
});

test('profile deletion hides retained references including tags, media and alerts', async () => {
  const viewer = await person(), author = await person();
  const entry = await post(author);
  entry.caption = '#Farewell';
  entry.imageUrl = '/media/posts/' + entry.id;
  await entry.save();
  await call(viewer,'posts/'+entry.id+'/save','put').expect(200);
  await call(author,'users/'+viewer.id+'/follow','post').expect(200);
  await call(author,'users/profile','delete').expect(200);
  await call(viewer,'posts/'+entry.id).expect(404);
  await call(viewer,'media/posts/'+entry.id).expect(404);
  assert.equal((await call(viewer,'posts/discover')).body.posts.length,0);
  assert.equal((await call(viewer,'posts/discover?kind=tag&q=farewell')).body.posts.length,0);
  assert.equal((await call(viewer,'notifications')).body.unreadCount,0);
});
