# A Little Universe — Project Context

## 1. Executive Summary

**A Little Universe** is a premium, romantic birthday experience creation platform conceived and created by **Sudip Saha**.

The platform empowers anyone to craft an intimate, beautifully designed, personalized birthday website for someone they love. With a blend of dreamy romantic minimalism, celestial aesthetic accents, and seamless interactive storytelling, creators can celebrate their loved ones with custom countdowns, heartfelt love letters, memory galleries, and ambient melodies.

---

## 2. Brand Identity & Vision

- **Platform Name**: A Little Universe
- **Tagline**: *"Every person deserves their own little universe."*
- **Platform Creator**: Sudip Saha
- **Attribution**: "Created by Sudip Saha"
- **Design Ethos**: Romantic minimalism, blush pink, lavender, cream, and soft white tones, elegant serif typography, subtle celestial elements, and fluid animations.

---

## 3. Finalized Core Product Decisions

These architectural and product decisions are finalized and immutable across all phases:

1. **Unique Permanent Public URL**:
   - Each created birthday experience is assigned a permanent, unique public URL (e.g., `/birthday/:slug`).
   - The recipient can visit, view, and revisit this universe indefinitely.

2. **No User Account Required**:
   - Creators do not need to register with passwords, emails, or OAuth accounts to build or publish an experience.
   - Friction is minimized to maximize spontaneous, heartfelt creation.

3. **Secret Editing Link (Fragment-Secured Authorization)**:
   - Upon creation, the creator receives a unique, unguessable secret editing link using a client-side URL fragment:
     ```text
     /create#edit=:secretToken&slug=:slug
     ```
   - Because fragments (`#`) are strictly client-side, the token is never transmitted in HTTP request lines, preventing it from leaking into server access logs, CDN logs, or browser Referer headers.
   - The frontend scrubs the fragment from the browser address bar immediately upon capture via `window.history.replaceState`.
   - The backend validates the secret token exclusively through the `X-Edit-Token` HTTP header (or `Authorization: Bearer <token>`). Query parameter tokens are rejected.
   - Only the SHA-256 hash of the token is stored at rest in the database.

4. **Persistent Media Storage**:
   - All uploaded photographs, audio tracks, and custom assets remain safely preserved in cloud storage until explicitly deleted by the creator.
   - Primary database tier is powered by **Neon PostgreSQL** (serverless async connection pooling).
   - High-performance asset delivery and media storage is powered by **Cloudinary** (Phase 3.2A backend integration), with scoped folder hierarchies (`universes/{universe_id}/media/`), signed upload authorizations, and server-side metadata validation.

5. **Creator Attribution**:
   - Every public page, footer, and branding element carries clear attribution: *"Created by Sudip Saha"*.

6. **Blank Slate Philosophy**:
   - The public homepage and templates never display pre-filled personal relationship photos, private messages, or hardcoded personal identifiers.
   - Every newly initialized birthday experience begins with clean, empty user-provided inputs.

7. **Creator Dashboard & Device-Based History (Phase 3.3)**:
   - Creators do not need accounts, yet they can conveniently view and revisit the universes they have created on their device.
   - Public metadata (`slug`, `recipient_name`, `birthday_date`, `theme`, `status`, `created_at`) is persisted in `localStorage` under `alu_device_history`.
   - **Secret Edit Tokens are strictly quarantined from `localStorage`**; active session tokens reside in `sessionStorage` (`alu_edit_token_<slug>`) and clear upon tab close.
   - Private editor access is restored on-demand either through URL fragment credentials (`/create#edit=TOKEN&slug=SLUG`) or via the in-app "Restore with Secret Link" prompt, preserving zero-account simplicity without compromising cryptographic token security.

8. **Overall Performance & Batch Efficiency (Phase 3.3)**:
   - High-performance in-memory caching (`cache_service.py`, 60s TTL) reduces repeat universe lookups from ~2.9s down to <10ms.
   - Batch lookup API (`POST /api/v1/universes/batch`) consolidates device history validation into a single network roundtrip.
   - Client bundle is code-split (`React.lazy()`) with granular vendor chunks, cutting the monolithic 596 kB bundle to 280 kB max vendor chunk and ~19 kB page payload.
   - Mobile particle counts and animation triggers adapt dynamically to device screen size and `prefers-reduced-motion`.

