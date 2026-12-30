// Library only. Never fetch a user-controlled URL. An authorized operator supplies
// offline originals, a durable journal and a provider after reviewing the dry run.
const Post = require('../models/Post');
const tags = require('../utils/tags');
const images = require('../utils/images');
const legacy = /^https?:\/\//i;

async function inventory() {
  return {
    legacy: await Post.countDocuments({ imageUrl: legacy }),
    unindexed: await Post.countDocuments({ tags: { $exists: false } }),
  };
}

async function migrate({ apply = false, source, journal, provider = images } = {}) {
  const result = { planned: 0, migrated: 0, failed: [] };
  for await (const post of Post.find({ imageUrl: legacy }).select('imageUrl imagePublicId').lean().cursor()) {
    result.planned++;
    if (!apply) continue;
    try {
      const { bytes, mime } = await source(post._id);
      if (bytes.length > 5 * 1024 * 1024) throw new Error('Too large');
      const clean = await images.normalize(bytes, mime);
      await journal({ original: post });
      const imagePublicId = await provider.store(clean);
      const replacement = { imagePublicId, imageUrl: '/media/posts/' + post._id };
      await journal({ original: post, replacement });
      const stored = await provider.download(imagePublicId);
      await images.normalize(stored, 'image/webp');
      if (!stored.equals(clean)) throw new Error('Unexpected provider conversion');
      const changed = await Post.updateOne(post, { $set: replacement });
      if (!changed.modifiedCount) throw new Error('Changed during migration');
      result.migrated++;
    } catch { result.failed.push(String(post._id)); }
  }
  return result;
}

async function backfill(apply = false) {
  let updated = 0;
  for await (const post of Post.find({ tags: { $exists: false } }).select('caption').lean().cursor()) {
    if (apply) {
      const result = await Post.updateOne({ ...post, tags: { $exists: false } },
        { $set: { tags: tags(post.caption || '') } });
      updated += result.modifiedCount;
    } else updated++;
  }
  return updated;
}
module.exports = { inventory, migrate, backfill };
