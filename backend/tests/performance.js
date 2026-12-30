// Local only. The integration helper always creates an ephemeral mongod.
const { test } = require('node:test');
const { person, call, User, assert } = require('./integration');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
test('local workload', async () => {
  const users = await Promise.all(Array.from({length:100}, () => person()));
  const posts = await Post.insertMany(Array.from({length:1000}, (_,i) => ({
    authorId:users[i%100].id, caption:'Photo '+i+' #campus', imageUrl:'/fixture',
    imagePublicId:'fixture', likes:[users[(i+1)%100].id],
  })));
  await Comment.insertMany(posts.map((post,i) => ({
    postId:post.id, authorId:users[(i+2)%100].id, text:'Nice'
  })));
  if (process.env.EXTENDED_FIXTURE) {
    const Saved = require('../models/SavedPost');
    await Saved.insertMany(posts.map((post,i)=>({user:users[i%50].id,post:post.id})));
    await require('../models/Preference').insertMany(users.slice(0,50).map((user,i)=>({
      owner:user.id, target:users[i+50].id, kind:i%2 ? 'mute':'block',
    })));
    await require('../models/Notification').insertMany(posts.map((post,i)=>({
      sender:users[(i+1)%50].id,recipient:users[i%50].id,type:'like',post:post.id,
    })));
  }
  await User.updateOne({_id:users[90].id},{$set:{isDisabled:true}});
  for (const path of process.argv.slice(2).length ? process.argv.slice(2) : ['posts','explore/trending']) {
    await call(users[0],path).expect(200);
    for (const n of [10,25,50]) {
      const times = [];
      let errors = 0;
      const start = performance.now();
      for(let i=0;i<100/n;i++) await Promise.all(users.slice(0,n).map(async user=>{
        const t = performance.now();
        if ((await call(user,path)).status !== 200) errors++;
        times.push(Math.round(performance.now()-t));
      }));
      times.sort((a,b)=>a-b);
      console.log(path,n,times[49],times[94],Math.round(100000/(performance.now()-start)),errors);
      assert.equal(errors,0);
    }
  }
});
