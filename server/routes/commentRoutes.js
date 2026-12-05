const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const { getUserModels } = require('../models/userModels');
const { getAdminModels } = require('../models/adminModels');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const commentWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many comment actions. Please wait a moment and try again.' },
});

function sanitizeCommentText(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function serializeComment(doc, replies = []) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(obj._id),
    targetType: obj.targetType,
    targetId: obj.targetId,
    parentId: obj.parentId ? String(obj.parentId) : null,
    userId: String(obj.userId),
    authorName: obj.authorName,
    authorRole: obj.authorRole || 'user',
    authorLanguage: obj.authorLanguage || 'Tamil',
    authorPremium: Boolean(obj.authorPremium),
    authorAvatarColor: obj.authorAvatarColor || 'from-[#1D4ED8] to-[#38BDF8]',
    content: obj.content,
    editedAt: obj.editedAt || null,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    replies,
  };
}

async function verifyTargetExists(targetType, targetId) {
  const { Episode, DonghuaMovie } = getAdminModels();
  if (targetType === 'episode') {
    if (!mongoose.Types.ObjectId.isValid(targetId)) return false;
    return Boolean(await Episode.exists({ _id: targetId }));
  }
  if (targetType === 'movie') {
    if (mongoose.Types.ObjectId.isValid(targetId)) {
      const byId = await DonghuaMovie.exists({ _id: targetId });
      if (byId) return true;
    }
    return Boolean(await DonghuaMovie.exists({ slug: targetId }));
  }
  return false;
}

/**
 * GET /api/comments/:targetType/:targetId
 * Public read endpoint returning newest-first top-level comments with nested replies.
 */
router.get('/:targetType/:targetId', async (req, res) => {
  try {
    const targetType = String(req.params.targetType || '').trim();
    const targetId = String(req.params.targetId || '').trim();

    if (!['episode', 'movie'].includes(targetType) || !targetId) {
      return res.status(400).json({ error: 'Invalid comment target.' });
    }

    const { Comment } = getUserModels();
    const allDocs = await Comment.find({ targetType, targetId }).sort({ createdAt: -1 }).lean();

    const replyMap = new Map();
    const topLevel = [];

    for (const doc of allDocs) {
      if (doc.parentId) {
        const key = String(doc.parentId);
        if (!replyMap.has(key)) replyMap.set(key, []);
        replyMap.get(key).push(serializeComment(doc));
      } else {
        topLevel.push(doc);
      }
    }

    const payload = topLevel.map((doc) => {
      const replies = (replyMap.get(String(doc._id)) || []).sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      );
      return serializeComment(doc, replies);
    });

    res.json(payload);
  } catch (err) {
    console.error('Get comments error:', err);
    res.status(500).json({ error: 'Failed to load comments.' });
  }
});

/**
 * POST /api/comments
 * Creates a new comment or reply for an authenticated user.
 */
router.post('/', requireAuth, commentWriteLimiter, async (req, res) => {
  try {
    const targetType = String(req.body?.targetType || '').trim();
    const targetId = String(req.body?.targetId || '').trim();
    const parentIdRaw = req.body?.parentId ? String(req.body.parentId).trim() : null;
    const content = sanitizeCommentText(req.body?.content);

    if (!['episode', 'movie'].includes(targetType) || !targetId) {
      return res.status(400).json({ error: 'Invalid comment target.' });
    }
    if (!content) {
      return res.status(400).json({ error: 'Comment cannot be empty.' });
    }
    if (content.length > 1000) {
      return res.status(400).json({ error: 'Comment must be 1000 characters or fewer.' });
    }

    const exists = await verifyTargetExists(targetType, targetId);
    if (!exists) {
      return res.status(404).json({ error: 'Target video not found.' });
    }

    const { Comment } = getUserModels();
    let verifiedParentId = null;

    if (parentIdRaw) {
      if (!mongoose.Types.ObjectId.isValid(parentIdRaw)) {
        return res.status(400).json({ error: 'Invalid parent comment ID.' });
      }
      const parentComment = await Comment.findById(parentIdRaw);
      if (
        !parentComment ||
        parentComment.targetType !== targetType ||
        parentComment.targetId !== targetId
      ) {
        return res.status(404).json({ error: 'Parent comment not found.' });
      }
      // Keep replies one level clean under the root comment
      verifiedParentId = parentComment.parentId || parentComment._id;
    }

    const created = await Comment.create({
      targetType,
      targetId,
      parentId: verifiedParentId,
      userId: String(req.account.id),
      authorName: req.account.displayName || 'Donghua Fan',
      authorRole: req.account.role === 'admin' ? 'admin' : 'user',
      authorLanguage: req.account.preferredLanguage || 'Tamil',
      authorPremium: Boolean(req.account.premiumStatus),
      authorAvatarColor: req.account.avatarColor || 'from-[#1D4ED8] to-[#38BDF8]',
      content,
    });

    res.status(201).json(serializeComment(created, []));
  } catch (err) {
    console.error('Create comment error:', err);
    res.status(500).json({ error: 'Failed to post comment.' });
  }
});

/**
 * PUT /api/comments/:id
 * Allows only the comment owner to edit their comment.
 */
router.put('/:id', requireAuth, commentWriteLimiter, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid comment ID.' });
    }

    const content = sanitizeCommentText(req.body?.content);
    if (!content) {
      return res.status(400).json({ error: 'Comment cannot be empty.' });
    }
    if (content.length > 1000) {
      return res.status(400).json({ error: 'Comment must be 1000 characters or fewer.' });
    }

    const { Comment } = getUserModels();
    const existing = await Comment.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    if (String(existing.userId) !== String(req.account.id)) {
      return res.status(403).json({ error: 'You can only edit your own comments.' });
    }

    existing.content = content;
    existing.editedAt = new Date();
    await existing.save();

    res.json(serializeComment(existing));
  } catch (err) {
    console.error('Update comment error:', err);
    res.status(500).json({ error: 'Failed to update comment.' });
  }
});

/**
 * DELETE /api/comments/:id
 * Allows only the comment owner to delete their comment (and its child replies).
 */
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid comment ID.' });
    }

    const { Comment } = getUserModels();
    const existing = await Comment.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    if (String(existing.userId) !== String(req.account.id)) {
      return res.status(403).json({ error: 'You can only delete your own comments.' });
    }

    await Comment.deleteMany({
      $or: [{ _id: existing._id }, { parentId: existing._id }],
    });

    res.json({ deleted: true, id: String(existing._id) });
  } catch (err) {
    console.error('Delete comment error:', err);
    res.status(500).json({ error: 'Failed to delete comment.' });
  }
});

module.exports = router;
