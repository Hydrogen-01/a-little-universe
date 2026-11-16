import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  X,
  Send,
  Image as ImageIcon,
  Mic,
  Square,
  Trash2,
  AlertCircle,
  Eye,
  Edit3,
  CheckCircle2,
  Play,
  Pause,
  Upload,
  UserCheck,
  UserX,
} from "lucide-react";
import universeApi from "../api/universeApi";

export default function WishComposer({
  slug,
  recipientName,
  themeConfig,
  isOpen,
  onClose,
  onWishSubmitted,
}) {
  const shouldReduceMotion = useReducedMotion();

  // Form State
  const [displayName, setDisplayName] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState([]);
  const [voiceNote, setVoiceNote] = useState(null);

  // Tabs & Views
  const [activeTab, setActiveTab] = useState("write"); // 'write' | 'preview'
  const [audioInputMode, setAudioInputMode] = useState("record"); // 'record' | 'upload'

  // Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingError, setRecordingError] = useState(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);
  const streamRef = useRef(null);

  // Voice Note Playback State
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioPlayerRef = useRef(null);

  // Lifecycle & Submission State
  const [status, setStatus] = useState("idle"); // 'idle' | 'submitting' | 'success' | 'error'
  const [statusStep, setStatusStep] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submittedData, setSubmittedData] = useState(null);

  const fileInputRef = useRef(null);
  const audioFileInputRef = useRef(null);
  const modalRef = useRef(null);

  const photosRef = useRef(photos);
  const voiceNoteRef = useRef(voiceNote);

  useEffect(() => {
    photosRef.current = photos;
    voiceNoteRef.current = voiceNote;
  }, [photos, voiceNote]);

  const stopMicrophoneStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const resetForm = useCallback(() => {
    setDisplayName("");
    setIsAnonymous(false);
    setMessage("");
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPhotos([]);
    if (voiceNoteRef.current?.previewUrl) URL.revokeObjectURL(voiceNoteRef.current.previewUrl);
    setVoiceNote(null);
    setStatus("idle");
    setStatusStep("");
    setErrorMessage("");
    setSubmittedData(null);
    setActiveTab("write");
  }, []);

  const handleDismiss = useCallback(() => {
    if (status === "submitting") return;
    if (status === "success") {
      resetForm();
    }
    onClose();
  }, [status, resetForm, onClose]);

  // Keyboard accessibility: Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isOpen && status !== "submitting") {
        handleDismiss();
      }
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [isOpen, status, handleDismiss]);

  // Clean up object URLs and active audio tracks on unmount
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      if (voiceNoteRef.current?.previewUrl) {
        URL.revokeObjectURL(voiceNoteRef.current.previewUrl);
      }
      stopMicrophoneStream();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [stopMicrophoneStream]);

  // -------------------------------------------------------------------------
  // Photo Attachments Handling
  // -------------------------------------------------------------------------
  const handlePhotoSelect = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const availableSlots = 3 - photos.length;
    if (availableSlots <= 0) {
      alert("You can attach up to 3 photos.");
      return;
    }

    const selectedFiles = files.slice(0, availableSlots);
    const validMimes = ["image/jpeg", "image/png", "image/webp"];
    const maxBytes = 10 * 1024 * 1024; // 10MB

    const newPhotos = [];
    for (const file of selectedFiles) {
      if (!validMimes.includes(file.type.toLowerCase())) {
        alert(`File '${file.name}' is not supported. Please use JPEG, PNG, or WebP.`);
        continue;
      }
      if (file.size > maxBytes) {
        alert(`File '${file.name}' exceeds the 10 MB limit.`);
        continue;
      }
      newPhotos.push({
        id: Math.random().toString(36).substring(2, 9),
        file,
        previewUrl: URL.createObjectURL(file),
        name: file.name,
        size: file.size,
      });
    }

    setPhotos((prev) => [...prev, ...newPhotos]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removePhoto = (id) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  // -------------------------------------------------------------------------
  // Voice Note Recording Handling
  // -------------------------------------------------------------------------
  const startRecording = async () => {
    setRecordingError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setRecordingError("Voice recording is not supported in this browser. Please upload an audio file instead.");
      setAudioInputMode("upload");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const options = mimeType ? { mimeType } : {};
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const recordedBlob = new Blob(audioChunksRef.current, {
          type: mimeType || "audio/webm",
        });
        const previewUrl = URL.createObjectURL(recordedBlob);
        setVoiceNote({
          blob: recordedBlob,
          previewUrl,
          duration: recordingSeconds,
          name: `Voice Note (${recordingSeconds}s)`,
          size: recordedBlob.size,
        });
        stopMicrophoneStream();
        setIsRecording(false);
        if (timerRef.current) clearInterval(timerRef.current);
      };

      mediaRecorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 59) {
            stopRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      console.warn("Microphone access error:", err);
      setRecordingError("Microphone access was denied or is unavailable. You can upload an audio file instead.");
      setAudioInputMode("upload");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const removeVoiceNote = () => {
    if (voiceNote?.previewUrl) {
      URL.revokeObjectURL(voiceNote.previewUrl);
    }
    setVoiceNote(null);
    setIsPlayingAudio(false);
    setRecordingSeconds(0);
  };

  const handleAudioFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedMimes = [
      "audio/mpeg",
      "audio/mp3",
      "audio/webm",
      "video/webm",
      "audio/mp4",
      "audio/x-m4a",
      "audio/m4a",
      "audio/wav",
      "audio/x-wav",
    ];
    const maxBytes = 10 * 1024 * 1024; // 10MB

    if (!allowedMimes.includes(file.type.toLowerCase()) && !file.name.match(/\.(mp3|webm|m4a|wav)$/i)) {
      alert("Unsupported audio file. Please select an MP3, WebM, M4A, or WAV file.");
      return;
    }

    if (file.size > maxBytes) {
      alert("Audio file exceeds the 10 MB limit.");
      return;
    }

    if (voiceNote?.previewUrl) {
      URL.revokeObjectURL(voiceNote.previewUrl);
    }

    const previewUrl = URL.createObjectURL(file);
    setVoiceNote({
      blob: file,
      previewUrl,
      duration: null,
      name: file.name,
      size: file.size,
    });

    if (audioFileInputRef.current) audioFileInputRef.current.value = "";
  };

  const toggleAudioPlayback = () => {
    if (!audioPlayerRef.current) return;
    if (isPlayingAudio) {
      audioPlayerRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioPlayerRef.current.play();
      setIsPlayingAudio(true);
    }
  };

  // -------------------------------------------------------------------------
  // Form Submission & Multi-Stage Media Pipeline
  // -------------------------------------------------------------------------
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");

    const trimmedMsg = message.trim();
    if (trimmedMsg.length < 2) {
      setErrorMessage("Please enter a message of at least 2 characters.");
      return;
    }
    if (trimmedMsg.length > 1000) {
      setErrorMessage("Your message cannot exceed 1000 characters.");
      return;
    }

    setStatus("submitting");
    setStatusStep("Sending your birthday wish...");

    try {
      // 1. Submit core wish text and identity mode
      const wishPayload = {
        message: trimmedMsg,
        is_anonymous: isAnonymous,
        display_name: isAnonymous ? null : displayName.trim() || null,
      };

      const wishRes = await universeApi.submitWish(slug, wishPayload);
      const wishId = wishRes.wish_id;
      const draftToken = wishRes.draft_token;

      // 2. Upload attached photos if present
      if (photos.length > 0) {
        for (let i = 0; i < photos.length; i++) {
          const photo = photos[i];
          setStatusStep(`Uploading photo ${i + 1} of ${photos.length}...`);

          const sigData = await universeApi.getWishMediaSignature(
            slug,
            wishId,
            {
              mediaType: "photo",
              fileSize: photo.file.size,
              mimeType: photo.file.type || "image/jpeg",
            },
            draftToken
          );

          const uploadRes = await universeApi.uploadWishMediaToCloudinary(photo.file, sigData);

          await universeApi.verifyWishMedia(
            slug,
            wishId,
            {
              public_id: sigData.public_id,
              media_type: "photo",
              url: uploadRes.secure_url,
              file_size_bytes: uploadRes.bytes || photo.file.size,
            },
            draftToken
          );
        }
      }

      // 3. Upload attached voice note if present
      if (voiceNote) {
        setStatusStep("Uploading your voice note...");

        const voiceMime = voiceNote.blob.type || "audio/webm";
        const sigData = await universeApi.getWishMediaSignature(
          slug,
          wishId,
          {
            mediaType: "audio",
            fileSize: voiceNote.blob.size,
            mimeType: voiceMime,
          },
          draftToken
        );

        const uploadRes = await universeApi.uploadWishMediaToCloudinary(voiceNote.blob, sigData);

        await universeApi.verifyWishMedia(
          slug,
          wishId,
          {
            public_id: sigData.public_id,
            media_type: "audio",
            url: uploadRes.secure_url,
            file_size_bytes: uploadRes.bytes || voiceNote.blob.size,
            duration_seconds: voiceNote.duration || null,
          },
          draftToken
        );
      }

      // 4. Submission complete!
      setStatus("success");
      setSubmittedData({
        wishId,
        draftToken,
        isAnonymous,
        displayName: isAnonymous ? "A Cosmic Well-Wisher" : displayName.trim() || "A Friend",
        message: trimmedMsg,
        photoCount: photos.length,
        hasVoiceNote: !!voiceNote,
      });

      if (onWishSubmitted) {
        onWishSubmitted();
      }
    } catch (err) {
      console.error("Wish submission error:", err);
      setStatus("error");
      setErrorMessage(
        err.message || "Failed to deliver your wish. Your written text is preserved so you can retry."
      );
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wish-composer-title"
      >
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleDismiss}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        />

        {/* Modal Window */}
        <motion.div
          ref={modalRef}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className={`relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 sm:p-8 bg-white/95 backdrop-blur-xl border ${themeConfig.cardBorder} shadow-2xl text-left`}
        >
          {/* Header */}
          <div className="flex items-start justify-between pb-4 border-b border-gray-100">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-50 border border-pink-200/60 text-xs font-medium text-pink-700">
                <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                <span>Community Birthday Wishes</span>
              </div>
              <h2
                id="wish-composer-title"
                className="text-2xl sm:text-3xl font-serif font-light text-gray-900 tracking-tight"
              >
                Send a Star to {recipientName}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              disabled={status === "submitting"}
              className="p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
              aria-label="Close wish composer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* SUCCESS SCREEN */}
          {status === "success" && submittedData ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-8 text-center space-y-6"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-100/80 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h3 className="text-2xl font-serif font-semibold text-gray-900">
                  Wish Delivered Softly ✨
                </h3>
                <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
                  Thank you for contributing your light to {recipientName}&apos;s universe.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200/70 text-xs text-amber-900 text-left space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Pending Creator Approval</span>
                </p>
                <p className="text-amber-800/80 leading-normal">
                  Your wish has been securely recorded. To ensure an intimate and respectful atmosphere, wishes are reviewed by the universe creator before appearing publicly on the wall.
                </p>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={resetForm}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  Send Another Wish
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className={`w-full sm:w-auto px-8 py-2.5 rounded-full ${themeConfig.primaryButton} text-xs font-semibold shadow-md transition-all cursor-pointer`}
                >
                  Return to Universe
                </button>
              </div>
            </motion.div>
          ) : (
            /* COMPOSER FORM */
            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {/* Anonymous vs Named Toggle */}
              <div className="p-3.5 rounded-2xl bg-pink-50/50 border border-pink-100 flex items-center justify-between">
                <div className="space-y-0.5">
                  <label
                    htmlFor="anonymous-toggle"
                    className="text-xs font-semibold text-gray-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    {isAnonymous ? (
                      <UserX className="w-4 h-4 text-pink-600" />
                    ) : (
                      <UserCheck className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>Wish Anonymously</span>
                  </label>
                  <p className="text-[11px] text-gray-500 font-light">
                    {isAnonymous
                      ? "You'll appear as a romantic celestial pseudonym (e.g. 'A Kind Soul')."
                      : "Share your name so the recipient knows who wished them."}
                  </p>
                </div>
                <input
                  id="anonymous-toggle"
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => {
                    setIsAnonymous(e.target.checked);
                    if (e.target.checked) setDisplayName("");
                  }}
                  className="w-4 h-4 rounded text-pink-600 focus:ring-pink-500 border-gray-300 cursor-pointer accent-pink-500"
                />
              </div>

              {/* Contributor Name Input (visible only when not anonymous) */}
              {!isAnonymous && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-1.5"
                >
                  <label htmlFor="wish-name" className="block text-xs font-medium text-gray-700">
                    Your Name or Nickname
                  </label>
                  <input
                    id="wish-name"
                    type="text"
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Maya, Kabir (from college)"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-500/30 focus:border-pink-400 bg-white"
                  />
                </motion.div>
              )}

              {/* Tabs: Write vs Preview */}
              <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("write")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    activeTab === "write"
                      ? "bg-pink-100 text-pink-800"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Write Message</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("preview")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    activeTab === "preview"
                      ? "bg-pink-100 text-pink-800"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
              </div>

              {/* Message Input or Preview */}
              {activeTab === "write" ? (
                <div className="space-y-1.5">
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={`Write your birthday wish for ${recipientName}...`}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-500/30 focus:border-pink-400 bg-white resize-none leading-relaxed"
                  />
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>At least 2 characters</span>
                    <span>{message.length} / 1000</span>
                  </div>
                </div>
              ) : (
                /* PREVIEW CARD */
                <div className="p-4 rounded-2xl bg-gradient-to-br from-pink-50/60 via-purple-50/40 to-white border border-pink-150 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-pink-900">
                      {isAnonymous ? "A Cosmic Well-Wisher ✨" : displayName || "Your Name"}
                    </span>
                    <span className="text-[10px] text-gray-400">Just now</span>
                  </div>
                  <p className="text-sm text-gray-800 font-serif leading-relaxed whitespace-pre-wrap">
                    {message.trim() || <span className="italic text-gray-400">No message written yet...</span>}
                  </p>
                  {photos.length > 0 && (
                    <div className="flex items-center gap-2 pt-1">
                      {photos.map((p) => (
                        <img
                          key={p.id}
                          src={p.previewUrl}
                          alt="Attached thumbnail"
                          className="w-14 h-14 rounded-lg object-cover border border-pink-200"
                        />
                      ))}
                    </div>
                  )}
                  {voiceNote && (
                    <div className="pt-1 flex items-center gap-2 text-xs text-purple-700 font-medium">
                      <Mic className="w-3.5 h-3.5 text-purple-600" />
                      <span>Voice note attached ({voiceNote.name})</span>
                    </div>
                  )}
                </div>
              )}

              {/* MEDIA ATTACHMENTS (Photos & Voice Note) */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700">Optional Attachments</span>
                  <span className="text-[11px] text-gray-400">Max 3 photos & 1 voice note</span>
                </div>

                {/* 1. Photo Section */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={photos.length >= 3}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-700 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-pink-500" />
                      <span>Add Photos ({photos.length}/3)</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </div>

                  {photos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {photos.map((photo) => (
                        <div
                          key={photo.id}
                          className="relative group rounded-xl overflow-hidden border border-gray-200 aspect-square"
                        >
                          <img
                            src={photo.previewUrl}
                            alt={photo.name}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removePhoto(photo.id)}
                            className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                            title="Remove photo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Voice Note Section */}
                <div className="p-3.5 rounded-2xl bg-purple-50/40 border border-purple-100/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Mic className="w-4 h-4 text-purple-600" />
                      <span className="text-xs font-semibold text-gray-800">Voice Note (Max 60s)</span>
                    </div>

                    {!voiceNote && (
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setAudioInputMode("record")}
                          className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                            audioInputMode === "record"
                              ? "bg-purple-200 text-purple-900"
                              : "text-gray-500 hover:text-gray-800"
                          }`}
                        >
                          Record
                        </button>
                        <button
                          type="button"
                          onClick={() => setAudioInputMode("upload")}
                          className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                            audioInputMode === "upload"
                              ? "bg-purple-200 text-purple-900"
                              : "text-gray-500 hover:text-gray-800"
                          }`}
                        >
                          Upload File
                        </button>
                      </div>
                    )}
                  </div>

                  {recordingError && (
                    <p className="text-[11px] text-rose-600 leading-normal">{recordingError}</p>
                  )}

                  {/* Already recorded/attached voice note view */}
                  {voiceNote ? (
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-purple-200/80">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={toggleAudioPlayback}
                          className="w-8 h-8 rounded-full bg-purple-100 hover:bg-purple-200 text-purple-700 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          {isPlayingAudio ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 fill-purple-700 ml-0.5" />
                          )}
                        </button>
                        <audio
                          ref={audioPlayerRef}
                          src={voiceNote.previewUrl}
                          onEnded={() => setIsPlayingAudio(false)}
                          className="hidden"
                        />
                        <div className="text-left">
                          <p className="text-xs font-medium text-gray-800">{voiceNote.name}</p>
                          <p className="text-[10px] text-gray-400">
                            {Math.round(voiceNote.size / 1024)} KB
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={removeVoiceNote}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Remove voice note"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : audioInputMode === "record" ? (
                    /* RECORDING CONTROLS */
                    <div className="flex items-center gap-3">
                      {isRecording ? (
                        <div className="flex items-center gap-3 w-full">
                          <button
                            type="button"
                            onClick={stopRecording}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium shadow-md transition-all cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5 fill-white" />
                            <span>Stop ({recordingSeconds}s / 60s)</span>
                          </button>
                          <span className="flex h-3 w-3 relative">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
                          </span>
                          <span className="text-xs text-rose-600 font-mono animate-pulse">
                            Recording...
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={startRecording}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-purple-200 bg-white hover:bg-purple-50 text-xs font-medium text-purple-700 transition-colors shadow-sm cursor-pointer"
                        >
                          <Mic className="w-3.5 h-3.5 text-purple-600" />
                          <span>Record with Microphone</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    /* AUDIO FILE PICKER */
                    <div>
                      <button
                        type="button"
                        onClick={() => audioFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-purple-200 bg-white hover:bg-purple-50 text-xs font-medium text-purple-700 transition-colors shadow-sm cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-purple-600" />
                        <span>Select Audio File (MP3, WebM, M4A)</span>
                      </button>
                      <input
                        ref={audioFileInputRef}
                        type="file"
                        accept="audio/mpeg,audio/mp3,audio/webm,video/webm,audio/mp4,audio/x-m4a,audio/m4a,audio/wav"
                        onChange={handleAudioFileSelect}
                        className="hidden"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* ERROR ALERT */}
              {errorMessage && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMessage}</span>
                </div>
              )}

              {/* SUBMISSION PROGRESS INDICATOR */}
              {status === "submitting" && (
                <div className="p-3 rounded-2xl bg-pink-50 border border-pink-200 text-xs text-pink-800 flex items-center gap-2.5 animate-pulse">
                  <Sparkles className="w-4 h-4 text-pink-600 animate-spin" />
                  <span className="font-medium">{statusStep}</span>
                </div>
              )}

              {/* SUBMISSION ACTIONS */}
              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleDismiss}
                  disabled={status === "submitting"}
                  className="px-5 py-2.5 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={status === "submitting" || message.trim().length < 2}
                  className={`inline-flex items-center gap-2 px-7 py-3 rounded-full text-xs font-semibold shadow-lg shadow-pink-500/20 ${themeConfig.primaryButton} disabled:opacity-50 transition-all cursor-pointer`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{status === "submitting" ? "Delivering..." : "Send Birthday Wish 🌟"}</span>
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
