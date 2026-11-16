# A Little Universe — Phase 5 Product Requirements Document (PRD)
## Final Product Direction & Pre-Deployment Release Scope
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## 1. Executive Summary & New Product Direction

**A Little Universe** was created by **Sudip Saha** with a singular, poetic mission:  
> *"Every person deserves their own little universe."*

Following architectural and operational review, the project owner has established the **final product scope** required to complete, verify, and deploy *A Little Universe* to production.

### 1.1. Superceded & Cancelled Features (Current Release)
To ensure rock-solid stability, zero user friction, and strict cost control, the following features previously documented in Phases 5.0 and 5.0.1 are **OFFICIALLY CANCELLED** for the current release:
- ❌ **WhatsApp Business Cloud API Integration**: Cancelled.
- ❌ **WhatsApp Authentication & Utility Templates**: Cancelled.
- ❌ **SMS Provider Integration**: Cancelled.
- ❌ **Contributor Phone Number Collection & Database**: Cancelled.
- ❌ **OTP Verification Infrastructure**: Cancelled.
- ❌ **Recipient Phone Number Storage**: Cancelled.
- ❌ **Notification Scheduling & Delivery Jobs**: Cancelled.
- ❌ **Redis / ARQ Async Notification Worker Infrastructure**: Cancelled.
- ❌ **Inbound WhatsApp Webhooks & Status Reconcilers**: Cancelled.

*Historical architectural blueprints for these cancelled features are preserved under ADR-011 for future reference, but are completely removed from the active implementation path.*

---

## 2. Approved Final Product Scope (11 Core Features)

The final production release of *A Little Universe* consists of the following 11 core features:

1. **Personalized Birthday Experiences**: Creation Studio allows crafting bespoke universes with personalized recipient names, sender names, personal messages, and 4 romantic celestial themes.
2. **Interactive Birthday Letter**: Wax-sealed interactive love letter with realistic 3D unfolding animations and theme styling.
3. **Live Birthday Countdown**: Recipient-timezone-aware countdown engine with live flip-digit animations, celebrating the exact birthday stroke of midnight.
4. **Creator's Photo Gallery**: Curated 11-photograph memory gallery with lightbox modal, captioning, and drag-and-drop reordering.
5. **Background Music (BGM)**: Built-in ambient soundtrack selection or custom MP3 upload with responsive floating music pill.
6. **Personal Letter Voiceover**: Universe creators can record or upload a personal voiceover for the birthday letter.
7. **AI-Generated Letter Narration (The Only Approved AI Feature)**: When no personal voiceover is provided, the backend generates high-quality narration from the letter text with server-side caching.
8. **Anonymous & Named Birthday Wishes**: Public visitors can leave heartfelt birthday messages with optional photo and voice-note attachments. Zero account creation; zero phone numbers collected.
9. **Creator-Controlled Wishes Moderation**: Universe creator can review pending wishes in Creation Studio to approve, reject, hide, or delete submissions, or disable new submissions.
10. **Secure Universe Editing, Recovery & Deletion**: Fragment-secured secret editing key (`#edit=...`), plus a secure recovery credential to recover or permanently delete universes if the edit key is lost.
11. **Production Deployment**: Cloud hosting on Vercel (Frontend) and Render (Backend) connected to Neon PostgreSQL and Cloudinary CDN.

---

## 3. Detailed Feature Requirements

### 3.1. Feature 8: Anonymous & Named Birthday Wishes

The public birthday page (`/birthday/:slug`) invites friends, family, and well-wishers to leave birthday messages.

#### Contributor Experience:
- **No Mandatory Accounts**: Visitors contribute freely without logging in or signing up.
- **Zero Phone Collection**: No mobile numbers or OTPs are requested. Identity is never tied to phone numbers.
- **Display Choice**:
  - **Named Wish**: Contributor enters their display name (e.g., *"Rohan (College)"*).
  - **Anonymous Wish**: Contributor toggles anonymity; the name is replaced with a romantic celestial pseudonym (e.g., *"A Kind Soul"*, *"A Star Gazer"*, *"A Dear Friend"*).
- **Optional Attachments**:
  - Up to 3 photographs (JPEG/PNG/WebP, max 5 MB each).
  - 1 optional voice note (browser microphone recording or audio upload, max 60 seconds).
- **Draft Management**: The contributor receives a temporary client-scoped `draft_token` enabling them to edit or delete their draft before creator approval.
- **Privacy Guarantee**: Public APIs never leak IP addresses, draft tokens, or internal identifiers.

#### Moderation & Safety:
- **Manual Moderation Default**: Submitted wishes enter a `pending_approval` state. They **never** appear on the public page until explicitly approved by the creator.
- **Creator Actions in Studio**:
  - **Approve**: Publishes the wish immediately to the public wishes wall.
  - **Reject**: Permanently rejects and discards the submission.
  - **Hide**: Temporarily conceals a previously published wish without deleting it.
  - **Delete**: Permanently removes the wish and triggers asset deletion.
  - **Submission Toggle**: Creator can toggle submissions ON or OFF for their universe.

#### Critical Media Isolation Invariant:
- Community wish media resides in a dedicated relational table (`wish_media`) and isolated Cloudinary folders (`universes/{slug}/wishes/{wish_id}/media/`).
- Deleting a wish or wish media item **must never** affect the creator's 11-photo gallery (`universe_media`) or soundtrack (`universe_soundtracks`).

