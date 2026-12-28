import { Fragment, memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CornerDownRight,
  Crown,
  Edit3,
  LogIn,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

function formatCommentDate(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

const CommentCard = memo(function CommentCard({
  comment,
  account,
  isReply = false,
  onReplySubmit,
  onEditSubmit,
  onDelete,
  busyId,
}) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content);

  const isOwner = Boolean(account && String(account.id) === String(comment.userId));
  const isBusy = busyId === comment.id;

  async function handleSaveEdit(e) {
    e.preventDefault();
    const ok = await onEditSubmit(comment.id, editText);
    if (ok) setEditing(false);
  }

  async function handleSendReply(e) {
    e.preventDefault();
    const ok = await onReplySubmit(comment.id, replyText);
    if (ok) {
      setReplyText('');
      setReplyOpen(false);
    }
  }

  return (
    <div
      className={
        isReply
          ? 'rounded-xl border border-[#1C2640] bg-[#111624] p-3.5'
          : 'rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-sm'
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr ${
              comment.authorAvatarColor || 'from-[#1045A1] to-[#D4FF24]'
            } text-white shadow-sm`}
          >
            <User className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-display text-sm font-bold text-white">
                {comment.authorName}
              </span>
              {comment.authorRole === 'admin' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#030407] px-2 py-0.5 text-[10px] font-bold text-white">
                  <ShieldCheck className="h-2.5 w-2.5 text-[#D4FF24]" />
                  Admin
                </span>
              ) : comment.authorPremium ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  <Crown className="h-2.5 w-2.5" />
                  VIP
                </span>
              ) : null}
              {comment.authorLanguage && (
                <span className="rounded-full border border-[#1558C9]/35 bg-[#1558C9]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6DA2FF]">
                  {comment.authorLanguage}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-[#8496B8]">
              {formatCommentDate(comment.createdAt)}
              {comment.editedAt && <span className="ml-1.5 text-[#6DA2FF]">(edited)</span>}
            </p>
          </div>
        </div>

        {/* Owner Actions */}
        {isOwner && !editing && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setEditText(comment.content);
                setEditing(true);
              }}
              title="Edit comment"
              className="rounded-lg p-1.5 text-[#6E7FA3] transition hover:bg-[#1558C9]/20 hover:text-[#6DA2FF] disabled:opacity-50"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDelete(comment.id)}
              title="Delete comment"
              className="rounded-lg p-1.5 text-[#6E7FA3] transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Content or Edit Box */}
      {editing ? (
        <form onSubmit={handleSaveEdit} className="mt-3 space-y-2">
          <textarea
            rows={2}
            required
            maxLength={1000}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="w-full rounded-xl border border-[#1558C9]/50 bg-[#111624] p-2.5 text-sm text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#1C2640] bg-[#111624] px-3 py-1.5 text-xs font-semibold text-[#CBD5E8] hover:bg-[#1C2640]"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy || !editText.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1558C9] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1045A1] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#CBD5E8]">
          {comment.content}
        </p>
      )}

      {/* Reply Button (Top-level comments only) */}
      {!isReply && account && !editing && (
        <div className="mt-2.5 flex items-center">
          <button
            type="button"
            onClick={() => setReplyOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#6DA2FF] transition hover:text-[#D4FF24]"
          >
            <CornerDownRight className="h-3.5 w-3.5" />
            {replyOpen ? 'Cancel Reply' : 'Reply'}
          </button>
        </div>
      )}

      {/* Reply Composer */}
      {!isReply && replyOpen && (
        <form onSubmit={handleSendReply} className="mt-3 space-y-2 border-t border-[#1C2640] pt-3">
          <textarea
            rows={2}
            required
            maxLength={1000}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder={`Reply to ${comment.authorName}...`}
            className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] p-2.5 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReplyOpen(false)}
              className="rounded-lg border border-[#1C2640] px-3 py-1.5 text-xs font-semibold text-[#94A3C0] hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy || !replyText.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1558C9] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1045A1] disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              Post Reply
            </button>
          </div>
        </form>
      )}

      {/* Nested Replies */}
      {!isReply && Array.isArray(comment.replies) && comment.replies.length > 0 && (
        <div className="mt-3 space-y-2.5 border-l-2 border-[#1558C9]/35 pl-3.5 sm:pl-4">
          {comment.replies.map((reply) => (
            <CommentCard
              key={reply.id}
              comment={reply}
              account={account}
              isReply
              onReplySubmit={onReplySubmit}
              onEditSubmit={onEditSubmit}
              onDelete={onDelete}
              busyId={busyId}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export default function CommentsSection({ targetType, targetId, returnPath, middleSlot }) {
  const { account } = useAuth();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [posting, setPosting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const loadComments = useCallback(async () => {
    if (!targetType || !targetId) {
      setComments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await api.getComments(targetType, targetId);
      setComments(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || 'Unable to load comments.');
    } finally {
      setLoading(false);
    }
  }, [targetType, targetId]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  async function handlePostComment(e) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setPosting(true);
    setError('');
    try {
      const created = await api.createComment({
        targetType,
        targetId,
        content: newComment,
      });
      setNewComment('');
      if (created?.id) {
        setComments((prev) => [{ ...created, replies: [] }, ...prev]);
      } else {
        await loadComments();
      }
    } catch (err) {
      setError(err.message || 'Unable to post comment.');
    } finally {
      setPosting(false);
    }
  }

  const handleReplySubmit = useCallback(
    async (parentId, content) => {
      setBusyId(parentId);
      setError('');
      try {
        const created = await api.createComment({
          targetType,
          targetId,
          parentId,
          content,
        });
        if (created?.id) {
          setComments((prev) =>
            prev.map((item) =>
              item.id === (created.parentId || parentId)
                ? { ...item, replies: [...(item.replies || []), created] }
                : item
            )
          );
        } else {
          await loadComments();
        }
        return true;
      } catch (err) {
        setError(err.message || 'Unable to post reply.');
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [targetType, targetId, loadComments]
  );

  const handleEditSubmit = useCallback(
    async (commentId, content) => {
      setBusyId(commentId);
      setError('');
      try {
        const updated = await api.updateComment(commentId, { content });
        if (updated?.id) {
          setComments((prev) =>
            prev.map((item) => {
              if (item.id === updated.id) {
                return { ...item, ...updated, replies: item.replies || [] };
              }
              if (Array.isArray(item.replies) && item.replies.some((r) => r.id === updated.id)) {
                return {
                  ...item,
                  replies: item.replies.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)),
                };
              }
              return item;
            })
          );
        } else {
          await loadComments();
        }
        return true;
      } catch (err) {
        setError(err.message || 'Unable to update comment.');
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [loadComments]
  );

  const handleDelete = useCallback(
    async (commentId) => {
      if (!window.confirm('Delete this comment?')) return;
      setBusyId(commentId);
      setError('');
      try {
        await api.deleteComment(commentId);
        setComments((prev) =>
          prev
            .filter((item) => item.id !== commentId)
            .map((item) =>
              Array.isArray(item.replies)
                ? { ...item, replies: item.replies.filter((r) => r.id !== commentId) }
                : item
            )
        );
      } catch (err) {
        setError(err.message || 'Unable to delete comment.');
      } finally {
        setBusyId(null);
      }
    },
    []
  );

  const totalCount = useMemo(
    () =>
      comments.reduce(
        (sum, item) => sum + 1 + (Array.isArray(item.replies) ? item.replies.length : 0),
        0
      ),
    [comments]
  );

  return (
    <section className="mt-6 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1558C9]/15 text-[#1558C9]">
            <MessageSquare className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Comments ({totalCount})
            </h2>
            <p className="text-xs text-[#8496B8]">
              Share your thoughts and discuss this episode with the community
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          {error}
        </div>
      )}

      {/* Composer */}
      {account ? (
        <form
          onSubmit={handlePostComment}
          className="mb-6 rounded-xl border border-[#1C2640] bg-[#111624] p-4"
        >
          <div className="mb-2.5 flex items-center gap-2">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr ${
                account.avatarColor || 'from-[#1045A1] to-[#D4FF24]'
              } text-white`}
            >
              <User className="h-3.5 w-3.5" />
            </div>
            <span className="text-xs font-bold text-[#E8EEFF]">{account.displayName}</span>
          </div>

          <textarea
            rows={3}
            required
            maxLength={1000}
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="Write your comment here..."
            className="w-full rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] p-3 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none focus:ring-2 focus:ring-blue-500/15"
          />

          <div className="mt-2.5 flex items-center justify-between">
            <span className="text-[11px] text-[#6E7FA3]">{newComment.length} / 1000</span>
            <button
              type="submit"
              disabled={posting || !newComment.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:from-[#0E3B8A] hover:to-[#1045A1] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {posting ? 'Posting...' : 'Post Comment'}
            </button>
          </div>
        </form>
      ) : (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 p-4">
          <p className="text-xs font-medium text-[#CBD5E8] sm:text-sm">
            Please log in to write comments or reply to other viewers.
          </p>
          <Link
            to="/login"
            state={{ from: returnPath }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1558C9] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#1045A1]"
          >
            <LogIn className="h-3.5 w-3.5" />
            Login to Comment
          </Link>
        </div>
      )}

      {/* Comments List */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-20 rounded-xl skeleton-shimmer" />
          <div className="h-20 rounded-xl skeleton-shimmer" />
        </div>
      ) : comments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#1558C9]/35 bg-[#111624] px-4 py-8 text-center">
          <MessageSquare className="mx-auto h-7 w-7 text-blue-300" />
          <p className="mt-2 text-sm font-semibold text-[#CBD5E8]">No comments yet.</p>
          <p className="mt-0.5 text-xs text-[#8496B8]">
            Be the first to share your thoughts on this video!
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {comments.map((comment, index) => (
            <Fragment key={comment.id}>
              {comments.length >= 2 && index === Math.ceil(comments.length / 2) && middleSlot}
              <CommentCard
                comment={comment}
                account={account}
                onReplySubmit={handleReplySubmit}
                onEditSubmit={handleEditSubmit}
                onDelete={handleDelete}
                busyId={busyId}
              />
            </Fragment>
          ))}
        </div>
      )}
    </section>
  );
}
