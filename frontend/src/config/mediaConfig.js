/**
 * ==============================================================================
 * A LITTLE UNIVERSE — MEDIA POLICY & CONFIGURATION
 * ==============================================================================
 *
 * Defines acceptable media formats, upload constraints, and optimization rules
 * for Cloudinary media delivery.
 */

export const MEDIA_POLICY = {
  // Approved image MIME types matching backend whitelist
  ALLOWED_MIME_TYPES: ["image/jpeg", "image/png", "image/webp"],

  // Approved file extensions
  ALLOWED_EXTENSIONS: [".jpg", ".jpeg", ".png", ".webp"],

  // Maximum single file size: 10 MB (10 * 1024 * 1024 bytes)
  MAX_FILE_SIZE_BYTES: 10 * 1024 * 1024,
  MAX_FILE_SIZE_LABEL: "10 MB",

  // Maximum recommended photos per universe
  MAX_PHOTOS_PER_UNIVERSE: 24,
};

/**
 * Validate a candidate upload file against platform policies.
 * @param {File} file
 * @returns {{ valid: boolean, error: string | null }}
 */
export function validateMediaFile(file) {
  if (!file) {
    return { valid: false, error: "No file selected." };
  }

  const mime = file.type?.toLowerCase();
  if (!MEDIA_POLICY.ALLOWED_MIME_TYPES.includes(mime)) {
    return {
      valid: false,
      error: `Format '${file.type || "unknown"}' is not supported. Please upload JPEG, PNG, or WebP images.`,
    };
  }

  if (file.size > MEDIA_POLICY.MAX_FILE_SIZE_BYTES) {
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size (${sizeInMb} MB) exceeds the maximum limit of ${MEDIA_POLICY.MAX_FILE_SIZE_LABEL}.`,
    };
  }

  return { valid: true, error: null };
}

/**
 * Generate a progressive, auto-formatted Cloudinary delivery URL with responsive widths.
 * @param {string} url - Original secure_url
 * @param {Object} options - Transformation options (width, quality, crop)
 * @returns {string} Optimized CDN URL
 */
export function getOptimizedCloudinaryUrl(url, options = {}) {
  if (!url || typeof url !== "string") return "";

  // If not a Cloudinary upload URL, return original
  if (!url.includes("res.cloudinary.com") || !url.includes("/upload/")) {
    return url;
  }

  const { width = 1200, quality = "auto", crop = "limit" } = options;
  const transform = `f_auto,q_${quality},c_${crop}${width ? `,w_${width}` : ""}`;

  return url.replace("/upload/", `/upload/${transform}/`);
}

export default MEDIA_POLICY;
