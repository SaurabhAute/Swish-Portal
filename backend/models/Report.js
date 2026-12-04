
const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: true,
      index: true,
    },

    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    reason: {
      type: String,
      required: true,
      enum: [
        'Spam',
        'Harassment',
        'Inappropriate content',
        'False information',
        'Other',
      ],
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },

    status: {
      type: String,
      enum: ['pending', 'reviewed', 'resolved', 'dismissed'],
      default: 'pending',
    },
  },
  {
    timestamps: true,
  }
);

// A user can report a particular post only once.
reportSchema.index(
  { postId: 1, reportedBy: 1 },
  { unique: true }
);

// Helps admins retrieve pending reports efficiently.
reportSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Report', reportSchema);
