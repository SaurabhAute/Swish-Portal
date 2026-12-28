const test = require('node:test');
const { Writable } = require('node:stream');
const sharp = require('sharp');
const { api, call, person, assert, id } = require('./integration');
const cloudinary = require('../config/cloudinary');
const Post = require('../models/Post');

test('verify bytes before storage, protect delivery, handle retries and avatar data', async t => {
  const author = await person(), viewer = await person(), admin = await person({role:'admin'});
  const png = await sharp({create:{width:40,height:40,channels:3,background:'green'}}).png().toBuffer();
  let stored, uploads = 0;
  t.mock.method(cloudinary.uploader,'upload_stream',(options,done) => {
    assert.equal(options.type,'authenticated');
    uploads++;
    return new Writable({write(chunk, encoding, next) {
      stored = chunk;
      done(null,{public_id:'swish/posts/private-sample'});
      next();
    }});
  });
  t.mock.method(global,'fetch',async url => {
    assert.match(url,/image\/authenticated\/s--/);
    return new Response(stored,{headers:{'Content-Type':'image/webp'}});
  });
  const upload = (data, name = 'sample.png') => call(author,'posts','post')
    .field('requestId','test-key-1234').attach('image',data,name);
  await api.post('/api/posts').attach('image',png,'test.png').expect(401);
  await upload(Buffer.from('invalid')).expect(400);
  await upload(png.subarray(0,40)).expect(400);
  await upload(png,'sample.jpg').expect(400);
  await upload(Buffer.alloc(5*1024*1024+1)).expect(400);
  assert.equal(uploads,0);
  const created = (await upload(png).expect(201)).body.post;
  assert.equal((await sharp(stored).metadata()).format,'webp');
  await upload(png).expect(200);
  assert.equal(uploads,1);
  assert.equal(created.imagePublicId,undefined);
  const path = created.imageUrl.slice(1);
  await api.get('/api/'+path).expect(401);
  await call(viewer,'media/posts/bad').expect(400);
  await call(viewer,'media/posts/'+id()).expect(404);
  await call(await person({isEmailVerified:false}),path).expect(403);
  await call(viewer,path).expect('Cache-Control','private, no-store').expect('Content-Type',/webp/).expect(200);
  await call(viewer,'users/preferences/block/'+author.id,'put').expect(200);
  await call(viewer,path).expect(404);
  await call(viewer,'users/preferences/block/'+author.id,'delete').expect(200);
  await Post.updateOne({_id:created._id},{isRemoved:true});
  await call(viewer,path).expect(404);
  await call(admin,path).expect(200);
  const avatar = (bytes,mime='png') => call(author,'users/me','put')
    .send({avatar:'data:image/'+mime+';base64,'+bytes.toString('base64')});
  await avatar(Buffer.from('junk')).expect(400);
  await avatar(Buffer.alloc(2*1024*1024+1)).expect(400);
  await avatar(png,'jpeg').expect(400);
  assert.match((await avatar(png).expect(200)).body.user.profile.avatar,/^data:image\/webp;base64,/);
});
