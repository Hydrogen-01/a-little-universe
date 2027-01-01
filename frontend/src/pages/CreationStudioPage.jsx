import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Mail,
  Palette,
  Eye,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  Loader2,
  Lock,
  Image as ImageIcon,
  Music,
  Mic,
  Save,
  Globe,
  MessageSquareHeart,
  Download,
  Sun,
  Moon,
  Monitor,
} from "lucide-react";
import { useColorMode } from "../context/ThemeContext";
import FloatingParticles from "../components/FloatingParticles";
import MediaUploader from "../components/MediaUploader";
import MediaManager from "../components/MediaManager";
import AudioExperienceManager from "../components/AudioExperienceManager";
import LetterAudioManager from "../components/LetterAudioManager";
import WishesModerationManager from "../components/WishesModerationManager";
import AutoDeliveryManager from "../components/AutoDeliveryManager";
import TimezoneSelect from "../components/TimezoneSelect";
import platformConfig from "../config/platformConfig";
import { THEMES, getTheme } from "../config/themes";
import universeApi from "../api/universeApi";
import creatorHistoryService from "../services/creatorHistoryService";
import InteractiveLoveLetter from "../components/InteractiveLoveLetter";
import { detectUserTimezone, isValidTimezone } from "../utils/timezoneUtils";
import { downloadAccessCard, buildEmailSelfEditLinkUrl } from "../utils/accessCard";

/**
 * Safely parse credentials from client-side URL fragment (#edit=TOKEN&slug=SLUG),
 * query parameter (?slug=SLUG) with authenticated session storage,
 * or active tab-scoped editing pointer.
 */
function parseFragmentCredentials() {
  if (typeof window === "undefined") {
    return { token: null, slug: null };
  }

  // 1. Check client-side URL fragment (#edit=TOKEN&slug=SLUG)
  if (window.location.hash) {
    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const params = new URLSearchParams(hash);
    const token = params.get("edit");
    const slug = params.get("slug");
    if (token && slug) {
      return { token: token.trim(), slug: slug.trim().toLowerCase() };
    }
  }

  // 2. Check query parameter (?slug=SLUG) with authenticated session storage token
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const querySlug = searchParams.get("slug");
    if (querySlug) {
      const cleanSlug = querySlug.trim().toLowerCase();
      const sessionToken = creatorHistoryService.getSessionEditToken(cleanSlug);
      if (sessionToken) {
        return { token: sessionToken, slug: cleanSlug };
      }
    }
  } catch {
    // Ignore URLSearchParams error
  }

  // 3. Fallback: check active tab-scoped editing slug pointer in sessionStorage
  try {
    const activeSlug = creatorHistoryService.getActiveEditSlug();
    if (activeSlug) {
      const cleanSlug = activeSlug.trim().toLowerCase();
      const sessionToken = creatorHistoryService.getSessionEditToken(cleanSlug);
      if (sessionToken) {
        return { token: sessionToken, slug: cleanSlug };
      }
    }
  } catch {
    // Ignore
  }

  return { token: null, slug: null };
}

