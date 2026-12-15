const mongoose = require('mongoose');

const loginApprovalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    pollIdHash: {
      type: String,
      required: true,
      unique: true,
    },
    deviceHash: {
      type: String,
      required: true,
    },
    deviceLabel: {
      type: String,
      default: 'Unknown device',
    },
    ipAddress: {
      type: String,
      default: 'Unknown',
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'denied', 'consumed'],
      default: 'pending',
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('LoginApproval', loginApprovalSchema);
