import { useState, useEffect } from "react";
import { Pencil, Trash2, Check, X, Clock, Loader2, AlertCircle } from "lucide-react";
import universeApi from "../api/universeApi";
import { loadMyWishDrafts, removeMyWishDraft } from "../utils/wishDraftStorage";

export default function MyPendingWishesPanel({
  slug,
  refreshTrigger = 0,
  publishedIds = [],
  isDark = false,
}) {
  const [drafts, setDrafts] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [editMessage, setEditMessage] = useState("");
  const [editName, setEditName] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let isCancelled = false;
    const saved = loadMyWishDrafts(slug);
    if (!saved.length) {
      return undefined;
    }

    const publishedSet = new Set(publishedIds);
    Promise.all(
      saved.map(async (entry) => {
        if (publishedSet.has(entry.wish_id)) {
          removeMyWishDraft(slug, entry.wish_id);
          return null;
        }
        try {
          const data = await universeApi.getWishDraft(slug, entry.wish_id, entry.draft_token);
          return {
            ...entry,
            message: data.message,
            display_name: data.display_name,
            is_anonymous: Boolean(data.is_anonymous),
          };
        } catch (err) {
          // If the wish was deleted or rejected/expired, drop the stale token from localStorage
          if (err?.cause?.response?.status === 404 || err?.cause?.response?.status === 403) {
            removeMyWishDraft(slug, entry.wish_id);
          }
          return null;
        }
      })
    ).then((results) => {
      if (!isCancelled) {
        setDrafts(results.filter(Boolean));
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [slug, refreshTrigger, publishedIds]);

  if (!drafts.length) return null;

  const startEdit = (draft) => {
    setError("");
    setNotice("");
    setEditingId(draft.wish_id);
    setEditMessage(draft.message || "");
    setEditName(draft.is_anonymous ? "" : draft.display_name || "");
  };

  const handleSaveEdit = async (draft) => {
    const cleanMsg = editMessage.trim();
    if (cleanMsg.length < 2) {
      setError("Message must contain at least 2 characters.");
      return;
    }
    setBusyId(draft.wish_id);
    setError("");
    setNotice("");
    try {
      const updated = await universeApi.updateWishDraft(
        slug,
        draft.wish_id,
        {
          message: cleanMsg,
          ...(draft.is_anonymous ? {} : { display_name: editName.trim() || "Well-Wisher" }),
        },
        draft.draft_token
      );
      setDrafts((prev) =>
        prev.map((d) =>
          d.wish_id === draft.wish_id
            ? { ...d, message: updated.message, display_name: updated.display_name }
            : d
        )
      );
      setEditingId(null);
      setNotice("Your wish was updated.");
    } catch (err) {
      setError(err.message || "Could not update this wish.");
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdraw = async (draft) => {
    if (!confirm("Withdraw and delete your pending wish?")) return;
    setBusyId(draft.wish_id);
    setError("");
    setNotice("");
    try {
      await universeApi.deleteWishDraft(slug, draft.wish_id, draft.draft_token);
      removeMyWishDraft(slug, draft.wish_id);
      setDrafts((prev) => prev.filter((d) => d.wish_id !== draft.wish_id));
      setNotice("Your pending wish was withdrawn.");
    } catch (err) {
      setError(err.message || "Could not withdraw this wish.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className={`max-w-3xl mx-auto mb-8 rounded-2xl border p-4 sm:p-5 text-left backdrop-blur-md ${
        isDark
          ? "bg-purple-950/55 border-purple-500/35 text-purple-100"
          : "bg-amber-50/75 border-amber-200/80 text-amber-950"
      }`}
      aria-label="Your pending birthday wishes"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
          <Clock className="w-3.5 h-3.5 text-amber-500" />
          <span>Your Pending Wishes (saved in this browser)</span>
        </span>
      </div>

      {error && (
        <p className="mb-2.5 text-xs text-rose-600 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {notice && (
        <p role="status" className="mb-2.5 text-xs text-emerald-700 flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{notice}</span>
        </p>
      )}

      <div className="space-y-3">
        {drafts.map((draft) => {
          const isEditing = editingId === draft.wish_id;
          const isBusy = busyId === draft.wish_id;
          return (
            <div
              key={draft.wish_id}
              className={`rounded-xl p-3.5 border ${
                isDark ? "bg-white/5 border-purple-400/25" : "bg-white/85 border-amber-200/70"
              } space-y-2.5`}
            >
              {isEditing ? (
                <div className="space-y-2">
                  {!draft.is_anonymous && (
                    <input
                      type="text"
                      maxLength={100}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                  )}
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={editMessage}
                    onChange={(e) => setEditMessage(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-pink-400 resize-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(draft)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-pink-600 hover:bg-pink-700 cursor-pointer disabled:opacity-60"
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-semibold opacity-75">
                      {draft.is_anonymous ? "Anonymous (awaiting approval)" : `${draft.display_name || "Well-Wisher"} (awaiting approval)`}
                    </p>
                    <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                      {draft.message}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(draft)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white/90 text-gray-700 border border-gray-200 hover:bg-pink-50 hover:text-pink-700 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWithdraw(draft)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-rose-600 bg-white/90 border border-rose-200 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                      <span>Withdraw</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
