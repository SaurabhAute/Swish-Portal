const mongoose = require('mongoose');
const User = require('../models/User');
const Follow = require('../models/Follow');
const Preference = require('../models/Preference');
const { fields, publicUser } = require('../utils/publicUser');

async function listPreferences(req, res) {
  const rows = await Preference.find({ owner: req.user._id }).populate({
    path: 'target', select: fields,
    match: { isEmailVerified: true, isDisabled: { $ne: true }, role: { $ne: 'admin' },
      $nor: [{ 'suspension.until': { $gt: new Date() } }] },
  });
  res.json({ preferences: rows.filter(r => r.target && (r.kind === 'block' || !req.visibility.excludes(r.target._id))).map(r => ({ kind: r.kind, ...publicUser(r.target) })) });
}

async function preference(req, res) {
  const { id, kind } = req.params;
  const owner = req.user._id;
  if (!mongoose.isObjectIdOrHexString(id) || owner.equals(id) || !['block','mute'].includes(kind)) {
    return res.status(400).json({ message: 'Choose another member and a valid preference.' });
  }
  const key = { owner, target: id, kind };
  if (req.method === 'DELETE') {
    await Preference.deleteOne(key);
  } else {
    const existing = await Preference.exists(key);
    if (!existing && (req.visibility.excludes(id) || !await User.exists({ _id: id, role: { $ne: 'admin' } }))) {
      return res.status(404).json({ message: 'User not found' });
    }
    await Preference.updateOne(key, { $setOnInsert: key }, { upsert: true });
    if (kind === 'block') {
      await Follow.deleteMany({ $or: [
        { followerId: owner, followingId: id }, { followerId: id, followingId: owner },
      ] });
    }
  }
  res.json({ message: 'Preference saved.' });
}

async function manageMember(req, res) {
  const { id } = req.params;
  if (!mongoose.isObjectIdOrHexString(id) || req.user._id.equals(id)) {
    return res.status(400).json({ message: 'Choose another member.' });
  }
  const user = await User.findById(id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (user.role === 'admin') return res.status(403).json({ message: 'Cannot modify another administrator.' });
  const query = { _id: id, role: user.role };
  const { role, reason, until } = req.body || {};
  let update;
  if (req.path.toLowerCase().replace(/\/$/, '').endsWith('/role')) {
    if (!['student', 'faculty'].includes(role)) return res.status(400).json({ message: 'Select Student or Faculty.' });
    update = { $set: { role } };
  } else if (req.method === 'DELETE') {
    query['suspension.until'] = { $gt: new Date() };
    update = { $unset: { suspension: 1 } };
  } else {
    const end = new Date(typeof until === 'string' ? until : NaN);
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 300 ||
        typeof until !== 'string' || !/T.*(Z|[+-]\d\d:\d\d)$/.test(until) || !(end > new Date())) {
      return res.status(400).json({ message: 'Enter a reason (1–300 characters) and a future end time.' });
    }
    query.$nor = [{ 'suspension.until': { $gt: new Date() } }];
    update = { $set: { suspension: { until: end, reason: reason.trim(), by: req.user._id } } };
  }
  const result = await User.updateOne(query, update);
  if (!result.matchedCount) return res.status(409).json({ message: 'Account status changed. Refresh the directory.' });
  res.json({ message: 'Account updated.' });
}
module.exports = { preference, listPreferences, manageMember };
