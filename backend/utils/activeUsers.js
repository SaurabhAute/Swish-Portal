const User = require('../models/User');
const Preference = require('../models/Preference');
const Comment = require('../models/Comment');

function suspensionMessage(user) {
  const s = user?.suspension;
  if (s?.until > new Date()) return 'Account suspended until ' + s.until.toISOString() + '. Reason: ' + s.reason;
}

async function visibility(user) {
  const owner = user._id;
  const [hidden, preferences, deleted] = await Promise.all([
    User.distinct('_id', { $or: [
      { isEmailVerified: { $ne: true } }, { isDisabled: true }, { 'suspension.until': { $gt: new Date() } },
      ...(user.role === 'admin' ? [] : [{ role: 'admin' }]),
    ] }),
    Preference.find({ $or: [{ owner }, { target: owner, kind: 'block' }] }).select('owner target kind').lean(),
    require('../models/DeletedMember').distinct('_id'),
  ]);
  for (const id of deleted) hidden.push(id);
  const muted = [];
  for (const row of preferences) {
    if (row.kind === 'mute') muted.push(row.target);
    else hidden.push(String(row.owner) === String(owner) ? row.target : row.owner);
  }
  const quiet = [...hidden, ...muted];
  const excluded = new Set(hidden.map(String));
  return {
    owner, hidden, quiet, muted, excludes: id => excluded.has(String(id).toLowerCase()),
    people: { $nin: hidden }, feed: { $nin: quiet },
  };
}

async function engagement(posts, policy) {
  if (!policy || !posts.length) return;
  const visible = { postId: { $in: posts.map(p => p._id) }, authorId: policy.feed, isRemoved: { $ne: true } };
  const [parents, saved] = await Promise.all([
    Comment.distinct('_id', { ...visible, parentId: null }),
    require('../models/SavedPost').distinct('post', { user: policy.owner, post: visible.postId }),
  ]);
  const bookmarks = new Set(saved.map(String));
  const counts = await Comment.aggregate([
    { $match: { ...visible, $or: [{ parentId: null }, { parentId: { $in: parents } }] } },
    { $group: { _id: '$postId', total: { $sum: 1 } } },
  ]);
  const totals = new Map(counts.map(c => [String(c._id), c.total]));
  for (const post of posts) {
    post.saved = bookmarks.has(String(post._id));
    post.likes = (post.likes || []).filter(id => !policy.excludes(id));
    post.commentCount = totals.get(String(post._id)) || 0;
  }
}
module.exports = { visibility, suspensionMessage, engagement };