9. **Production Data Safety & Migration Integrity**:
   - Automated tests and migrations operate under a zero-destruction policy.
   - Test suites execute capability-based, isolated CRUD operations with unique random namespaces and guaranteed teardown cleanup, ensuring zero interference with real user universes.
   - Applied database migrations are strictly immutable and forward-only.

10. **Interactive Love Letter & Accessible Modal Polish (Phase 4.1 & Phase 4.1.1)**:
    - Personal messages unfold through a tactile digital envelope with 3D flap physics, an arpeggiated Web Audio harp chime, glowing stardust particle burst, and calligraphic recipient addressing.
    - Full keyboard accessibility and focus management: initial focus moves directly to the wax seal button on open, focus is strictly trapped inside the dialog during viewing, and focus automatically restores to the triggering button upon dismissal.

11. **Birthday Audio Experience & Zero-Autoplay Guarantee (Phase 4.2)**:
    - Dual-source musical atmosphere: curated platform library of 6 ambient tracks (`/audio/library/`) plus personal MP3 uploads (up to 15 MB, 10 min) powered by Cloudinary.
    - **Strict Zero-Autoplay Guarantee**: In strict compliance with browser autoplay policies and emotional comfort, recipient background audio never starts unprompted. Playback strictly awaits explicit user interaction with the floating player (`BirthdayAudioPlayer.jsx`).
    - Cascade database lifecycle: 1:1 `UniverseSoundtrack` relationship with automatic asset cleanup on universe deletion.

12. **Secret Edit Key Regeneration & Administrative Owner Recovery (Phase 4.2 Hardening)**:
    - In-app token rotation for authenticated creators in `MyUniversesDashboard.jsx`: generates a new cryptographically secure 256-bit token, revokes previous credentials, stores only the SHA-256 hash, and emits a single-use private `#edit=` link.
    - Administrative recovery CLI (`backend/app/scripts/recover_universe_token.py`) for disaster recovery of forgotten keys without deleting or recreating universes or losing media assets.

13. **Recipient-Timezone Birthday Countdown, Annual Recurrence & Interactive Polish (Phase 4.3 Completed ✅)**:
    - **SQL DATE Storage**: Refactored `birthday_date` from a timezone-sensitive timestamp to an immutable SQL `DATE` representation, preventing accidental $\pm 1$ day shifts from UTC conversions.
    - **Recipient Timezone Localization**: Universes store an explicit IANA timezone identifier (`recipient_timezone`, e.g., `Asia/Kolkata`, `America/New_York`). Creation Studio auto-detects creator timezone on first visit while offering search and manual override.
    - **Visitor-Independent Recurrence Engine**: Countdowns evaluate strictly against the recipient's timezone. Midnight strikes synchronously worldwide at recipient midnight (`00:00:00`), smoothly transitioning into State B (Today) without requiring page reload.
    - **Annual Recurrence & Leap-Day Rule**: Past birthdays automatically roll over to the next annual occurrence. February 29 birthdays observe celebration on March 1 during non-leap years.
    - **3-State Responsive Experience**: State A (Upcoming: 4 themed cards, anticipatory greeting, timezone badge), State B (Today: joyful celebration card, remaining birthday hours, theme-adaptive `<BirthdayConfetti />`), State C (Invalid: graceful non-crashing fallback).
    - **Theme Contrast & Dignified Aesthetics**: Dedicated color schemes for all 4 themes (`celestial-blush`, `lavender-dream`, `rose-quartz`, `midnight-starlight`). `midnight-starlight` features radiant luminous digits (`#fdf9ff`), amber labels, and nebula glow, achieving WCAG AAA contrast.
    - **Non-Overlapping Digit Slots & Reduced Motion**: Digit transitions utilize absolute slot containment (`absolute inset-0 flex items-center justify-center`) inside `overflow-hidden select-none` containers with snappy 220ms transitions, eliminating digit overlap. `useReducedMotion()` gracefully switches to gentle opacity fades when motion reduction is requested.
    - **Polite Screen Reader Announcements**: Accessible `<div className="sr-only" aria-live="polite">` broadcasts state transitions once without spamming assistive devices on every ticking second. Tab wake-ups immediately resynchronize via `visibilitychange`.

