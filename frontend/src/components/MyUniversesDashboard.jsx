import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Heart,
  Calendar,
  ExternalLink,
  Edit3,
  Copy,
  Check,
  Trash2,
  Lock,
  Plus,
  RefreshCw,
  AlertCircle,
  KeyRound,
  Loader2,
  X,
  ShieldCheck,
  Upload,
} from "lucide-react";
import creatorHistoryService from "../services/creatorHistoryService";
import universeApi from "../api/universeApi";
import { getTheme } from "../config/themes";

export default function MyUniversesDashboard({ standalone = false }) {
  const navigate = useNavigate();
  const [universes, setUniverses] = useState(() => creatorHistoryService.getStoredUniverses());
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState(null);
  const [copiedSlug, setCopiedSlug] = useState(null);

  // Modal states
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoreInput, setRestoreInput] = useState("");
  const [restoreError, setRestoreError] = useState(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Edit Access Prompt Modal (when secret token is not in active session)
  const [editPromptUniverse, setEditPromptUniverse] = useState(null);
  const [editTokenInput, setEditTokenInput] = useState("");
  const [editPromptError, setEditPromptError] = useState(null);
  const [isVerifyingEdit, setIsVerifyingEdit] = useState(false);

  // Delete Confirmation Modal
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [deleteTokenInput, setDeleteTokenInput] = useState("");
  const [deleteError, setDeleteError] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Regenerate Secret Edit Key Modal states
  const [regenCandidate, setRegenCandidate] = useState(null);
  const [regenTokenInput, setRegenTokenInput] = useState("");
  const [regenError, setRegenError] = useState(null);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenResult, setRegenResult] = useState(null);
  const [copiedRegen, setCopiedRegen] = useState(false);

  // Load and synchronize with backend
  const refreshHistory = useCallback(async () => {
    const local = creatorHistoryService.getStoredUniverses();
    setUniverses(local);
    if (local.length === 0) return;

    setLoading(true);
    setSyncError(null);
    try {
      const synced = await creatorHistoryService.syncDeviceUniversesWithBackend();
      setUniverses(synced);
    } catch {
      setSyncError("Could not reach backend to sync status. Showing local device cache.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const local = creatorHistoryService.getStoredUniverses();
    if (local.length > 0) {
      creatorHistoryService
        .syncDeviceUniversesWithBackend()
        .then((synced) => {
          if (isMounted) {
            setUniverses(synced);
          }
        })
        .catch(() => {
          if (isMounted) {
            setSyncError("Could not reach backend to sync status. Showing local device cache.");
          }
        });
    }

    const handleUpdate = () => {
      if (isMounted) {
        setUniverses(creatorHistoryService.getStoredUniverses());
      }
    };
    window.addEventListener("alu_history_updated", handleUpdate);
    return () => {
      isMounted = false;
      window.removeEventListener("alu_history_updated", handleUpdate);
    };
  }, []);

  // Copy public link
  const copyPublicLink = (slug) => {
    const url = `${window.location.origin}/birthday/${slug}`;
    navigator.clipboard.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 2500);
  };

  // Edit Action: check session token or prompt
  const handleEditClick = (u) => {
    const activeToken = creatorHistoryService.getSessionEditToken(u.slug);
    if (activeToken) {
      navigate(`/create#edit=${activeToken}&slug=${u.slug}`);
    } else {
      setEditPromptUniverse(u);
      setEditTokenInput("");
      setEditPromptError(null);
    }
  };

  // Submit edit token in prompt
  const handleVerifyEditPrompt = async (e) => {
    e.preventDefault();
    if (!editTokenInput.trim() || !editPromptUniverse) return;

    setIsVerifyingEdit(true);
    setEditPromptError(null);

    try {
      // Check if user pasted full URL or fragment
      const parsed = creatorHistoryService.parseEditCredentials(editTokenInput);
      const token = parsed.token || editTokenInput.trim();

      await creatorHistoryService.verifyAndSaveEditAccess(editPromptUniverse.slug, token);
      const targetSlug = editPromptUniverse.slug;
      setEditPromptUniverse(null);
      navigate(`/create#edit=${token}&slug=${targetSlug}`);
    } catch (err) {
      setEditPromptError(err.message || "Invalid secret editing link or key. Please check and try again.");
    } finally {
      setIsVerifyingEdit(false);
    }
  };

  // Restore/Import universe via secret editing link
  const handleRestoreSubmit = async (e) => {
    e.preventDefault();
    if (!restoreInput.trim()) return;

    setIsRestoring(true);
    setRestoreError(null);

    try {
      const { token, slug } = creatorHistoryService.parseEditCredentials(restoreInput);
      if (!token || !slug) {
        throw new Error("Could not parse editing link. Expected format: .../create#edit=TOKEN&slug=SLUG");
      }

      const result = await creatorHistoryService.verifyAndSaveEditAccess(slug, token);
      setRestoreModalOpen(false);
      setRestoreInput("");
      await refreshHistory();
      navigate(`/create#edit=${token}&slug=${result.universe.public_slug}`);
    } catch (err) {
      setRestoreError(err.message || "Failed to restore universe. Check the link and ensure the universe still exists.");
    } finally {
      setIsRestoring(false);
    }
  };

  // Delete Universe Action
  const handleDeleteSubmit = async (e) => {
    e.preventDefault();
    if (!deleteCandidate) return;

    setIsDeleting(true);
    setDeleteError(null);

    const slug = deleteCandidate.slug;
    const sessionToken = creatorHistoryService.getSessionEditToken(slug);
    const token = sessionToken || deleteTokenInput.trim();

    try {
      if (deleteCandidate.unavailable) {
        // If universe is already gone from server, simply remove from local device history
        creatorHistoryService.removeUniverseFromHistory(slug);
        setDeleteCandidate(null);
        return;
      }

      if (!token) {
        throw new Error("Secret edit key is required to delete this universe from the server.");
      }

      await universeApi.deleteUniverse(slug, token);
      creatorHistoryService.removeUniverseFromHistory(slug);
      setDeleteCandidate(null);
    } catch (err) {
      setDeleteError(err.message || "Failed to delete universe from server.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Open Regenerate modal
  const handleRegenerateClick = (u) => {
    setRegenCandidate(u);
    setRegenTokenInput("");
    setRegenError(null);
    setRegenResult(null);
    setCopiedRegen(false);
  };

  // Submit Regenerate request
  const handleRegenerateSubmit = async (e) => {
    e.preventDefault();
    if (!regenCandidate) return;

    setIsRegenerating(true);
    setRegenError(null);

    const slug = regenCandidate.slug;
    const sessionToken = creatorHistoryService.getSessionEditToken(slug);
    const parsed = creatorHistoryService.parseEditCredentials(regenTokenInput);
    const token = sessionToken || parsed.token || regenTokenInput.trim();

    if (!token) {
      setRegenError("Current secret edit key is required to authenticate token regeneration.");
      setIsRegenerating(false);
      return;
    }

    try {
      const data = await universeApi.regenerateToken(slug, token);
      creatorHistoryService.saveSessionEditToken(slug, data.new_edit_token);
      setRegenResult(data);
    } catch (err) {
      setRegenError(err.message || "Failed to regenerate secret edit key. Please verify your current key.");
    } finally {
      setIsRegenerating(false);
    }
  };

  const copyRegenLink = (editUrl) => {
    const fullUrl = `${window.location.origin}${editUrl}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedRegen(true);
    setTimeout(() => setCopiedRegen(false), 2500);
  };

  // Calculate days remaining
  const getDaysRemainingLabel = (targetDateStr) => {
    if (!targetDateStr) return null;
    const target = new Date(targetDateStr);
    const now = new Date();
    const diffDays = Math.ceil((target - now) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return "Celebrating Today! 🎉";
    if (diffDays === 1) return "Tomorrow! 🎂";
    if (diffDays > 1) return `In ${diffDays} days`;
    return "Recent Birthday";
  };

  return (
    <section
      id="my-universes"
      className={`w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 ${
        standalone ? "py-12 sm:py-16" : "py-12 sm:py-20"
      }`}
    >
      {/* Top Header Card */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 sm:mb-10 pb-6 border-b border-pink-100/70">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-pink-100/80 text-pink-700 text-xs font-semibold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Cosmic Creations</span>
            <Heart className="w-3 h-3 fill-pink-400 text-pink-500" />
          </div>

          <h2 className="text-3xl sm:text-4xl font-serif font-light text-gray-900 tracking-tight">
            My Birthday Universes
          </h2>

          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 font-light">
            <span className="flex items-center gap-1.5 text-pink-800/80 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-pink-600" />
              <span>Stored privately on this browser</span>
            </span>
            <span>•</span>
            <span>No accounts or signups required</span>
            {loading && (
              <>
                <span>•</span>
                <span className="flex items-center gap-1 text-purple-600">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Checking status...</span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Header Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={refreshHistory}
            disabled={loading}
            className="inline-flex items-center gap-1.5 p-2.5 rounded-full text-xs font-medium text-gray-600 bg-white hover:bg-pink-50 border border-pink-200 transition-all cursor-pointer disabled:opacity-50"
            title="Refresh status from backend"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-pink-600 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setRestoreModalOpen(true);
              setRestoreError(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-medium text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-all cursor-pointer"
            title="Import an existing universe using your secret editing link"
          >
            <KeyRound className="w-3.5 h-3.5 text-purple-600" />
            <span>Restore with Secret Link</span>
          </button>

          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md shadow-pink-200/50 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Universe</span>
          </Link>
        </div>
      </div>

      {syncError && (
        <div className="mb-6 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={refreshHistory}
            className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-medium text-[11px] transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {universes.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl glass-panel border border-pink-100/80 p-8 sm:p-14 text-center max-w-2xl mx-auto space-y-5 shadow-sm"
        >
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-pink-100 via-rose-100 to-purple-100 flex items-center justify-center mx-auto text-pink-600 shadow-inner">
            <Sparkles className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h3 className="text-2xl font-serif text-gray-900 font-medium">
              No Universes Created on This Device Yet
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 font-light leading-relaxed max-w-md mx-auto">
              Every person deserves their own little universe. Create your first bespoke birthday surprise today—no account required.
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/create"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all"
            >
              <Heart className="w-4 h-4 fill-white" />
              <span>Create A Birthday Universe</span>
            </Link>

            <button
              type="button"
              onClick={() => setRestoreModalOpen(true)}
              className="w-full sm:w-auto px-5 py-3 rounded-full text-xs sm:text-sm font-medium text-gray-700 bg-white/80 border border-pink-200 hover:bg-pink-50 transition-colors"
            >
              Have a Secret Link? Restore Here
            </button>
          </div>
        </motion.div>
      ) : (
        /* Grid of Created Universes */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          <AnimatePresence>
            {universes.map((u, index) => {
              const theme = getTheme(u.theme);
              const daysLabel = getDaysRemainingLabel(u.birthday_date);
              const formattedBday = new Date(u.birthday_date).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              });
              const isUnavailable = u.unavailable;

              return (
                <motion.div
                  key={u.slug}
                  layout
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ duration: 0.35, delay: index * 0.05 }}
                  className={`rounded-3xl p-5 sm:p-6 bg-white/90 backdrop-blur-md border shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-5 relative overflow-hidden group ${
                    isUnavailable ? "border-gray-200 opacity-75" : "border-pink-100/90 hover:border-pink-300"
                  }`}
                >
                  {/* Top Row: Theme chip & Days remaining */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-pink-50/80 border border-pink-100 text-[11px] font-medium text-gray-700">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-gray-300"
                        style={{ backgroundColor: theme.previewColor || "#fce7ec" }}
                      />
                      <span>{theme.name}</span>
                    </div>

                    {isUnavailable ? (
                      <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                        Unavailable
                      </span>
                    ) : daysLabel ? (
                      <span className="text-[11px] font-semibold text-pink-700 bg-pink-100/80 px-2.5 py-0.5 rounded-full">
                        {daysLabel}
                      </span>
                    ) : null}
                  </div>

                  {/* Honoree Info */}
                  <div className="space-y-1.5 text-left">
                    <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">
                      Birthday Experience
                    </p>
                    <h3 className="text-xl sm:text-2xl font-serif font-bold text-gray-900 group-hover:text-pink-700 transition-colors truncate">
                      {u.recipient_name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-gray-500 font-light pt-0.5">
                      <Calendar className="w-3.5 h-3.5 text-pink-400" />
                      <span>{formattedBday}</span>
                    </div>
                  </div>

                  {/* Bottom Action Bar */}
                  <div className="pt-3 border-t border-pink-50 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      {/* Preview Button */}
                      {!isUnavailable && (
                        <Link
                          to={`/birthday/${u.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 text-pink-700 font-medium transition-colors"
                          title="Open public recipient view"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>View</span>
                        </Link>
                      )}

                      {/* Edit Button */}
                      <button
                        type="button"
                        onClick={() => handleEditClick(u)}
                        disabled={isUnavailable}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 disabled:opacity-40 text-purple-800 font-medium transition-colors cursor-pointer"
                        title="Open creator editing studio"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {/* Copy Link Button */}
                      {!isUnavailable && (
                        <button
                          type="button"
                          onClick={() => copyPublicLink(u.slug)}
                          className="p-1.5 rounded-xl text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
                          title="Copy public recipient URL"
                        >
                          {copiedSlug === u.slug ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      {/* Regenerate Secret Key Button */}
                      {!isUnavailable && (
                        <button
                          type="button"
                          onClick={() => handleRegenerateClick(u)}
                          className="p-1.5 rounded-xl text-gray-500 hover:text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                          title="Regenerate secret editing key"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Delete Trigger */}
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteCandidate(u);
                        setDeleteError(null);
                        setDeleteTokenInput("");
                      }}
                      className="p-1.5 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title={isUnavailable ? "Remove from device history" : "Delete birthday universe"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* All Modals rendered in document.body portal so Navbar/Footer never overlap them */}
      {typeof document !== "undefined" &&
        createPortal(
          <>
            {/* Restore / Import Modal */}
            <AnimatePresence>
              {restoreModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isRestoring && setRestoreModalOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              className="relative w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-purple-100 z-10 space-y-5 text-left"
            >
              <div className="flex items-center justify-between border-b border-purple-100 pb-3">
                <div className="flex items-center gap-2 text-purple-900">
                  <KeyRound className="w-5 h-5 text-purple-600" />
                  <h3 className="text-base font-serif font-bold">
                    Restore with Secret Link
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRestoreModalOpen(false)}
                  className="p-1 rounded-full text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-gray-600 leading-relaxed font-light">
                No need to copy just the key! Upload your saved <strong>Access Card (.txt)</strong>, or paste your <strong>entire edit link / email</strong> below — we extract it automatically.
              </p>

              {/* Upload Saved Access Card (.txt) */}
              <div>
                <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-purple-300 bg-purple-50/70 hover:bg-purple-100/70 text-purple-800 text-xs font-semibold cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Access Card (.txt)</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const text = await file.text();
                        setRestoreInput(text);
                        setRestoreError(null);
                      } catch {
                        setRestoreError("Could not read that file. Try pasting your edit link below.");
                      }
                    }}
                  />
                </label>
              </div>

              <form onSubmit={handleRestoreSubmit} className="space-y-4">
                <div>
                  <label htmlFor="restore-input" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5">
                    Or Paste Full Edit Link / Email Text
                  </label>
                  <textarea
                    id="restore-input"
                    rows={3}
                    placeholder="Paste your edit link, email text, or Access Card contents"
                    value={restoreInput}
                    onChange={(e) => setRestoreInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 text-xs font-mono text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-400 select-all"
                  />
                </div>

                {restoreError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>{restoreError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={isRestoring}
                    onClick={() => setRestoreModalOpen(false)}
                    className="px-4 py-2 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isRestoring || !restoreInput.trim()}
                    className="inline-flex items-center gap-1.5 px-6 py-2 rounded-full text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 shadow-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isRestoring ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <span>Restore Universe</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Access Prompt Modal (when secret token is not in active session) */}
      <AnimatePresence>
        {editPromptUniverse && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isVerifyingEdit && setEditPromptUniverse(null)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              className="relative w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-purple-100 z-10 space-y-5 text-left"
            >
              <div className="flex items-center justify-between border-b border-purple-100 pb-3">
                <div className="flex items-center gap-2 text-purple-900">
                  <Lock className="w-5 h-5 text-purple-600" />
                  <h3 className="text-base font-serif font-bold">
                    Private Editor Authentication
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditPromptUniverse(null)}
                  className="p-1 rounded-full text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs text-gray-600 leading-relaxed font-light">
                  No need to copy just the key! Upload your saved <strong>Access Card (.txt)</strong>, or paste your <strong>full edit link / email</strong> for{" "}
                  <span className="font-semibold text-purple-900">{editPromptUniverse.recipient_name}</span>.
                </p>
                <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-purple-300 bg-purple-50/70 hover:bg-purple-100/70 text-purple-800 text-xs font-semibold cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Access Card (.txt)</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const text = await file.text();
                        setEditTokenInput(text);
                        setEditPromptError(null);
                      } catch {
                        setEditPromptError("Could not read that file. Try pasting your edit link below.");
                      }
                    }}
                  />
                </label>
                <div className="p-2.5 rounded-xl bg-purple-50 text-[11px] text-purple-800 flex items-center justify-between">
                  <span>Tip: Paste your link, email text, or Access Card contents.</span>
                  <button
                    type="button"
                    onClick={() => {
                      const u = editPromptUniverse;
                      setEditPromptUniverse(null);
                      handleRegenerateClick(u);
                    }}
                    className="text-purple-700 font-semibold underline hover:text-purple-900 cursor-pointer text-[11px] ml-2 flex-shrink-0"
                  >
                    Rotate Key
                  </button>
                </div>
              </div>

              <form onSubmit={handleVerifyEditPrompt} className="space-y-4">
                <div>
                  <label htmlFor="edit-token-input" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5">
                    Edit Link, Email Text, or Key
                  </label>
                  <textarea
                    id="edit-token-input"
                    rows={3}
                    placeholder="Paste your edit link, email text, or Access Card contents"
                    value={editTokenInput}
                    onChange={(e) => setEditTokenInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 text-xs font-mono text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-400 select-all"
                  />
                </div>

                {editPromptError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>{editPromptError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={isVerifyingEdit}
                    onClick={() => setEditPromptUniverse(null)}
                    className="px-4 py-2 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingEdit || !editTokenInput.trim()}
                    className="inline-flex items-center gap-1.5 px-6 py-2 rounded-full text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 shadow-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isVerifyingEdit ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <span>Unlock Editor</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteCandidate && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isDeleting && setDeleteCandidate(null)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              className="relative w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-rose-100 z-10 space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
                <Trash2 className="w-6 h-6" />
              </div>

              <div className="space-y-1 text-center">
                <h3 className="text-base font-serif font-bold text-gray-900">
                  {deleteCandidate.unavailable ? "Remove from Device List?" : "Delete Birthday Universe?"}
                </h3>
                <p className="text-xs text-gray-600 font-light leading-relaxed">
                  {deleteCandidate.unavailable
                    ? "This universe is no longer on the server. Remove it from this device's history?"
                    : `Permanently delete ${deleteCandidate.recipient_name}'s birthday universe and all associated media from cloud storage?`}
                </p>
              </div>

              {!deleteCandidate.unavailable && !creatorHistoryService.getSessionEditToken(deleteCandidate.slug) && (
                <div className="text-left space-y-1 pt-1">
                  <label htmlFor="delete-token-input" className="block text-[11px] font-semibold uppercase text-gray-700">
                    Secret Edit Key Required
                  </label>
                  <input
                    id="delete-token-input"
                    type="text"
                    placeholder="Paste secret edit key to confirm"
                    value={deleteTokenInput}
                    onChange={(e) => setDeleteTokenInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-300 font-mono focus:outline-none focus:ring-1 focus:ring-rose-500"
                  />
                </div>
              )}

              {deleteError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs text-left">
                  {deleteError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteCandidate(null)}
                  className="w-1/2 py-2.5 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDeleteSubmit}
                  className="w-1/2 py-2.5 rounded-full text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-md transition-colors flex items-center justify-center gap-1.5"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <span>{deleteCandidate.unavailable ? "Remove" : "Delete"}</span>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Regenerate Secret Edit Key Modal */}
      <AnimatePresence>
        {regenCandidate && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isRegenerating && setRegenCandidate(null)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              className="relative w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-purple-100 z-10 space-y-5 text-left"
            >
              <div className="flex items-center justify-between border-b border-purple-100 pb-3">
                <div className="flex items-center gap-2 text-purple-900">
                  <KeyRound className="w-5 h-5 text-purple-600" />
                  <h3 className="text-base font-serif font-bold">
                    Regenerate Secret Edit Key
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRegenCandidate(null)}
                  className="p-1 rounded-full text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {!regenResult ? (
                <form onSubmit={handleRegenerateSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs text-gray-600 leading-relaxed font-light">
                      Rotate the secret editing key for{" "}
                      <span className="font-semibold text-purple-900">{regenCandidate.recipient_name}</span>.
                      This will <span className="font-semibold text-rose-600">permanently revoke</span> the previous key. Anyone with your previous link will lose editing access immediately.
                    </p>

                    {creatorHistoryService.getSessionEditToken(regenCandidate.slug) ? (
                      <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                        <span>Authenticated via active session. Ready to generate fresh key.</span>
                      </div>
                    ) : (
                      <div className="space-y-1.5 pt-1">
                        <label
                          htmlFor="regen-token-input"
                          className="block text-xs font-semibold uppercase tracking-wider text-gray-700"
                        >
                          Current Secret Edit Key <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="regen-token-input"
                          type="text"
                          placeholder="Paste current secret link or token"
                          value={regenTokenInput}
                          onChange={(e) => setRegenTokenInput(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 text-xs font-mono text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-400"
                        />
                        <p className="text-[11px] text-gray-400">
                          For security, current key authentication is required to authorize rotation.
                        </p>
                      </div>
                    )}
                  </div>

                  {regenError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                      <span>{regenError}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={isRegenerating}
                      onClick={() => setRegenCandidate(null)}
                      className="px-4 py-2 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={
                        isRegenerating ||
                        (!creatorHistoryService.getSessionEditToken(regenCandidate.slug) && !regenTokenInput.trim())
                      }
                      className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 shadow-md transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isRegenerating ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Revoking & Regenerating...</span>
                        </>
                      ) : (
                        <span>Generate New Key</span>
                      )}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      <span>CRITICAL: Save Your New Secret Link Now</span>
                    </div>
                    <p className="text-amber-800 font-light leading-relaxed">
                      Your previous editing key has been <strong>revoked</strong>. This new private link contains your fresh 256-bit cryptographic token. It is never stored in plaintext and will not be displayed again.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-purple-900">
                      New Private Editing Link
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}${regenResult.edit_url}`}
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-purple-50/50 border border-purple-200 font-mono text-xs text-purple-900 focus:outline-none select-all"
                      />
                      <button
                        type="button"
                        onClick={() => copyRegenLink(regenResult.edit_url)}
                        className="px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      >
                        {copiedRegen ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedRegen ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2 border-t border-purple-100">
                    <button
                      type="button"
                      onClick={() => setRegenCandidate(null)}
                      className="px-4 py-2 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegenCandidate(null);
                        navigate(regenResult.edit_url);
                      }}
                      className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Open Creation Studio</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
          </>,
          document.body
        )}
    </section>
  );
}
