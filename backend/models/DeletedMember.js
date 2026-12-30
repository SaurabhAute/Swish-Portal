const mongoose = require('mongoose');

// Only retain the former ID for visibility checks on independently stored records.
module.exports = mongoose.model('DeletedMember', new mongoose.Schema({
  _id: mongoose.Schema.Types.ObjectId,
}, { versionKey: false }));