14. **Strict Media Type Isolation & Creator Studio Persistence Integrity (Critical Bugfix)**:
    - **Polymorphic Media Repository**: The `universe_media` database table acts as a shared repository for both photos and audio assets, differentiated by the `media_type` column (`"photo"` vs `"audio"`).
    - **Strict Query Isolation**: Photo listings (`get_universe_media_list`) strictly default to `media_type="photo"`. Audio assets are queried exclusively through dedicated soundtrack endpoints (`/audio`).
    - **Endpoint Guardrails**: Photo mutation and deletion endpoints (`PATCH` / `DELETE /api/v1/universes/{slug}/media/{media_id}`) strictly reject non-photo media with HTTP 400 Bad Request, preventing accidental deletion of soundtracks.
    - **Decoupled Deletion Lifecycle**: Photo deletions never touch soundtrack associations or clear `uploaded_media_id`.
    - **Transactional Safe Replacement**: Uploading or switching audio tracks validates and commits the new Cloudinary asset before deleting any obsolete asset, preventing data loss on failed uploads.
    - **Client-Side Defense**: Frontend components (`CreationStudioPage.jsx`, `MediaManager.jsx`, `MemoryGallery.jsx`) strictly filter media arrays to `item.media_type === "photo"`.
    - **Session & In-Tab Recovery**: The Creation Studio retains public slug query parameters (`/create?slug=PUBLIC_SLUG`) upon reload, maintains session tokens in `sessionStorage`, tracks in-tab recovery via `alu_active_edit_slug`, and preserves wizard step and tab state across reloads with an omnipresent Save Changes action.
    - **Production Restoration (`kuheli-birthday-02c7`)**: Restored the verified production soundtrack ("Khat Navjot Ahuja 128 Kbps") linked to Cloudinary asset `audio_7a1cf4ac_1794773075` with exactly 11 confirmed photos; preserved three historical Cloudinary audio assets pending separate administrative cleanup.

15. **Anonymous Birthday Wishes Backend Foundation (Phase 5.1 Completed ✅)**:
    - **Dual Identity Expression**: Friends and family can submit birthday wishes either with a visible name (`is_anonymous=False`) or completely anonymously (`is_anonymous=True`).
    - **Zero-PII Privacy Protection**: Anonymous wishes strip names upon submission and replace them with warm celestial pseudonyms (*"A Kind Soul"*, *"A Star Gazer"*, *"A Cosmic Well-Wisher"*, etc.) generated deterministically from the wish UUID. No IP address, email, phone number, or contributor PII is ever collected or stored.
    - **Contributor Draft Token Architecture**: Each submitted wish generates a cryptographically secure 256-bit token returned once to the contributor. Only its SHA-256 hash is persisted at rest (`draft_token_hash`). Contributors can edit or retract/delete their submission prior to creator moderation using `X-Wish-Draft-Token`.
    - **Creator Moderation Workflow**: Wishes enter `pending_approval` status by default. The universe creator moderates wishes via `X-Edit-Token`, transitioning them to `published`, `rejected`, or `hidden`. Public endpoints strictly filter to approved (`published`) wishes.
    - **Creator Control & Emergency Toggle**: Creators can toggle submissions on/off per universe (`allow_wishes = False` returning 403 Forbidden).
    - **Defense-in-Depth Security**: In-memory sliding window rate limiting (10 wishes/min/IP with `Retry-After` header) and zero-dependency HTML/XSS stripping (`sanitizer.py`) that discards `<script>`, `<style>`, and markup while preserving genuine emojis and unicode characters.
    - **Database Migration & Cascade Integrity**: Forward-only migration `f5a1c8b92d04` creating `birthday_wishes` table with indexing on `(universe_id, publication_status)` and adding `allow_wishes` to `universes`. Deleting a universe cascades cleanly to delete all associated wishes.