---

### 3.2. Feature 10: Secret Edit Key Recovery & Universe Deletion

Universe creators must have full sovereignty over their creations, including permanent deletion, even if their secret editing key is lost.

#### Rule 1: Normal Deletion (Valid Secret Edit Key Available)
1. Creator opens Creation Studio authenticated via their `#edit=TOKEN` fragment.
2. Navigates to Danger Zone and clicks *"Delete This Universe Permanently"*.
3. Prompts for explicit confirmation by typing the universe slug or recipient name.
4. Backend executes transactional cascade:
   - Deletes all Cloudinary assets in `universes/{slug}/`.
   - Deletes all wish media assets in `universes/{slug}/wishes/`.
   - Deletes `universes`, `universe_media`, `universe_soundtracks`, `birthday_wishes`, `wish_media`, and `universe_edit_credentials`.
   - Invalidates all caches.
5. Verifies public endpoints return 404 Not Found.

#### Rule 2: Lost-Key Deletion & Recovery (Authorization Invariant)
> [!IMPORTANT]
> **Security Invariant**: Knowing a public birthday URL or universe slug must **never** be sufficient authorization to delete someone else's universe. Unauthenticated public delete endpoints and hidden admin bypasses are strictly prohibited.

#### Approved Lost-Key Solution:
- **High-Entropy Recovery Key (`recovery_key`)**:
  - When a creator creates a universe, the backend generates both a Secret Edit Key and a separate 256-bit **Recovery Credential** (`recovery_key`).
  - The database stores only the SHA-256 hash of the recovery credential (`recovery_key_hash`).
  - The creator is prompted to save their Recovery Key alongside their editing link.
- **Recovery Workflow**:
  - If the edit key is lost, the creator provides the public slug + the Recovery Key.
  - Backend verifies the recovery key hash, invalidates the old edit token, issues a fresh edit token, or executes authenticated universe deletion.
- **Legacy Universes (Created Prior to Recovery Keys)**:
  - Supported via the existing secure administrative CLI script: `backend/app/scripts/recover_universe_token.py --slug <slug>`.

---

### 3.3. Features 6 & 7: Interactive Letter Audio Enhancement

The interactive birthday letter experience is enhanced with personal voiceover and AI narration fallback, accompanied by background music ducking and a fully functional mute control.

#### A. Personal Voiceover:
- Creators can upload an MP3 audio file or record their voice directly in Creation Studio.
- Cloudinary stores the audio file securely under `universes/{slug}/letter_voiceover.mp3`.
- Stored as an explicit attribute on the universe (`letter_voiceover_url`, `has_personal_voiceover = true`).
- Does not modify or disrupt the background soundtrack.

#### B. AI Narration Fallback (The Only Approved AI Feature):
- If the creator has not recorded a personal voiceover, the system can narrate the letter text using an AI Text-to-Speech (TTS) provider.
- **Provider**: **Google Cloud Text-to-Speech (`en-IN` Neural2 / Journey)**.
  - Native Indian English with accurate pronunciation of Indian and Bengali names.
  - 1,000,000 characters free per month (covers ~2,000 letters/month at zero cost).
- **Strict Server-Side Caching**:
  - The backend computes a content hash of the letter text: `hash = SHA256(personal_message)`.
  - The generated MP3 is stored in Cloudinary at `universes/{slug}/ai_narration_{hash}.mp3`.
  - Future page visits serve the cached audio directly; TTS is **never** re-generated on every page visit.
  - If the letter text is updated in Creation Studio, the cache hash changes and fresh narration is generated upon next request.
- **Graceful Degradation**: If the TTS API times out, exceeds quota, or fails, the letter continues to open and read normally as text. Narration failure must never block the letter.

#### C. Background Music (BGM) Ducking:
- **Mandatory Invariant**: Background music must **not** stop when letter narration begins.
- **Dynamic Ducking**:
  - BGM normal volume: 70% (configurable).
  - When letter narration (personal voiceover or AI fallback) plays, BGM volume drops smoothly to 20%.
  - When letter narration pauses, ends, or is closed, BGM volume smoothly restores to 70%.
  - Seeking, replaying, or pausing narration keeps BGM synchronization intact.

#### D. Fully Functional Mute/Unmute Control:
- The existing non-functional mute button in `InteractiveLoveLetter.jsx` is transformed into a **comprehensive audio mute toggle**.
- Toggling Mute:
  - Mutes both background music and letter narration simultaneously.
  - Unmuting restores the exact previous volume levels (including ducking state if narration is playing).
  - Visual icon updates accurately (`Volume2` vs `VolumeX`) with accessible ARIA labels.

---

## 4. Cost Control & Zero Paid Infrastructure

- **No WhatsApp API / Twilio costs**: \$0.00.
- **No SMS gateway costs**: \$0.00.
- **No Redis / Celery hosting costs**: \$0.00 (Neon PostgreSQL handles all state).
- **AI TTS Costs**: Covered under Google Cloud TTS's permanent 1 Million character/month free tier. (Expected cost: \$0.00).
- **Existing Free Tiers**: Neon PostgreSQL (0.5 GB free serverless storage) and Cloudinary (25 GB free monthly credits).

---
*End of Phase 5 Master Product Requirements Document*
