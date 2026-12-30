const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author is required'],
      index: true,
    },
    requestId: { type: String, maxlength: 64 },
    imageUrl: {
      type: String,
      required: [true, 'Image URL is required'],
    },
    imagePublicId: {
      type: String,
      required: [true, 'Image public ID is required'],
    },
    tags: { type: [String], default: undefined },
    editedAt: Date,
    revision: { type: Number, default: 0 },
    caption: {
      type: String,
      trim: true,
      maxlength: [500, 'Caption cannot exceed 500 characters'],
      default: '',
    },
    likes: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'User',
      default: [],
    },
    commentCount: {
      type: Number,
      default: 0,
    },
    removedAt: Date,
    removedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    removalReason: { type: String, maxlength: 300 },
    restoreNote: { type: String, maxlength: 300, select: false },
    isRemoved: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: false },
  }
);

// Index for feed queries — newest first, excluding removed posts
postSchema.pre('validate', function () {
  if (this.isModified('caption') || !this.tags) this.tags = require('../utils/tags')(this.caption || '');
});
postSchema.index({ tags: 1, _id: -1 });
postSchema.index({ authorId: 1, createdAt: -1, _id: -1 });
postSchema.index({ createdAt: -1, _id: -1 });
postSchema.index({ isRemoved: 1, createdAt: -1 });

postSchema.index({ authorId: 1, requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } });
module.exports = mongoose.model('Post', postSchema);