export default function CreationStudioPage() {
  // Capture credentials exclusively from URL fragment (#), query string (?slug=) or active session
  const [editSession, setEditSession] = useState(() => parseFragmentCredentials());

  // Existing universe editing mode
  const isEditingExisting = Boolean(editSession.token && editSession.slug);

  // Restore active step from session storage if editing existing
  const [step, setStep] = useState(() => {
    const creds = parseFragmentCredentials();
    if (creds.slug) {
      const savedUi = creatorHistoryService.getEditorUiState(creds.slug);
      if (savedUi.step && savedUi.step >= 1 && savedUi.step <= 4) {
        return savedUi.step;
      }
    }
    return 1;
  });

  // Restore active studio tab from session storage if editing existing
  const [activeStudioTab, setActiveStudioTab] = useState(() => {
    const creds = parseFragmentCredentials();
    if (creds.slug) {
      const savedUi = creatorHistoryService.getEditorUiState(creds.slug);
      if (savedUi.tab && ["details", "photos", "audio", "letter_audio", "wishes"].includes(savedUi.tab)) {
        return savedUi.tab;
      }
    }
    return "details";
  });

  const [detectedTz] = useState(() => {
    const d = detectUserTimezone();
    return d.isDetected ? d.timezone : null;
  });
  const [tzDetectionFailed] = useState(() => {
    const d = detectUserTimezone();
    return !d.isDetected;
  });

  const [formData, setFormData] = useState(() => {
    const creds = parseFragmentCredentials();
    const isEditing = Boolean(creds.token && creds.slug);
    let initialTz = "";
    if (!isEditing) {
      const detection = detectUserTimezone();
      if (detection.isDetected) {
        initialTz = detection.timezone;
      }
    }
    return {
      recipient_name: "",
      birthday_date: "",
      recipient_timezone: initialTz,
      personal_message: "",
      sender_name: "",
      theme: "celestial-blush",
    };
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [publishedUniverse, setPublishedUniverse] = useState(null);

  // Save status states
  const [saveStatus, setSaveStatus] = useState("idle"); // "idle" | "saving" | "saved" | "error"
  const [saveMessage, setSaveMessage] = useState(null);
  const [recoveredDraft, setRecoveredDraft] = useState(null);

  // Authoritative server data reference for draft delta tracking
  const serverDataRef = useRef(null);

  // Copy button feedback states
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [isLoadingExisting, setIsLoadingExisting] = useState(() => {
    const creds = parseFragmentCredentials();
    return Boolean(creds.token && creds.slug);
  });
  const [mediaList, setMediaList] = useState([]);
  const [audioConfig, setAudioConfig] = useState(null);
  const [wishesStats, setWishesStats] = useState(null);

  // Synchronize wizard step and active studio tab into session storage
  useEffect(() => {
    if (isEditingExisting && editSession.slug) {
      creatorHistoryService.saveEditorUiState(editSession.slug, {
        step,
        tab: activeStudioTab,
      });
    }
  }, [step, activeStudioTab, isEditingExisting, editSession.slug]);

  // Track unsaved draft changes in session storage
  useEffect(() => {
    if (!isEditingExisting || !editSession.slug || !serverDataRef.current) return;
    const isDifferent =
      formData.recipient_name !== serverDataRef.current.recipient_name ||
      formData.birthday_date !== serverDataRef.current.birthday_date ||
      formData.recipient_timezone !== serverDataRef.current.recipient_timezone ||
      formData.personal_message !== serverDataRef.current.personal_message ||
      formData.sender_name !== serverDataRef.current.sender_name ||
      formData.theme !== serverDataRef.current.theme;

    if (isDifferent) {
      creatorHistoryService.saveDraft(editSession.slug, formData);
    }
  }, [formData, isEditingExisting, editSession.slug]);

  // Hydrate universe data and scrub URL fragment while preserving public slug
  useEffect(() => {
    const creds = editSession.token && editSession.slug ? editSession : parseFragmentCredentials();
    if (creds.token && creds.slug) {
      // SECURITY: Scrub the secret token from the hash, but preserve public slug in query string
      const currentSearch = new URLSearchParams(window.location.search);
      currentSearch.set("slug", creds.slug);
      const cleanUrl = `${window.location.pathname}?${currentSearch.toString()}`;
      window.history.replaceState(null, "", cleanUrl);

      // Persist token & active edit pointer in sessionStorage
      creatorHistoryService.saveSessionEditToken(creds.slug, creds.token);
      creatorHistoryService.saveActiveEditSlug(creds.slug);

      // Fetch latest authoritative universe data from backend
      universeApi
        .getUniverse(creds.slug)
        .then((data) => {
          creatorHistoryService.saveUniverseToHistory(data);
          const dateStr = data.birthday_date ? data.birthday_date.slice(0, 10) : "";
          const serverState = {
            recipient_name: data.recipient_name || "",
            birthday_date: dateStr,
            recipient_timezone: data.recipient_timezone || "Asia/Kolkata",
            personal_message: data.personal_message || "",
            sender_name: data.sender_name || "",
            theme: data.theme || "celestial-blush",
          };
          serverDataRef.current = serverState;
          setFormData(serverState);

          // Check if an unsaved draft exists in sessionStorage from an earlier session
          const draft = creatorHistoryService.getDraft(creds.slug);
          if (draft && draft.recipient_name) {
            const isDifferent =
              draft.recipient_name !== serverState.recipient_name ||
              draft.birthday_date !== serverState.birthday_date ||
              draft.recipient_timezone !== serverState.recipient_timezone ||
              draft.personal_message !== serverState.personal_message ||
              draft.sender_name !== serverState.sender_name ||
              draft.theme !== serverState.theme;
            if (isDifferent) {
              setRecoveredDraft(draft);
            } else {
              creatorHistoryService.clearDraft(creds.slug);
            }
          }

          setIsLoadingExisting(false);
        })
        .catch((err) => {
          setApiError(err.message || "Failed to load universe data.");
          setIsLoadingExisting(false);
        });

      // Fetch latest media list (strictly photos)
      universeApi
        .getUniverseMedia(creds.slug)
        .then((items) => {
          const photosOnly = (items || []).filter(
            (item) => !item.media_type || item.media_type === "photo"
          );
          setMediaList(photosOnly);
        })
        .catch(() => {});

      // Fetch latest soundtrack configuration
      universeApi
        .getUniverseAudio(creds.slug)
        .then((data) => {
          setAudioConfig(data);
        })
        .catch(() => {});

      // Fetch latest community wishes moderation statistics
      universeApi
        .getCreatorWishesStats(creds.slug, creds.token)
        .then((stats) => {
          setWishesStats(stats);
        })
        .catch(() => {});
    }
  }, [editSession]);

  const handleApplyDraft = () => {
    if (recoveredDraft) {
      setFormData({
        recipient_name: recoveredDraft.recipient_name || "",
        birthday_date: recoveredDraft.birthday_date || "",
        recipient_timezone:
          recoveredDraft.recipient_timezone ||
          serverDataRef.current?.recipient_timezone ||
          detectedTz ||
          "Asia/Kolkata",
        personal_message: recoveredDraft.personal_message || "",
        sender_name: recoveredDraft.sender_name || "",
        theme: recoveredDraft.theme || "celestial-blush",
      });
      setRecoveredDraft(null);
    }
  };

  const handleDiscardDraft = () => {
    if (editSession.slug) {
      creatorHistoryService.clearDraft(editSession.slug);
    }
    setRecoveredDraft(null);
  };

  const handleMediaUploaded = (newRecord) => {
    if (!newRecord.media_type || newRecord.media_type === "photo") {
      setMediaList((prev) => [...prev, newRecord]);
    }
  };

  const handleMediaUpdated = (updatedRecord) => {
    if (!updatedRecord.media_type || updatedRecord.media_type === "photo") {
      setMediaList((prev) =>
        prev.map((item) => (item.id === updatedRecord.id ? updatedRecord : item))
      );
    }
  };

  const handleMediaDeleted = (deletedId) => {
    setMediaList((prev) => prev.filter((item) => item.id !== deletedId));
  };

  const handleMediaReordered = (reorderedList) => {
    setMediaList(reorderedList);
  };

  const validateStep = (currentStep) => {
    const newErrors = {};
    if (currentStep === 1) {
      const trimmedName = formData.recipient_name.trim();
      if (!trimmedName) {
        newErrors.recipient_name = "Recipient's name is required.";
      } else if (/[<>]/.test(trimmedName)) {
        newErrors.recipient_name = "Special characters '<' and '>' are not allowed.";
      }

      if (!formData.birthday_date) {
        newErrors.birthday_date = "Please choose a birthday date.";
      } else {
        const year = new Date(formData.birthday_date).getFullYear();
        if (year < 1900 || year > 2200) {
          newErrors.birthday_date = "Please enter a valid birthday date.";
        }
      }

      if (!formData.recipient_timezone) {
        newErrors.recipient_timezone = "Please select the recipient's timezone.";
      } else if (!isValidTimezone(formData.recipient_timezone)) {
        newErrors.recipient_timezone = "Please select a valid IANA timezone.";
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(prev + 1, 4));
    }
  };

  const [isRotatingKey, setIsRotatingKey] = useState(false);
  const [rotatedEditUrl, setRotatedEditUrl] = useState("");
  const [copiedRotated, setCopiedRotated] = useState(false);

  const handleRotateEditKey = async () => {
    if (!isEditingExisting || !editSession.slug || !editSession.token || isRotatingKey) return;
    if (
      !confirm(
        "Rotate your Secret Edit Key? Your old edit link will stop working immediately, and a brand-new private edit link will be issued."
      )
    ) {
      return;
    }
    setIsRotatingKey(true);
    setApiError(null);
    try {
      const data = await universeApi.regenerateToken(editSession.slug, editSession.token);
      creatorHistoryService.saveSessionEditToken(editSession.slug, data.new_edit_token);
      setEditSession((prev) => ({ ...prev, token: data.new_edit_token }));
      const fullUrl =
        typeof window !== "undefined" ? `${window.location.origin}${data.edit_url}` : data.edit_url;
      setRotatedEditUrl(fullUrl);
      setSaveStatus("saved");
      setSaveMessage("Secret Edit Key rotated! Copy and save your new private edit link below.");
    } catch (err) {
      setApiError(err.message || "Could not rotate Secret Edit Key.");
    } finally {
      setIsRotatingKey(false);
    }
  };

  const handleCopyRotatedLink = async () => {
    if (!rotatedEditUrl) return;
    try {
      await navigator.clipboard.writeText(rotatedEditUrl);
      setCopiedRotated(true);
      setTimeout(() => setCopiedRotated(false), 2500);
    } catch {
      // Safe no-op if clipboard is blocked
    }
  };

  const handleBack = () => {
    setStep((prev) => Math.max(prev - 1, 1));
  };

  const handleSaveChanges = async () => {
    if (!isEditingExisting || !editSession.slug || !editSession.token) {
      return;
    }

    if (!validateStep(1)) {
      setStep(1);
      return;
    }

    setIsSubmitting(true);
    setSaveStatus("saving");
    setSaveMessage("Saving your changes to the universe...");
    setApiError(null);

    const birthdayDateStr = formData.birthday_date.includes("T")
      ? formData.birthday_date.slice(0, 10)
      : formData.birthday_date;
    const payload = {
      recipient_name: formData.recipient_name.trim(),
      birthday_date: birthdayDateStr,
      recipient_timezone: formData.recipient_timezone,
      personal_message: formData.personal_message ? formData.personal_message.trim() : null,
      sender_name: formData.sender_name ? formData.sender_name.trim() : null,
      theme: formData.theme,
    };

    try {
      const data = await universeApi.updateUniverse(
        editSession.slug,
        payload,
        editSession.token
      );

      const dateStr = data.birthday_date ? data.birthday_date.slice(0, 10) : "";
      serverDataRef.current = {
        recipient_name: data.recipient_name || "",
        birthday_date: dateStr,
        recipient_timezone: data.recipient_timezone || "Asia/Kolkata",
        personal_message: data.personal_message || "",
        sender_name: data.sender_name || "",
        theme: data.theme || "celestial-blush",
      };

      creatorHistoryService.saveUniverseToHistory(data);
      creatorHistoryService.clearDraft(editSession.slug);

      setSaveStatus("saved");
      setSaveMessage("All changes saved to your universe! ✨");
      setTimeout(() => {
        setSaveStatus("idle");
        setSaveMessage(null);
      }, 3500);
    } catch (err) {
      setSaveStatus("error");
      setSaveMessage(err.message || "Failed to save changes. Please try again.");
      setApiError(err.message || "Failed to save changes.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePublish = async () => {
    if (!validateStep(1)) {
      setStep(1);
      return;
    }

    if (isEditingExisting) {
      // Save universe details and advance cleanly to the Photos step
      await handleSaveChanges();
      setActiveStudioTab("photos");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setIsSubmitting(true);
    setApiError(null);

    const birthdayDateStr = formData.birthday_date.includes("T")
      ? formData.birthday_date.slice(0, 10)
      : formData.birthday_date;
    const payload = {
      recipient_name: formData.recipient_name.trim(),
      birthday_date: birthdayDateStr,
      recipient_timezone: formData.recipient_timezone,
      personal_message: formData.personal_message.trim() || null,
      sender_name: formData.sender_name.trim() || null,
      theme: formData.theme,
    };

    try {
      const data = await universeApi.createUniverse(payload);
      creatorHistoryService.saveUniverseToHistory(data);
      creatorHistoryService.saveSessionEditToken(data.public_slug, data.edit_token);
      creatorHistoryService.saveActiveEditSlug(data.public_slug);

      setPublishedUniverse(data);
      setEditSession({ token: data.edit_token, slug: data.public_slug });
      // Continue cleanly through the optional guided setup tabs (Photos → Soundtrack → Letter Audio → Wishes → Auto-Email → Final Share)
      setActiveStudioTab("photos");
      setSaveStatus("saved");
      setSaveMessage(
        "Universe details saved! Add Photos, Soundtrack, Letter Audio, Wishes & Auto-Email (or skip any step), then publish on the final step."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setApiError(err.message || "A network or server error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(text);
    if (type === "public") {
      setCopiedPublic(true);
      setTimeout(() => setCopiedPublic(false), 2500);
    } else {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2500);
    }
  };

  const selectedThemeConfig = getTheme(formData.theme);
  const { mode, isDark, cycleMode } = useColorMode();

  return (
    <div className="alu-platform-shell relative min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] text-[#4a2835] overflow-x-hidden flex flex-col justify-between selection:bg-pink-200 selection:text-pink-900 dark:selection:bg-purple-500/40 dark:selection:text-white">
      <FloatingParticles themeId={isDark ? "midnight-starlight" : "celestial-blush"} />

      {/* Top Header */}
      <header className="relative z-20 py-3.5 sm:py-4 px-3 sm:px-8 border-b border-pink-100/70 dark:border-purple-400/20 bg-white/70 dark:bg-[#140e24]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-gray-600 hover:text-pink-600 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back to Homepage</span>
            <span className="sm:hidden">Home</span>
          </Link>

          <div className="flex items-center gap-2 min-w-0">
            <span className="font-serif text-base sm:text-lg font-semibold text-gray-900 truncate">
              {platformConfig.brand.name}
            </span>
            <span className="hidden sm:inline-block text-[10px] sm:text-xs px-2.5 py-0.5 rounded-full bg-pink-100 text-pink-700 font-semibold uppercase tracking-wider shrink-0">
              {isEditingExisting ? "Editor Studio" : "Creation Studio"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={cycleMode}
              aria-label={`Switch theme (current: ${mode})`}
              title={`Theme: ${mode} (click to switch)`}
              className="p-2 rounded-full glass-panel-subtle border border-pink-200/70 dark:border-purple-400/30 text-gray-700 dark:text-purple-100 hover:text-pink-600 transition-colors cursor-pointer"
            >
              {mode === "system" ? (
                <Monitor className="w-4 h-4" />
              ) : mode === "dark" ? (
                <Moon className="w-4 h-4 text-amber-300" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
            </button>
            {isEditingExisting && (
              <>
                <button
                  type="button"
                  onClick={handleRotateEditKey}
                  disabled={isRotatingKey}
                  title="Revoke old edit link and generate a new Secret Edit Key"
                  aria-label="Rotate Secret Edit Key"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-gray-600 hover:text-pink-700 bg-white/80 hover:bg-pink-50 border border-pink-200/80 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {isRotatingKey ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">Rotate Key</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  disabled={isSubmitting || saveStatus === "saving"}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-sm transition-all cursor-pointer disabled:opacity-75"
                >
                {saveStatus === "saving" ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : saveStatus === "saved" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-white" />
                    <span>Saved ✨</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
              </>
            )}
            <div className="w-16 text-right text-xs text-pink-600 font-semibold">
              {step <= 4 && `Step ${step}/4`}
            </div>
          </div>
        </div>
      </header>

      {/* Main Studio Container */}
      <main className="relative z-10 flex-1 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 w-full">
        {isLoadingExisting ? (
          <div className="py-20 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-pink-500" />
            <p className="text-sm text-gray-600 font-medium">Securing session and loading universe...</p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Step Progress Bar (Steps 1 to 4) */}
            {step <= 4 && (
              <div className="w-full space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-500 px-1">
                  <span className={step >= 1 ? "text-pink-700" : ""}>1. Recipient</span>
                  <span className={step >= 2 ? "text-pink-700" : ""}>2. Message</span>
                  <span className={step >= 3 ? "text-pink-700" : ""}>3. Theme</span>
                  <span className={step >= 4 ? "text-pink-700" : ""}>4. Preview</span>
                </div>
                <div className="w-full h-2 rounded-full bg-pink-100/80 overflow-hidden">
                  <motion.div
                    className="h-full bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 rounded-full"
                    initial={{ width: "25%" }}
                    animate={{ width: `${(step / 4) * 100}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
              </div>
            )}

            {/* One-Time Banner after Rotating Secret Edit Key */}
            {rotatedEditUrl && (
              <div className="p-4 rounded-2xl bg-purple-50/90 border border-purple-200 text-purple-950 text-xs sm:text-sm space-y-2 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-purple-600" />
                    New Private Edit Link (old link is now revoked)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyRotatedLink}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {copiedRotated ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedRotated ? "Copied!" : "Copy New Link"}</span>
                  </button>
                </div>
                <p className="text-[11px] font-mono break-all bg-white/80 rounded-xl px-3 py-2 border border-purple-100">
                  {rotatedEditUrl}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <a
                    href={buildEmailSelfEditLinkUrl({
                      recipientName: formData.recipient_name,
                      publicUrl:
                        typeof window !== "undefined"
                          ? `${window.location.origin}/birthday/${editSession.slug}`
                          : `/birthday/${editSession.slug}`,
                      editUrl: rotatedEditUrl,
                    })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-purple-100/70 text-purple-800 border border-purple-200 text-xs font-medium"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email Link to Myself</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAccessCard({
                        recipientName: formData.recipient_name,
                        slug: editSession.slug,
                        publicUrl:
                          typeof window !== "undefined"
                            ? `${window.location.origin}/birthday/${editSession.slug}`
                            : `/birthday/${editSession.slug}`,
                        editUrl: rotatedEditUrl,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-purple-100/70 text-purple-800 border border-purple-200 text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Access Card (.txt)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Save Status Feedback Toast */}
            {saveMessage && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className={`p-3.5 rounded-2xl text-xs sm:text-sm flex items-center gap-2.5 shadow-sm border ${
                  saveStatus === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : saveStatus === "saved"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-pink-50 border-pink-200 text-pink-800"
                }`}
              >
                {saveStatus === "saving" && <Loader2 className="w-4 h-4 animate-spin text-pink-600" />}
                {saveStatus === "saved" && <Check className="w-4 h-4 text-emerald-600" />}
                {saveStatus === "error" && <AlertCircle className="w-4 h-4 text-rose-600" />}
                <span className="font-medium">{saveMessage}</span>
              </motion.div>
            )}

            {/* Recovered Unsaved Draft Prompt */}
            {recoveredDraft && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-900 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>
                    Unsaved edits detected from an earlier session
                    {recoveredDraft.saved_at ? ` (${new Date(recoveredDraft.saved_at).toLocaleTimeString()})` : ""}.
                  </span>
                </div>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={handleApplyDraft}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 transition-all cursor-pointer shadow-sm"
                  >
                    Restore Edits
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardDraft}
                    className="px-3 py-1.5 rounded-full text-xs font-medium text-amber-800 hover:bg-amber-100 transition-all cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              </motion.div>
            )}

            {/* Error Banner */}
            {apiError && (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-3">
                <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-600 mt-0.5" />
                <div className="flex-1">
                  <p className="font-semibold">Notice</p>
                  <p>{apiError}</p>
                </div>
              </div>
            )}

            {/* Studio Mode Switcher (When editing existing universe) */}
            {isEditingExisting && (
              <div className="flex items-center justify-center p-1 rounded-2xl bg-white/80 border border-pink-100 shadow-sm max-w-3xl mx-auto overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("details")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    activeStudioTab === "details"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Universe Details
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("photos")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeStudioTab === "photos"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Photos ({mediaList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("audio")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeStudioTab === "audio"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Soundtrack {audioConfig?.is_enabled ? "♪" : ""}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("letter_audio")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeStudioTab === "letter_audio"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Letter Audio</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("wishes")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeStudioTab === "wishes"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <MessageSquareHeart className="w-3.5 h-3.5" />
                  <span>Wishes</span>
                  {wishesStats?.pending_approval > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                        activeStudioTab === "wishes"
                          ? "bg-white text-pink-600"
                          : "bg-amber-500 text-white animate-pulse"
                      }`}
                    >
                      {wishesStats.pending_approval}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("delivery")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeStudioTab === "delivery"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Auto-Email</span>
                </button>
              </div>
            )}

            {isEditingExisting && activeStudioTab === "delivery" ? (
              <motion.div
                key="delivery-studio-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-8"
              >
                <AutoDeliveryManager
                  slug={editSession.slug}
                  editToken={editSession.token}
                  recipientName={formData.recipient_name}
                  recipientTimezone={formData.recipient_timezone}
                />

                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-pink-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("wishes");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Back: Wishes
                  </button>
                  <div className="w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadAccessCard({
                          recipientName: formData.recipient_name,
                          slug: editSession.slug,
                          publicUrl: `${window.location.origin}/birthday/${editSession.slug}`,
                          editUrl: `${window.location.origin}/create#edit=${editSession.token}&slug=${editSession.slug}`,
                        })
                      }
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-all cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save Access Card</span>
                    </button>
                    <Link
                      to={`/birthday/${editSession.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 shadow-md hover:from-pink-600 hover:to-purple-600 transition-all"
                    >
                      <span>Finish &amp; View Live Universe ✨</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            ) : isEditingExisting && activeStudioTab === "wishes" ? (
              <motion.div
                key="wishes-studio-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-6"
              >
                <WishesModerationManager
                  slug={editSession.slug}
                  editToken={editSession.token}
                  recipientName={formData.recipient_name}
                  themeConfig={selectedThemeConfig}
                  onStatsUpdate={(updated) => setWishesStats(updated)}
                />

                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-pink-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("letter_audio");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Back: Letter Audio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("delivery");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-md hover:from-pink-600 hover:to-rose-600 transition-all cursor-pointer"
                  >
                    <span>Next: Auto-Email</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ) : isEditingExisting && activeStudioTab === "audio" ? (
              <motion.div
                key="audio-studio-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-8"
              >
                <div className="space-y-1 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                    <Music className="w-3.5 h-3.5" />
                    <span>Birthday Atmosphere Studio</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
                    Soundtrack for {formData.recipient_name || "Your Loved One"}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-600 font-light">
                    Choose from our curated music library or upload a custom personal MP3 track. Music will never autoplay, ensuring a thoughtful recipient experience.
                  </p>
                </div>

                <AudioExperienceManager
                  slug={editSession.slug}
                  editToken={editSession.token}
                  currentAudio={audioConfig}
                  onAudioUpdated={(updated) => setAudioConfig(updated)}
                  themeConfig={selectedThemeConfig}
                />

                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-pink-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("photos");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Back: Photos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("letter_audio");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-md hover:from-pink-600 hover:to-rose-600 transition-all cursor-pointer"
                  >
                    <span>Next: Letter Audio</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ) : isEditingExisting && activeStudioTab === "letter_audio" ? (
              <motion.div
                key="letter-audio-studio-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-8"
              >
                <LetterAudioManager
                  slug={editSession.slug}
                  editToken={editSession.token}
                  personalMessage={formData.personal_message}
                />

                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-pink-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("audio");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Back: Soundtrack
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("wishes");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-md hover:from-pink-600 hover:to-rose-600 transition-all cursor-pointer"
                  >
                    <span>Next: Wishes</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ) : isEditingExisting && activeStudioTab === "photos" ? (
              <motion.div
                key="photos-studio-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-8"
              >
                <div className="space-y-1 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Memory Constellation Studio</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
                    Photographs for {formData.recipient_name || "Your Loved One"}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-600 font-light">
                    Upload, caption, and reorder photographs directly in the cloud. All changes reflect immediately in the public constellation gallery.
                  </p>
                </div>

                <MediaUploader
                  slug={editSession.slug}
                  editToken={editSession.token}
                  onMediaUploaded={handleMediaUploaded}
                  existingCount={mediaList.length}
                />

                <MediaManager
                  slug={editSession.slug}
                  editToken={editSession.token}
                  mediaList={mediaList}
                  recipientName={formData.recipient_name || "Loved One"}
                  themeId={formData.theme || "celestial-blush"}
                  onMediaUpdated={handleMediaUpdated}
                  onMediaDeleted={handleMediaDeleted}
                  onMediaReordered={handleMediaReordered}
                />

                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-pink-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("details");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Back: Details
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudioTab("audio");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-md hover:from-pink-600 hover:to-rose-600 transition-all cursor-pointer"
                  >
                    <span>Next: Soundtrack</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ) : (
              <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-6"
                >
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Step 1: The Honoree</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
                      Who is this universe for?
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-600 font-light">
                      Enter the name of your loved one and their birthday to generate their unique universe.
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <label
                        htmlFor="recipient_name"
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
                      >
                        Recipient's Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="recipient_name"
                        type="text"
                        placeholder="e.g. Maya Lin, Sophia, Alexander"
                        value={formData.recipient_name}
                        onChange={(e) => {
                          setFormData({ ...formData, recipient_name: e.target.value });
                          if (errors.recipient_name) setErrors({ ...errors, recipient_name: null });
                        }}
                        className={`w-full px-4 py-3 rounded-2xl bg-white/90 border ${
                          errors.recipient_name ? "border-rose-400 focus:ring-rose-400" : "border-pink-200 focus:ring-pink-400"
                        } text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 shadow-sm transition-all`}
                      />
                      {errors.recipient_name && (
                        <p className="mt-1.5 text-xs text-rose-600 font-medium">{errors.recipient_name}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="birthday_date"
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
                      >
                        Birthday Date <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="birthday_date"
                        type="date"
                        value={formData.birthday_date}
                        onChange={(e) => {
                          setFormData({ ...formData, birthday_date: e.target.value });
                          if (errors.birthday_date) setErrors({ ...errors, birthday_date: null });
                        }}
                        className={`w-full px-4 py-3 rounded-2xl bg-white/90 border ${
                          errors.birthday_date ? "border-rose-400 focus:ring-rose-400" : "border-pink-200 focus:ring-pink-400"
                        } text-gray-800 text-sm focus:outline-none focus:ring-2 shadow-sm transition-all`}
                      />
                      {errors.birthday_date && (
                        <p className="mt-1.5 text-xs text-rose-600 font-medium">{errors.birthday_date}</p>
                      )}
                    </div>

                    <div>
                      <TimezoneSelect
                        id="recipient_timezone"
                        value={formData.recipient_timezone}
                        onChange={(tz) => {
                          setFormData({ ...formData, recipient_timezone: tz });
                          if (errors.recipient_timezone) {
                            setErrors({ ...errors, recipient_timezone: null });
                          }
                        }}
                        detectedTimezone={detectedTz}
                        detectionFailed={tzDetectionFailed}
                        error={errors.recipient_timezone}
                      />
                    </div>
                  </div>

                  <div className="pt-4 flex items-center justify-between">
                    {isEditingExisting ? (
                      <button
                        type="button"
                        onClick={handleSaveChanges}
                        disabled={isSubmitting || saveStatus === "saving"}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-pink-700 bg-pink-50 hover:bg-pink-100 border border-pink-200 transition-all cursor-pointer disabled:opacity-75"
                      >
                        {saveStatus === "saving" ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : saveStatus === "saved" ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Saved ✨</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5 text-pink-600" />
                            <span>Save Changes</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div />
                    )}
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer"
                    >
                      <span>Continue to Message</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-6"
                >
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                      <Mail className="w-3.5 h-3.5" />
                      <span>Step 2: Words From The Heart</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
                      Pen your personal message
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-600 font-light">
                      This will be tucked inside an interactive digital letter envelope for {formData.recipient_name || "them"}.
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <label
                        htmlFor="personal_message"
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
                      >
                        Personal Letter / Birthday Wishes
                      </label>
                      <textarea
                        id="personal_message"
                        rows={6}
                        placeholder="On this special day, I wanted to create a space that reminds you how cherished and adored you are..."
                        value={formData.personal_message}
                        onChange={(e) => setFormData({ ...formData, personal_message: e.target.value })}
                        className="w-full px-4 py-3 rounded-2xl bg-white/90 border border-pink-200 text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400 shadow-sm transition-all"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sender_name"
                        className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1.5"
                      >
                        Sender Signature (Display Name)
                      </label>
                      <input
                        id="sender_name"
                        type="text"
                        placeholder="e.g. Yours Always, Alex"
                        value={formData.sender_name}
                        onChange={(e) => setFormData({ ...formData, sender_name: e.target.value })}
                        className="w-full px-4 py-3 rounded-2xl bg-white/90 border border-pink-200 text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400 shadow-sm transition-all"
                      />
                    </div>
                  </div>

                  <div className="pt-4 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                    >
                      Back
                    </button>
                    <div className="flex items-center gap-3">
                      {isEditingExisting && (
                        <button
                          type="button"
                          onClick={handleSaveChanges}
                          disabled={isSubmitting || saveStatus === "saving"}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-pink-700 bg-pink-50 hover:bg-pink-100 border border-pink-200 transition-all cursor-pointer disabled:opacity-75"
                        >
                          {saveStatus === "saving" ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Saving...</span>
                            </>
                          ) : saveStatus === "saved" ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Saved ✨</span>
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5 text-pink-600" />
                              <span>Save Changes</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleNext}
                        className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer"
                      >
                        <span>Choose Theme</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  key="step3"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-6"
                >
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                      <Palette className="w-3.5 h-3.5" />
                      <span>Step 3: Visual Atmosphere</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
                      Select a visual theme
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-600 font-light">
                      Choose an ethereal aesthetic palette to bathe the birthday universe in romance.
                    </p>
                  </div>

                  {/* Themes Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {THEMES.map((t) => {
                      const isSelected = formData.theme === t.id;
                      return (
                        <div
                          key={t.id}
                          onClick={() => setFormData({ ...formData, theme: t.id })}
                          className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? "border-pink-500 bg-white/95 shadow-md shadow-pink-200/50 scale-[1.02]"
                              : "border-pink-100/70 bg-white/60 hover:bg-white/80"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-serif font-semibold text-gray-900 text-sm">
                              {t.name}
                            </span>
                            <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-pink-50 text-pink-700">
                              {t.tag}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 font-light mb-3">
                            {t.description}
                          </p>
                          <div className="flex items-center justify-between pt-2 border-t border-pink-100">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-4 h-4 rounded-full border border-gray-200 shadow-inner"
                                style={{ backgroundColor: t.previewColor }}
                              />
                              <span className="text-[10px] text-gray-400">Palette Preview</span>
                            </div>
                            {isSelected && (
                              <Check className="w-4 h-4 text-pink-600" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-4 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                    >
                      Back
                    </button>
                    <div className="flex items-center gap-3">
                      {isEditingExisting && (
                        <button
                          type="button"
                          onClick={handleSaveChanges}
                          disabled={isSubmitting || saveStatus === "saving"}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-pink-700 bg-pink-50 hover:bg-pink-100 border border-pink-200 transition-all cursor-pointer disabled:opacity-75"
                        >
                          {saveStatus === "saving" ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Saving...</span>
                            </>
                          ) : saveStatus === "saved" ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Saved ✨</span>
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5 text-pink-600" />
                              <span>Save Changes</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleNext}
                        className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer"
                      >
                        <span>Preview Universe</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {step === 4 && (
                <motion.div
                  key="step4"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-xl space-y-6"
                >
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Step 4: Personalized Preview</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
                      Review & Publish
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-600 font-light">
                      Confirm the personalized details for {formData.recipient_name}.
                    </p>
                  </div>

                  {/* Mock Preview Card */}
                  <div
                    className={`rounded-2xl p-6 border shadow-sm space-y-4 bg-gradient-to-b ${selectedThemeConfig.bgGradient} ${selectedThemeConfig.textColor}`}
                  >
                    <div className="flex items-center justify-between border-b border-pink-100/60 pb-3">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-700">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>A Little Universe Experience</span>
                      </div>
                      <span className="text-[10px] uppercase font-semibold text-gray-400">
                        Theme: {selectedThemeConfig.name}
                      </span>
                    </div>

                    <div className="text-center py-4 space-y-2">
                      <h3 className="text-2xl sm:text-4xl font-serif font-light">
                        Happy Birthday,{" "}
                        <span className={`italic font-normal text-transparent bg-clip-text bg-gradient-to-r ${selectedThemeConfig.accentGradient}`}>
                          {formData.recipient_name || "My Love"}
                        </span>
                      </h3>
                      <div className="flex items-center justify-center gap-2 text-xs text-gray-500 font-medium">
                        <span>Target Date: {formData.birthday_date || "Upcoming"}</span>
                        {formData.recipient_timezone && (
                          <>
                            <span className="text-gray-300">•</span>
                            <span className="inline-flex items-center gap-1 text-pink-600 font-normal">
                              <Globe className="w-3 h-3" />
                              <span>{formData.recipient_timezone.replace(/_/g, " ")}</span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {formData.personal_message ? (
                      <div className="space-y-3 pt-2 text-left">
                        <div className="flex items-center justify-between border-t border-pink-100/60 pt-3">
                          <span className="text-xs font-semibold text-pink-700 uppercase tracking-wider flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5" />
                            <span>Interactive Love Letter Experience</span>
                          </span>
                          <span className="text-[10px] text-gray-400">Test Wax Seal & Unfolding</span>
                        </div>
                        <div className="rounded-2xl p-3 sm:p-5 bg-white/60 backdrop-blur-md border border-pink-100 shadow-sm flex items-center justify-center">
                          <InteractiveLoveLetter
                            recipientName={formData.recipient_name || "My Love"}
                            senderName={formData.sender_name}
                            message={formData.personal_message}
                            themeId={formData.theme}
                            isOpen={true}
                            standalone={true}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-white/50 border border-dashed border-pink-200 text-center text-xs text-gray-500">
                        No personal letter added (optional). You can add one in Step 2.
                      </div>
                    )}

                    {/* Soundtrack Preview Indicator if configured */}
                    {audioConfig?.is_configured && audioConfig?.is_enabled && (
                      <div className="flex items-center justify-between p-3.5 rounded-xl bg-white/70 border border-pink-100 text-xs text-gray-700">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-pink-100 text-pink-600 flex items-center justify-center">
                            <Music className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <p className="font-semibold text-gray-900">{audioConfig.title || "Soundtrack"}</p>
                            <p className="text-[10px] text-gray-500">{audioConfig.artist || "Ambient Track"}</p>
                          </div>
                        </div>
                        <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-pink-50 text-pink-600 border border-pink-100">
                          Soundtrack Active
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-4 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting || saveStatus === "saving"}
                      onClick={handlePublish}
                      className={`inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-sm font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-xl shadow-pink-500/25 transition-all transform hover:-translate-y-0.5 cursor-pointer ${
                        isSubmitting || saveStatus === "saving" ? "opacity-75 cursor-not-allowed" : ""
                      }`}
                    >
                      {isSubmitting || saveStatus === "saving" ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{isEditingExisting ? "Saving Changes..." : "Processing Your Universe..."}</span>
                        </>
                      ) : saveStatus === "saved" ? (
                        <>
                          <Check className="w-4 h-4 text-white" />
                          <span>Changes Saved! ✨</span>
                        </>
                      ) : (
                        <>
                          <span>Save &amp; Next: Photos</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              )}

              {step === 5 && publishedUniverse && (
                <motion.div
                  key="step5"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="glass-panel rounded-3xl p-6 sm:p-10 border border-white shadow-2xl space-y-8 text-center"
                >
                  <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto text-emerald-600 shadow-lg shadow-emerald-200/50">
                    <Sparkles className="w-8 h-8" />
                  </div>

                  <div className="space-y-2">
                    <h2 className="text-3xl sm:text-4xl font-serif text-gray-900 font-bold">
                      Your Universe is Live! 🎉
                    </h2>
                    <p className="text-sm text-gray-600 font-light max-w-md mx-auto">
                      A personalized birthday space has been created for{" "}
                      <span className="font-semibold text-pink-700">{publishedUniverse.recipient_name}</span>.
                    </p>
                  </div>

                  {/* Public Link Card */}
                  <div className="p-5 rounded-2xl bg-white/90 border border-pink-100 shadow-sm text-left space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-pink-700">
                        1. Public Sharing URL (For Recipient)
                      </span>
                      <span className="text-[10px] text-gray-400">Share with loved one</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}${publishedUniverse.public_url}`}
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-pink-50/50 border border-pink-200 font-mono text-xs text-gray-800 focus:outline-none select-all"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(`${window.location.origin}${publishedUniverse.public_url}`, "public")}
                        className="px-4 py-2.5 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      >
                        {copiedPublic ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedPublic ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Secret Editing Link Card with Fragment Security */}
                  <div className="p-5 rounded-2xl bg-purple-50/70 border border-purple-200 text-left space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-purple-900">
                        <Lock className="w-4 h-4 text-purple-600 flex-shrink-0" />
                        <span className="text-xs font-bold uppercase tracking-wider">
                          2. Secret Editing Link (Fragment-Secured)
                        </span>
                      </div>
                      <span className="text-[10px] uppercase font-semibold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full">
                        Private Access
                      </span>
                    </div>

                    <p className="text-xs text-purple-800/90 leading-relaxed">
                      Save this link now. Because accounts are not required, this link contains your 256-bit cryptographic token in a URL fragment (<code className="bg-purple-100 px-1 py-0.5 rounded text-purple-900 font-mono font-semibold">#edit=...</code>). Because fragments remain strictly on your device, your token is never transmitted in server access logs or browser referrer headers.
                    </p>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}/create#edit=${publishedUniverse.edit_token}&slug=${publishedUniverse.public_slug}`}
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-purple-200 font-mono text-xs text-purple-900 focus:outline-none select-all"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(`${window.location.origin}/create#edit=${publishedUniverse.edit_token}&slug=${publishedUniverse.public_slug}`, "secret")}
                        className="px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      >
                        {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedSecret ? "Copied" : "Copy Secret"}</span>
                      </button>
                    </div>

                    {/* Effortless 1-Click Backup Buttons (no memorizing tokens!) */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={buildEmailSelfEditLinkUrl({
                          recipientName: publishedUniverse.recipient_name,
                          publicUrl: `${window.location.origin}${publishedUniverse.public_url}`,
                          editUrl: `${window.location.origin}/create#edit=${publishedUniverse.edit_token}&slug=${publishedUniverse.public_slug}`,
                        })}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-purple-100/70 text-purple-800 border border-purple-200 text-xs font-semibold transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Email Link to Myself</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          downloadAccessCard({
                            recipientName: publishedUniverse.recipient_name,
                            slug: publishedUniverse.public_slug,
                            publicUrl: `${window.location.origin}${publishedUniverse.public_url}`,
                            editUrl: `${window.location.origin}/create#edit=${publishedUniverse.edit_token}&slug=${publishedUniverse.public_slug}`,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-purple-100/70 text-purple-800 border border-purple-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Access Card (.txt)</span>
                      </button>
                    </div>
                  </div>

                  {/* Section: Add Photographs & Memories */}
                  <div className="pt-6 border-t border-pink-100 text-left space-y-6">
                    <div className="space-y-1 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Memory Constellation (Optional)</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-serif text-gray-900 font-bold">
                        Pin Photographs for {publishedUniverse.recipient_name}
                      </h3>
                      <p className="text-xs text-gray-500 font-light">
                        Upload photos now to illuminate {publishedUniverse.recipient_name}&apos;s constellation gallery, or add them anytime using your secret editing link.
                      </p>
                    </div>

                    <MediaUploader
                      slug={publishedUniverse.public_slug}
                      editToken={publishedUniverse.edit_token}
                      onMediaUploaded={handleMediaUploaded}
                      existingCount={mediaList.length}
                    />

                    <MediaManager
                      slug={publishedUniverse.public_slug}
                      editToken={publishedUniverse.edit_token}
                      mediaList={mediaList}
                      recipientName={publishedUniverse.recipient_name || "Loved One"}
                      themeId={publishedUniverse.theme || "celestial-blush"}
                      onMediaUpdated={handleMediaUpdated}
                      onMediaDeleted={handleMediaDeleted}
                      onMediaReordered={handleMediaReordered}
                    />
                  </div>

                  {/* Section: Add Background Music */}
                  <div className="pt-6 border-t border-pink-100 text-left space-y-6">
                    <div className="space-y-1 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
                        <Music className="w-3.5 h-3.5" />
                        <span>Birthday Atmosphere (Optional)</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-serif text-gray-900 font-bold">
                        Add Soundtrack for {publishedUniverse.recipient_name}
                      </h3>
                      <p className="text-xs text-gray-500 font-light">
                        Select an ambient track from our curated library or upload a cherished MP3 song. Audio will never autoplay and will wait for your loved one to press play.
                      </p>
                    </div>

                    <AudioExperienceManager
                      slug={publishedUniverse.public_slug}
                      editToken={publishedUniverse.edit_token}
                      currentAudio={audioConfig}
                      onAudioUpdated={(updated) => setAudioConfig(updated)}
                      themeConfig={selectedThemeConfig}
                    />
                  </div>

                  {/* Bottom Action Buttons */}
                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Link
                      to={publishedUniverse.public_url}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 shadow-md transition-all cursor-pointer"
                    >
                      <span>Visit Your Birthday Universe</span>
                      <ExternalLink className="w-4 h-4" />
                    </Link>

                    <Link
                      to="/"
                      className="w-full sm:w-auto px-6 py-3.5 rounded-full text-sm font-medium text-gray-700 bg-white/80 border border-pink-200 hover:bg-pink-50 transition-all text-center"
                    >
                      Return to Homepage
                    </Link>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            )}
          </div>
        )}
      </main>

      {/* Global Footer */}
      <footer className="relative z-20 py-6 px-4 border-t border-pink-100/70 bg-white/40 text-center text-xs text-gray-500">
        <p>
          {platformConfig.brand.name} • {platformConfig.brand.creator}
        </p>
      </footer>
    </div>
  );
}