16. **Birthday Wishes Composer & Contributor Media Uploads (Phase 5.2 Completed ✅)**:
    - **Dedicated `wish_media` Relational Model**: Stored in a dedicated table `wish_media` (migration `a7c4e2d19f8b`), maintaining 100% architectural and query separation from creator photos (`universe_media`) and soundtracks (`universe_soundtracks`).
    - **Scoped Cloudinary Storage**: Contributor wish attachments are stored under `universes/{universe_id}/wishes/{wish_id}/media/`. Cross-universe and cross-wish uploads are strictly rejected via server-side verification.
    - **Media Constraints & Authoritative Verification**: Photos capped at 3 per wish (JPEG, PNG, WebP <= 10MB). Voice notes capped at 1 per wish with a strict 60-second duration limit (MP3, WebM, M4A, WAV <= 10MB).
    - **Visitor-Facing Birthday Wish Composer**: Romantic interactive modal on `BirthdayUniversePage.jsx` supporting name entry, anonymous mode toggle, rich message input (2–1000 characters) with live preview, photo attachment dropzone, and integrated in-browser voice note recording (`MediaRecorder` API) with waveform animation, live timer, and audio playback preview.
    - **Pending Approval Clear Expectations**: Confirmation UI reinforces that wishes require creator review before appearing on the public wall, preventing premature assumptions of publication.
    - **Critical Media Isolation Guarantee**: Contributor wish photos and audio never appear in the creator's 11-photo gallery or soundtrack player. Wish deletions never touch or cascade into creator media assets.

17. **Voice Recording Compatibility & Audio File Upload Enhancement (Phase 5.2.1 Completed ✅)**:
    - **MediaRecorder MIME Normalization**: Solved browser codec variation issue (`Unsupported audio format 'audio/webm;codecs=opus'`) by implementing backend MIME normalization (`normalize_mime_type`) that strips whitespace, lowercases, and cleanly extracts the base MIME type before schema validation.
    - **Extended Audio Whitelist**: Added full support for WebM/Opus, MP3, M4A, WAV, and AAC formats (`audio/webm`, `video/webm`, `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/m4a`, `audio/wav`, `audio/x-wav`, `audio/ogg`, `audio/opus`, `audio/aac`) and Cloudinary delivery formats (`mp3`, `webm`, `m4a`, `mp4`, `wav`, `opus`, `ogg`, `aac`).
    - **Dual Independent Audio Controls in Composer UI**:
      - **Option 1: Record Voice Note**: Direct microphone recording with live visual countdown (`0:xx / 1:00`), bouncing soundwave bars, 60s auto-stop, audio preview player, re-record action, and safe deletion.
      - **Option 2: Upload Audio File**: Dedicated file picker for pre-recorded audio files (`.mp3, .m4a, .wav, .webm`) with client-side duration detection via HTML5 `<audio>` metadata and immediate friendly rejection if duration > 60s or file > 10MB.
    - **Strict Mutual Exclusion**: Enforces maximum of 1 audio item per wish draft (recording a note clears an uploaded file and vice versa).
    - **Authoritative Server Validation**: Server validates file size (>0 and <=10MB), duration (>=1s and <=60s), format, and rejects duplicate audio attachments per wish.
    - **Zero Database Changes Needed**: Fully compatible with existing `wish_media` schema (`duration_seconds`, `file_size_bytes`, `media_type`). 100% media isolation from creator gallery preserved.

---

## 4. Target Audience & Use Cases

- **Partners & Spouses**: Celebrating birthdays, anniversaries, and romantic milestones with digital love letters and shared memories.
- **Friends & Family**: Creating commemorative birthday hubs with photo galleries, warm wishes, and countdown anticipation.
- **Long-Distance Relationships**: Offering a tangible, interactive space that closes physical distance on a special day.
