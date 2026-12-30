import axios from "axios";
import platformConfig from "../config/platformConfig.js";

const API_BASE_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) ||
  platformConfig?.api?.baseUrl ||
  "http://localhost:8000";

// Reusable Axios instance for application backend
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000,
});

/**
 * Extract user-friendly error message from Axios errors.
 */
function extractErrorMessage(err, fallback = "An unexpected error occurred.") {
  if (err.response?.data?.detail) {
    if (typeof err.response.data.detail === "string") {
      return err.response.data.detail;
    }
    if (Array.isArray(err.response.data.detail)) {
      return err.response.data.detail.map((d) => d.msg || d).join(", ");
    }
  }
  return err.message || fallback;
}

export const universeApi = {
  /**
   * Fetch public summaries for multiple universe slugs in a single batch request.
   */
  async batchGetUniverses(slugs) {
    if (!slugs || slugs.length === 0) {
      return { universes: [], unavailable_slugs: [] };
    }
    try {
      const response = await apiClient.post("/api/v1/universes/batch", { slugs });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load universe batch"), { cause: err });
    }
  },

  /**
   * Fetch a published universe by public slug.
   */
  async getUniverse(slug) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}`);
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load universe"), { cause: err });
    }
  },

  /**
   * Create a new birthday universe.
   */
  async createUniverse(payload) {
    try {
      const response = await apiClient.post("/api/v1/universes", payload);
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to create universe"), { cause: err });
    }
  },

  /**
   * Update an existing universe using creator's secret edit token.
   */
  async updateUniverse(slug, payload, editToken) {
    try {
      const response = await apiClient.put(`/api/v1/universes/${slug}`, payload, {
        headers: { "X-Edit-Token": editToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update universe"), { cause: err });
    }
  },

  /**
   * Delete an existing universe using creator's secret edit token.
   */
  async deleteUniverse(slug, editToken) {
    try {
      const response = await apiClient.delete(`/api/v1/universes/${slug}`, {
        headers: { "X-Edit-Token": editToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete universe"), { cause: err });
    }
  },

  /**
   * Regenerate secret edit token.
   */
  async regenerateToken(slug, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/regenerate-token`,
        {},
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to regenerate token"), { cause: err });
    }
  },

  /**
   * List public media assets for a universe.
   */
  async getUniverseMedia(slug) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/media`);
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load media"), { cause: err });
    }
  },

  /**
   * Request signed Cloudinary upload parameters from backend.
   */
  async getMediaUploadSignature(slug, mimeType, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/media/signature`,
        { mime_type: mimeType },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to obtain upload authorization"), { cause: err });
    }
  },

  /**
   * Direct client-side upload to Cloudinary using signed parameters.
   * Tracks upload progress via onProgress callback (0 to 100).
   */
  async uploadToCloudinary(signatureData, file, onProgress) {
    const { cloud_name, api_key, timestamp, signature, folder, public_id } = signatureData;
    const uploadUrl = `https://api.cloudinary.com/v1_1/${cloud_name}/image/upload`;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", api_key);
    formData.append("timestamp", timestamp);
    formData.append("signature", signature);
    formData.append("folder", folder);
    formData.append("public_id", public_id);

    try {
      const response = await axios.post(uploadUrl, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total && onProgress) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            onProgress(percent);
          }
        },
      });
      return response.data;
    } catch (err) {
      const cError = err.response?.data?.error?.message || err.message || "Cloudinary upload failed";
      throw new Error(`Upload to cloud storage failed: ${cError}`, { cause: err });
    }
  },

  /**
   * Verify and register uploaded Cloudinary resource with backend.
   */
  async verifyMedia(slug, payload, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/media/verify`,
        payload,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Asset verification failed"), { cause: err });
    }
  },

  /**
   * Update photo caption and/or display order.
   */
  async updateMedia(slug, mediaId, payload, editToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/media/${mediaId}`,
        payload,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update media caption"), { cause: err });
    }
  },

  /**
   * Permanently delete a photo.
   */
  async deleteMedia(slug, mediaId, editToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/media/${mediaId}`,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete media"), { cause: err });
    }
  },

  /**
   * Batch reorder media items.
   */
  async reorderMedia(slug, items, editToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/media/reorder`,
        { items },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to reorder media items"), { cause: err });
    }
  },

  /**
   * Fetch curated catalog of built-in royalty-free platform music.
   */
  async getAudioLibrary() {
    try {
      const response = await apiClient.get("/api/v1/audio/library");
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load audio library"), { cause: err });
    }
  },

  /**
   * Fetch public soundtrack configuration for a universe.
   */
  async getUniverseAudio(slug) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/audio`);
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load universe soundtrack"), { cause: err });
    }
  },

  /**
   * Update active soundtrack configuration (requires X-Edit-Token).
   */
  async updateUniverseAudio(slug, audioData, editToken) {
    try {
      const response = await apiClient.put(
        `/api/v1/universes/${slug}/audio`,
        audioData,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update soundtrack configuration"), { cause: err });
    }
  },

  /**
   * Generate signed upload parameters for personal audio MP3.
   */
  async getAudioUploadSignature(slug, mimeType, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/audio/signature`,
        { mime_type: mimeType },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to generate audio upload signature"), { cause: err });
    }
  },

  /**
   * Upload audio file directly to Cloudinary using signed parameters.
   */
  async uploadAudioToCloudinary(file, signatureData, onProgress) {
    const uploadUrl = `https://api.cloudinary.com/v1_1/${signatureData.cloud_name}/video/upload`;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", signatureData.api_key);
    formData.append("timestamp", signatureData.timestamp);
    formData.append("signature", signatureData.signature);
    formData.append("folder", signatureData.folder);
    formData.append("public_id", signatureData.public_id);

    try {
      const response = await axios.post(uploadUrl, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          if (onProgress && progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            onProgress(percent);
          }
        },
      });
      return response.data;
    } catch (err) {
      throw new Error(
        err.response?.data?.error?.message || err.message || "Failed to upload audio to Cloudinary",
        { cause: err }
      );
    }
  },

  /**
   * Server-verify uploaded Cloudinary audio and activate soundtrack.
   */
  async verifyAudio(slug, verifyData, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/audio/verify`,
        verifyData,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to verify audio upload"), { cause: err });
    }
  },

  /**
   * Remove universe soundtrack and delete uploaded audio asset.
   */
  async deleteUniverseAudio(slug, editToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/audio`,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to remove soundtrack"), { cause: err });
    }
  },

  // =========================================================================
  // Birthday Wishes & Contributor Media API (Phase 5.1 & Phase 5.2)
  // =========================================================================

  /**
   * Submit a new birthday wish (named or anonymous).
   * Returns wish_id and draft_token for self-management.
   */
  async submitWish(slug, payload) {
    try {
      const response = await apiClient.post(`/api/v1/universes/${slug}/wishes`, payload);
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to submit birthday wish"), { cause: err });
    }
  },

  /**
   * Fetch approved and published wishes for the public wall.
   */
  async getPublishedWishes(slug, limit = 50, cursor = null) {
    try {
      const params = { limit };
      if (cursor) params.cursor = cursor;
      const response = await apiClient.get(`/api/v1/universes/${slug}/wishes`, { params });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load birthday wishes"), { cause: err });
    }
  },

  /**
   * Fetch a single wish (public if published, or draft if token provided).
   */
  async getSingleWish(slug, wishId, draftToken = null) {
    try {
      const headers = {};
      if (draftToken) headers["X-Wish-Draft-Token"] = draftToken;
      const response = await apiClient.get(`/api/v1/universes/${slug}/wishes/${wishId}`, { headers });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load wish"), { cause: err });
    }
  },

  /**
   * Update an unapproved wish draft before creator moderation.
   */
  async updateWishDraft(slug, wishId, payload, draftToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/wishes/${wishId}`,
        payload,
        { headers: { "X-Wish-Draft-Token": draftToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update wish draft"), { cause: err });
    }
  },

  /**
   * Retract or delete an unapproved wish draft.
   */
  async deleteWishDraft(slug, wishId, draftToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/wishes/${wishId}`,
        { headers: { "X-Wish-Draft-Token": draftToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete wish draft"), { cause: err });
    }
  },

  /**
   * Request signed Cloudinary upload authorization for wish media.
   */
  async getWishMediaSignature(slug, wishId, { mediaType, fileSize, mimeType }, draftToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/wishes/${wishId}/media/signature`,
        {
          media_type: mediaType,
          file_size_bytes: fileSize,
          mime_type: mimeType,
        },
        { headers: { "X-Wish-Draft-Token": draftToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to generate media upload signature"), { cause: err });
    }
  },

  /**
   * Direct client-to-Cloudinary upload for wish attachments.
   */
  async uploadWishMediaToCloudinary(fileOrBlob, signatureData, onProgress) {
    const formData = new FormData();
    formData.append("file", fileOrBlob);
    formData.append("api_key", signatureData.api_key);
    formData.append("timestamp", signatureData.timestamp);
    formData.append("signature", signatureData.signature);
    formData.append("folder", signatureData.folder);
    formData.append("public_id", signatureData.public_id);

    try {
      const response = await axios.post(signatureData.upload_url, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          if (onProgress && progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            onProgress(percent);
          }
        },
      });
      return response.data;
    } catch (err) {
      throw new Error(
        err.response?.data?.error?.message || err.message || "Failed to upload media to Cloudinary",
        { cause: err }
      );
    }
  },

  /**
   * Server-verify uploaded Cloudinary media and attach it to the wish.
   */
  async verifyWishMedia(slug, wishId, verifyPayload, draftToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/wishes/${wishId}/media/verify`,
        verifyPayload,
        { headers: { "X-Wish-Draft-Token": draftToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to verify attached media"), { cause: err });
    }
  },

  /**
   * Delete an attached media item from a wish.
   */
  async deleteWishMedia(slug, wishId, mediaId, draftToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/wishes/${wishId}/media/${mediaId}`,
        { headers: { "X-Wish-Draft-Token": draftToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete attached media"), { cause: err });
    }
  },

  // =========================================================================
  // Creator Wish Moderation Hub API (Phase 5.4 - Authenticated via X-Edit-Token)
  // =========================================================================

  /**
   * Fetch all submitted wishes for creator moderation with status filtering and metrics.
   */
  async getCreatorWishes(slug, { status = "all", limit = 100 } = {}, editToken) {
    try {
      const params = {};
      if (status) params.status = status;
      if (limit) params.limit = limit;
      const response = await apiClient.get(`/api/v1/universes/${slug}/creator/wishes`, {
        params,
        headers: { "X-Edit-Token": editToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load community wishes for moderation"), { cause: err });
    }
  },

  /**
   * Fetch moderation statistics summary (pending, published, rejected, hidden).
   */
  async getCreatorWishesStats(slug, editToken) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/creator/wishes/stats`, {
        headers: { "X-Edit-Token": editToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load moderation statistics"), { cause: err });
    }
  },

  /**
   * Update wish publication status ('published', 'rejected', 'hidden', 'pending_approval').
   */
  async updateWishStatus(slug, wishId, publicationStatus, editToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/creator/wishes/${wishId}`,
        { publication_status: publicationStatus },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update wish status"), { cause: err });
    }
  },

  /**
   * Permanently delete a wish from the universe and clean up attached cloud media.
   */
  async deleteCreatorWish(slug, wishId, editToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/creator/wishes/${wishId}`,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete wish"), { cause: err });
    }
  },

  /**
   * Toggle acceptance of community wish submissions for this universe.
   */
  async toggleWishSubmissions(slug, allowWishes, editToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/creator/wishes/toggle-submissions`,
        { allow_wishes: allowWishes },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to toggle wish submissions"), { cause: err });
    }
  },

  /**
   * Toggle instant public publishing (auto-publish) of newly submitted wishes.
   */
  async toggleWishAutoPublish(slug, wishAutoPublish, editToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/creator/wishes/auto-publish`,
        { wish_auto_publish: Boolean(wishAutoPublish) },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update auto-publish setting"), { cause: err });
    }
  },

  // =========================================================================
  // Letter Audio & AI Narration API (Phase 5.5)
  // =========================================================================

  /**
   * Fetch curated catalog of available AI narration voices.
   */
  async getAIVoiceCatalog() {
    try {
      const response = await apiClient.get("/api/v1/letter-audio/voices");
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load AI voice catalog"), { cause: err });
    }
  },

  /**
   * Fetch public letter narration configuration for recipient universe.
   */
  async getPublicLetterAudio(slug) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/letter-audio`);
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load letter audio"), { cause: err });
    }
  },

  /**
   * Fetch creator letter voiceover and AI narration status (authenticated via X-Edit-Token).
   */
  async getCreatorLetterAudio(slug, editToken) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/creator/letter-audio`, {
        headers: { "X-Edit-Token": editToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load letter audio settings"), { cause: err });
    }
  },

  /**
   * Request signed Cloudinary upload parameters for personal letter voiceover.
   */
  async getVoiceoverUploadSignature(slug, { fileSize, mimeType }, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/letter-audio/voiceover/signature`,
        {
          file_size_bytes: fileSize,
          mime_type: mimeType,
        },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to generate voiceover upload signature"), { cause: err });
    }
  },

  /**
   * Direct client-to-Cloudinary upload for letter voiceover audio.
   */
  async uploadVoiceoverToCloudinary(file, signatureData, onProgress) {
    const uploadUrl = `https://api.cloudinary.com/v1_1/${signatureData.cloud_name}/video/upload`;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", signatureData.api_key);
    formData.append("timestamp", signatureData.timestamp);
    formData.append("signature", signatureData.signature);
    formData.append("folder", signatureData.folder);
    formData.append("public_id", signatureData.public_id);

    try {
      const response = await axios.post(uploadUrl, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          if (onProgress && progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            onProgress(percent);
          }
        },
      });
      return response.data;
    } catch (err) {
      throw new Error(
        err.response?.data?.error?.message || err.message || "Failed to upload voiceover to Cloudinary",
        { cause: err }
      );
    }
  },

  /**
   * Server-verify uploaded voiceover and attach it to the personal letter.
   */
  async verifyVoiceover(slug, verifyPayload, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/letter-audio/voiceover/verify`,
        verifyPayload,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to verify voiceover audio"), { cause: err });
    }
  },

  /**
   * Permanently delete personal voiceover from universe and Cloudinary.
   */
  async deleteVoiceover(slug, editToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/letter-audio/voiceover`,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete voiceover"), { cause: err });
    }
  },

  /**
   * Generate or retrieve cached expressive neural MP3 preview for a curated voice.
   * Emojis and stickers are stripped server-side and analyzed for emotional tone.
   */
  async previewAIVoice({ voiceId, text } = {}) {
    try {
      const response = await apiClient.post(
        "/api/v1/letter-audio/voices/preview",
        {
          voice_id: voiceId || "en-US-Neural2-F",
          ...(text ? { text: String(text).slice(0, 300) } : {}),
        },
        { responseType: "blob" }
      );
      const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: "audio/mpeg" });
      const blobUrl = URL.createObjectURL(blob);
      const emotion = response.headers?.["x-emotion-tone"] || "warm";
      const emotionLabel = response.headers?.["x-emotion-label"] || "Warm & Heartfelt";
      return { blobUrl, emotion, emotionLabel };
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to generate voice preview"), { cause: err });
    }
  },

  /**
   * Generate or retrieve cached AI narration for the letter.
   */
  async generateAINarration(
    slug,
    { voiceId, provider = "edge-tts", forceRegenerate = false },
    editToken
  ) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/letter-audio/ai/generate`,
        {
          voice_id: voiceId,
          provider: provider,
          force_regenerate: Boolean(forceRegenerate),
        },
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to generate AI narration"), { cause: err });
    }
  },

  /**
   * Delete AI narration fallback from the universe.
   */
  async deleteAINarration(slug, editToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/letter-audio/ai`,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to delete AI narration"), { cause: err });
    }
  },

  /**
   * Update letter audio preferences (preferred_source, is_voiceover_enabled, is_ai_enabled).
   */
  async updateLetterAudioPreferences(slug, prefs, editToken) {
    try {
      const response = await apiClient.patch(
        `/api/v1/universes/${slug}/letter-audio/preferences`,
        prefs,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to update letter audio preferences"), { cause: err });
    }
  },

  // =========================================================================
  // Automated Birthday Email Delivery API
  // =========================================================================

  async getScheduledDeliveries(slug, editToken) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/creator/deliveries`, {
        headers: { "X-Edit-Token": editToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load scheduled email deliveries"), { cause: err });
    }
  },

  async createScheduledDelivery(slug, payload, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/creator/deliveries`,
        payload,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to schedule birthday email"), { cause: err });
    }
  },

  async deleteScheduledDelivery(slug, deliveryId, editToken) {
    try {
      const response = await apiClient.delete(
        `/api/v1/universes/${slug}/creator/deliveries/${deliveryId}`,
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to cancel scheduled email"), { cause: err });
    }
  },

  async testSendScheduledDelivery(slug, deliveryId, editToken) {
    try {
      const response = await apiClient.post(
        `/api/v1/universes/${slug}/creator/deliveries/${deliveryId}/test-send`,
        {},
        { headers: { "X-Edit-Token": editToken } }
      );
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to send test birthday email"), { cause: err });
    }
  },

  // =========================================================================
  // Contributor Wish Draft Self-Management API (X-Wish-Draft-Token)
  // =========================================================================

  async getWishDraft(slug, wishId, draftToken) {
    try {
      const response = await apiClient.get(`/api/v1/universes/${slug}/wishes/${wishId}`, {
        headers: { "X-Wish-Draft-Token": draftToken },
      });
      return response.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, "Failed to load your wish draft"), { cause: err });
    }
  },
};

export default universeApi;
