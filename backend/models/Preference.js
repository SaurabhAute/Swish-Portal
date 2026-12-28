const mongoose = require('mongoose');
const user = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };
const schema = new mongoose.Schema({
  owner: user, target: user, kind: { type: String, enum: ['block', 'mute'], required: true },
});
schema.index({ owner: 1, target: 1, kind: 1 }, { unique: true });
schema.index({ target: 1, kind: 1 });
module.exports = mongoose.model('Preference', schema);
