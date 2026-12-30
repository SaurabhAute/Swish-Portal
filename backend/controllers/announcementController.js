const Announcement = require('../models/Announcement');
const mongoose = require('mongoose');
const projection = 'title body createdAt updatedAt __v';

async function list(req, res) {
  const { cursor } = req.query;
  if (cursor && !mongoose.isObjectIdOrHexString(cursor)) return res.status(400).json({ message: 'Invalid cursor.' });
  const rows = await Announcement.find(cursor ? { _id: { $lt: cursor } } : {})
    .sort({ _id: -1 }).limit(6).select(projection).lean();
  res.json({ announcements: rows.slice(0,5), nextCursor: rows.length > 5 ? rows[4]._id : null });
}

async function publish(req, res) {
  const { id } = req.params;
  const { title, body, requestId, version } = req.body || {};
  if (id && !mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: 'Invalid announcement ID.' });
  if (req.method !== 'DELETE' && (typeof title !== 'string' || !title.trim() || title.length > 100 ||
      typeof body !== 'string' || !body.trim() || body.length > 2000)) {
    return res.status(400).json({ message: 'A title (1–100 characters) and message (1–2000 characters) are required.' });
  }
  if (id) {
    const previous = await Announcement.findById(id);
    if (!previous) return res.status(404).json({ message: 'Announcement not found.' });
    const query = { _id: id, __v: version ?? previous.__v };
    if (!Number.isSafeInteger(query.__v)) return res.status(400).json({ message: 'Invalid version.' });
    const result = req.method === 'DELETE' ? await Announcement.findOneAndDelete(query)
      : await Announcement.findOneAndUpdate(query, { $inc: { __v: 1 }, $set: { title: title.trim(), body: body.trim() } });
    if (!result) return res.status(409).json({ message: 'Announcement changed. Reload before editing.' });
    return res.json({ message: req.method === 'DELETE' ? 'Announcement removed.' : 'Announcement updated.' });
  }
  const author = req.user._id;
  if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(requestId))) {
    return res.status(400).json({ message: 'Invalid request ID.' });
  }
  try {
    const entry = await Announcement.create({ author, requestId, title: title.trim(), body: body.trim() });
    return res.status(201).json({ message: 'Announcement published.', id: entry.id });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const prior = await Announcement.findOne({ author, requestId });
    if (prior && prior.title === title.trim() && prior.body === body.trim()) {
      return res.json({ message: 'Already published.', id: prior.id });
    }
    return res.status(409).json({ message: 'That submission has changed. Reload the list.' });
  }
}
module.exports = { list, publish };
