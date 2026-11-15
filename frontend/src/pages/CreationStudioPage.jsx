import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Heart,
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
} from "lucide-react";
import FloatingParticles from "../components/FloatingParticles";
import MediaUploader from "../components/MediaUploader";
import MediaManager from "../components/MediaManager";
import AudioExperienceManager from "../components/AudioExperienceManager";
import platformConfig from "../config/platformConfig";
import { THEMES, getTheme } from "../config/themes";
import universeApi from "../api/universeApi";
import creatorHistoryService from "../services/creatorHistoryService";
import InteractiveLoveLetter from "../components/InteractiveLoveLetter";

/**
 * Safely parse credentials from the client-side URL fragment (#edit=TOKEN&slug=SLUG)
 * or active session memory
 */
function parseFragmentCredentials() {
  if (typeof window === "undefined") {
    return { token: null, slug: null };
  }
  if (window.location.hash) {
    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const params = new URLSearchParams(hash);
    const token = params.get("edit");
    const slug = params.get("slug");
    if (token && slug) {
      return { token, slug };
    }
  }

  // Fallback: check query param and session storage
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const querySlug = searchParams.get("slug");
    if (querySlug) {
      const sessionToken = creatorHistoryService.getSessionEditToken(querySlug);
      if (sessionToken) {
        return { token: sessionToken, slug: querySlug };
      }
    }
  } catch {
    // Ignore URLSearchParams error in SSR or edge cases
  }

  return { token: null, slug: null };
}

