const mongoose = require('mongoose');

const inviteCodeSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Invite code is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    allowedEmail: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    maxUses: {
      type: Number,
      default: 1,
      min: [1, 'maxUses must be at least 1'],
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

inviteCodeSchema.index({ isActive: 1, expiresAt: 1 });

module.exports = mongoose.model('InviteCode', inviteCodeSchema);
