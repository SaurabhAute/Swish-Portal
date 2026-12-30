const mongoose = require('mongoose');
const Post = require('../models/Post');
const User = require('../models/User');
const Saved = require('../models/SavedPost');
const { engagement } = require('../utils/activeUsers');
const { fields, publicUser } = require('../utils/publicUser');
const tags = require('../utils/tags');
const { formatPost } = require('./postController');

const unavailable = res => res.status(404).json({ message: 'Post unavailable.' });
const invalid = res => res.status(400).json({ message: 'Invalid request.' });
const visible = req => ({ authorId: req.visibility.feed, isRemoved: { $ne: true } });

async function present(req, rows) {
  await Promise.all([Post.populate(rows, { path: 'authorId', select: fields }), engagement(rows, req.visibility)]);
  return rows.filter(row => row.authorId).map(row => formatPost(row, req.user._id));
}

async function detail(req, res) {
  const { id } = req.params;
  if (!mongoose.isObjectIdOrHexString(id)) return invalid(res);
  const filter = { _id: id, authorId: req.visibility.people, isRemoved: { $ne: true } };
  let post = await Post.findOne(filter).lean();
  if (!post) return unavailable(res);
  if (req.method === 'PATCH') {
    if (String(post.authorId) !== req.user.id) return res.status(403).json({ message: 'Only the author can edit this post.' });
    const { caption, revision } = req.body || {};
    if (typeof caption !== 'string' || caption.length > 500 || !Number.isSafeInteger(revision) ||
        revision < 0 || Object.keys(req.body).some(key => !['caption','revision'].includes(key))) return invalid(res);
    post = await Post.findOneAndUpdate({
      ...filter, authorId: req.user._id, revision: revision || { $in: [0, null] },
    }, {
      $set: { caption: caption.trim(), tags: tags(caption), editedAt: new Date() },
      $inc: { revision: 1 },
    }, { returnDocument: 'after' }).lean();
    if (!post) return res.status(409).json({ message: 'Post changed. Reload before editing again.' });
  }
  const [item] = await present(req, [post]);
  return item ? res.json({ posts: [item] }) : unavailable(res);
}

async function save(req, res) {
  const { id } = req.params;
  if (!mongoose.isObjectIdOrHexString(id)) return invalid(res);
  const pair = { user: req.user._id, post: id };
  const saved = req.method === 'PUT';
  if (saved) {
    if (!await Post.exists({ _id: id, authorId: req.visibility.people, isRemoved: { $ne: true } })) return unavailable(res);
    try {
      await Saved.updateOne(pair, { $setOnInsert: pair }, { upsert: true });
    } catch (err) { if (err.code !== 11000) throw err; }
  } else await Saved.deleteOne(pair);
  res.json({ saved });
}

async function list(req, res) {
  const { cursor, kind = 'saved', q = '' } = req.query;
  if (typeof q !== 'string' || q.length > 80 || (cursor && !mongoose.isObjectIdOrHexString(cursor))) return invalid(res);
  const term = q.trim().normalize('NFC').toLowerCase();
  const limit = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const after = cursor ? { _id: { $lt: new mongoose.Types.ObjectId(cursor) } } : {};
  const page = rows => rows.length > limit ? String(rows[limit - 1]._id) : null;
  const literal = new RegExp(term.replace(/[.*+?^$()|{}[\]\\]/g, '\\$&'), 'i');
  if (kind === 'saved') {
    const rows = await Saved.aggregate([
      { $match: { user: req.user._id, ...after } }, { $sort: { _id: -1 } },
      { $lookup: { from: 'posts', localField: 'post', foreignField: '_id', as: 'item' } },
      { $unwind: '$item' },
      { $match: { 'item.isRemoved': { $ne: true }, 'item.authorId': req.visibility.people } },
      { $limit: limit + 1 },
    ]);
    return res.json({ nextCursor: page(rows), posts: await present(req, rows.slice(0,limit).map(row => row.item)) });
  }
  if (kind === 'people') {
    if (!term) return invalid(res);
    const rows = await User.find({
      _id: { ...req.visibility.feed, ...after._id },
      $expr: { $regexMatch: { input: { $concat: [
        { $ifNull: ['$profile.firstName',''] }, ' ', { $ifNull: ['$profile.lastName',''] },
      ] }, regex: literal } },
    }).select(fields).sort({ _id: -1 }).limit(limit + 1).lean();
    return res.json({ nextCursor: page(rows), people: rows.slice(0,limit).map(publicUser) });
  }
  if (kind === 'tags') {
    // Trending uses the newest 250 eligible posts. Search uses the complete tag index.
    const needle = term.replace(/^#/, '');
    const regex = new RegExp(needle.replace(/[.*+?^$()|{}[\]\\]/g, '\\$&'), 'i');
    const rows = await Post.aggregate([
      { $match: { ...visible(req), ...(needle && { tags: regex }) } },
      ...(needle ? [] : [{ $sort: { _id: -1 } }, { $limit: 250 }]),
      { $unwind: '$tags' }, { $match: { tags: regex } },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } }, { $limit: 20 },
    ]);
    return res.json({ tags: rows });
  }
  if (!term || !['posts','tag'].includes(kind)) return invalid(res);
  if (kind === 'tag' && tags('#' + term)[0] !== term) return invalid(res);
  const rows = await Post.find({ ...visible(req), ...after,
    ...(kind === 'tag' ? { tags: term } : { caption: literal }),
  }).sort({ _id: -1 }).limit(limit + 1).lean();
  res.json({ nextCursor: page(rows), posts: await present(req, rows.slice(0,limit)) });
}
module.exports = { detail, save, list };