export default function CreationStudioPage() {
  // Capture credentials exclusively from URL fragment (#) or active session
  const [editSession, setEditSession] = useState(() => parseFragmentCredentials());

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    recipient_name: "",
    birthday_date: "",
    personal_message: "",
    sender_name: "",
    theme: "celestial-blush",
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [publishedUniverse, setPublishedUniverse] = useState(null);

  // Copy button feedback states
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Existing universe editing mode
  const isEditingExisting = Boolean(editSession.token && editSession.slug);
  const [isLoadingExisting, setIsLoadingExisting] = useState(() => {
    const creds = parseFragmentCredentials();
    return Boolean(creds.token && creds.slug);
  });
  const [activeStudioTab, setActiveStudioTab] = useState("details"); // "details" | "photos" | "audio"
  const [mediaList, setMediaList] = useState([]);
  const [audioConfig, setAudioConfig] = useState(null);

  useEffect(() => {
    const creds = editSession.token && editSession.slug ? editSession : parseFragmentCredentials();
    if (creds.token && creds.slug) {
      // SECURITY: Immediately scrub the secret token fragment from browser address bar and history
      window.history.replaceState(null, "", window.location.pathname);
      creatorHistoryService.saveSessionEditToken(creds.slug, creds.token);

      universeApi
        .getUniverse(creds.slug)
        .then((data) => {
          creatorHistoryService.saveUniverseToHistory(data);
          const dateStr = data.birthday_date ? data.birthday_date.slice(0, 10) : "";
          setFormData({
            recipient_name: data.recipient_name || "",
            birthday_date: dateStr,
            personal_message: data.personal_message || "",
            sender_name: data.sender_name || "",
            theme: data.theme || "celestial-blush",
          });
          setIsLoadingExisting(false);
        })
        .catch((err) => {
          setApiError(err.message);
          setIsLoadingExisting(false);
        });

      universeApi
        .getUniverseMedia(creds.slug)
        .then((items) => {
          setMediaList(items || []);
        })
        .catch(() => {});

      universeApi
        .getUniverseAudio(creds.slug)
        .then((data) => {
          setAudioConfig(data);
        })
        .catch(() => {});
    }
  }, [editSession]);

  const handleMediaUploaded = (newRecord) => {
    setMediaList((prev) => [...prev, newRecord]);
  };

  const handleMediaUpdated = (updatedRecord) => {
    setMediaList((prev) =>
      prev.map((item) => (item.id === updatedRecord.id ? updatedRecord : item))
    );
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
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(prev + 1, 4));
    }
  };

  const handleBack = () => {
    setStep((prev) => Math.max(prev - 1, 1));
  };

  const handlePublish = async () => {
    if (!validateStep(1)) {
      setStep(1);
      return;
    }

    setIsSubmitting(true);
    setApiError(null);

    const isoDate = new Date(formData.birthday_date).toISOString();
    const payload = {
      recipient_name: formData.recipient_name.trim(),
      birthday_date: isoDate,
      personal_message: formData.personal_message.trim() || null,
      sender_name: formData.sender_name.trim() || null,
      theme: formData.theme,
    };

    try {
      if (isEditingExisting && editSession.slug && editSession.token) {
        // Update existing universe via X-Edit-Token header
        const data = await universeApi.updateUniverse(
          editSession.slug,
          payload,
          editSession.token
        );

        creatorHistoryService.saveUniverseToHistory(data);
        creatorHistoryService.saveSessionEditToken(data.public_slug, editSession.token);

        setPublishedUniverse({
          ...data,
          public_url: `/birthday/${data.public_slug}`,
          edit_url: `/create#edit=${editSession.token}&slug=${data.public_slug}`,
          edit_token: editSession.token,
        });
        setStep(5);
      } else {
        // Create new universe
        const data = await universeApi.createUniverse(payload);
        creatorHistoryService.saveUniverseToHistory(data);
        creatorHistoryService.saveSessionEditToken(data.public_slug, data.edit_token);

        setPublishedUniverse(data);
        setEditSession({ token: data.edit_token, slug: data.public_slug });
        setStep(5);
      }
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

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] text-[#4a2835] overflow-x-hidden flex flex-col justify-between selection:bg-pink-200 selection:text-pink-900">
      <FloatingParticles />

      {/* Top Header */}
      <header className="relative z-20 py-4 px-4 sm:px-8 border-b border-pink-100/70 bg-white/70 backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-gray-600 hover:text-pink-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Homepage</span>
          </Link>

          <div className="flex items-center gap-2">
            <span className="font-serif text-lg font-semibold text-gray-900">
              {platformConfig.brand.name}
            </span>
            <span className="text-[10px] sm:text-xs px-2.5 py-0.5 rounded-full bg-pink-100 text-pink-700 font-semibold uppercase tracking-wider">
              {isEditingExisting ? "Editor Studio" : "Creation Studio"}
            </span>
          </div>

          <div className="w-16 text-right text-xs text-pink-600 font-semibold">
            {step <= 4 && `Step ${step}/4`}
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
              <div className="flex items-center justify-center p-1 rounded-2xl bg-white/80 border border-pink-100 shadow-sm max-w-md mx-auto">
                <button
                  type="button"
                  onClick={() => setActiveStudioTab("details")}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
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
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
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
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeStudioTab === "audio"
                      ? "bg-pink-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Soundtrack {audioConfig?.is_enabled ? "♪" : ""}</span>
                </button>
              </div>
            )}

            {isEditingExisting && activeStudioTab === "audio" ? (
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
                    onClick={() => setActiveStudioTab("details")}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Edit Universe Details
                  </button>
                  <Link
                    to={`/birthday/${editSession.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-md hover:from-pink-600 hover:to-rose-600 transition-all"
                  >
                    <span>View Public Universe</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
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
                  onMediaUpdated={handleMediaUpdated}
                  onMediaDeleted={handleMediaDeleted}
                  onMediaReordered={handleMediaReordered}
                />

                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-pink-100">
                  <button
                    type="button"
                    onClick={() => setActiveStudioTab("details")}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-white/80 transition-all cursor-pointer"
                  >
                    ← Edit Universe Details
                  </button>
                  <Link
                    to={`/birthday/${editSession.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-md hover:from-pink-600 hover:to-rose-600 transition-all"
                  >
                    <span>View Public Universe</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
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
                  </div>

                  <div className="pt-4 flex justify-end">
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
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer"
                    >
                      <span>Choose Theme</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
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
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer"
                    >
                      <span>Preview Universe</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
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
                      <p className="text-xs text-gray-500 font-medium">
                        Target Date: {formData.birthday_date || "Upcoming"}
                      </p>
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
                      disabled={isSubmitting}
                      onClick={handlePublish}
                      className={`inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-sm font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-xl shadow-pink-500/25 transition-all transform hover:-translate-y-0.5 cursor-pointer ${
                        isSubmitting ? "opacity-75 cursor-not-allowed" : ""
                      }`}
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Processing Your Universe...</span>
                        </>
                      ) : (
                        <>
                          <Heart className="w-4 h-4 fill-white" />
                          <span>{isEditingExisting ? "Save Changes" : "Publish Birthday Universe ✨"}</span>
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
