# A Little Universe — Phase 5.0.2 Final Scope Revision & Pre-Deployment Execution Plan
## Technical Blueprint, AI Narration Evaluation, Recovery Architecture & Implementation Roadmap
### Date: November 16, 2026 | Milestone: Phase 5.0.2 | Repository: `Hydrogen-01/a-little-universe`

---

## 1. Executive Summary & Product Scope Override

Following explicit direction from project owner **Sudip Saha**, this document officially overrides all conflicting architecture decisions from Phases 5.0 and 5.0.1.

### 1.1. Superceded & Cancelled Features (Current Release)
The following complex, external-dependency-heavy, and recurring-cost features are **OFFICIALLY CANCELLED** for the current production release:
- ❌ **Meta WhatsApp Business Cloud API Integration**: Cancelled.
- ❌ **WhatsApp Authentication & Utility Templates**: Cancelled.
- ❌ **SMS Provider Integration**: Cancelled.
- ❌ **Contributor Phone Number Collection & Database**: Cancelled.
- ❌ **6-Digit OTP Verification Infrastructure**: Cancelled.
- ❌ **Recipient WhatsApp Contact Storage**: Cancelled.
- ❌ **Notification Scheduling & Delivery Jobs**: Cancelled.
- ❌ **Redis / ARQ Async Notification Worker Infrastructure**: Cancelled.
- ❌ **Notification Status Webhooks & Reconcilers**: Cancelled.

### 1.2. Approved Final Release Scope (11 Core Features)
1. **Personalized Birthday Experiences**: Creation Studio allows crafting bespoke universes with recipient names, sender names, personal messages, and 4 romantic celestial themes.
2. **Interactive Birthday Letter**: Wax-sealed interactive love letter with realistic 3D unfolding animations.
3. **Live Birthday Countdown**: Recipient-timezone-aware countdown engine with live flip-digit animations celebrating midnight.
4. **Creator's Photo Gallery**: Curated 11-photograph memory gallery with lightbox modal, captioning, and drag-and-drop reordering.
5. **Background Music (BGM)**: Built-in ambient soundtrack selection or custom MP3 upload with responsive floating music pill.
6. **Personal Letter Voiceover**: Universe creators can record or upload a personal voiceover for the birthday letter.
7. **AI-Generated Letter Narration (The Only Approved AI Feature)**: When no personal voiceover is provided, the backend generates high-quality narration from the letter text with server-side caching.
8. **Anonymous & Named Birthday Wishes**: Public visitors can leave heartfelt birthday messages with optional photo and voice-note attachments. Zero account creation; zero phone numbers collected.
9. **Creator-Controlled Wishes Moderation**: Universe creator can review pending wishes in Creation Studio to approve, reject, hide, or delete submissions, or disable new submissions.
10. **Secure Universe Editing, Recovery & Deletion**: Fragment-secured secret editing key (`#edit=...`), plus a secure recovery credential to recover or permanently delete universes if the edit key is lost.
11. **Production Deployment**: Cloud hosting on Vercel (Frontend) and Render (Backend) connected to Neon PostgreSQL and Cloudinary CDN.

---

## 2. Codebase Inspection & Diagnostic Findings

Before finalizing this architecture, the live codebase was inspected across backend, frontend, database, and media layers:

1. **Git State & Baseline**:
   - Repository: `Hydrogen-01/a-little-universe`
   - Active Branch: `main`
   - Verified Baseline Commit: `e8d5b2c`
2. **Database & Alembic Migration Head**:
   - Current Neon PostgreSQL Alembic Head: `e3d8f1a7b9c2` (`add_recipient_timezone_and_date_type.py`).
   - Tables Present: `universes`, `universe_edit_credentials`, `universe_media`, `universe_soundtracks`.
3. **Existing Secret Edit Key & Recovery Tool**:
   - Secret Edit Keys are 256-bit random tokens (`secrets.token_urlsafe(32)`).
   - Delivered to the browser exclusively via URL fragments (`#edit=TOKEN&slug=SLUG`), preventing token leakage in server access logs or HTTP referrers.
   - Database stores only the irreversible SHA-256 hash (`token_hash`).
   - An administrative CLI tool exists: `backend/app/scripts/recover_universe_token.py`. It rotates credentials and outputs a new fragment link for a given slug.
   - **Current Limitation**: No self-service API exists for creators to recover lost keys or delete a universe if the edit key is lost.
4. **Letter Audio & Broken Mute Button Diagnosis**:
   - In `frontend/src/components/InteractiveLoveLetter.jsx`, the mute button state `const [audioMuted, setAudioMuted] = useState(false)` **only controlled the wax seal break chime**:
     ```javascript
     if (!audioMuted) {
       sealAudio.playSealBreakChime();
     }
     ```
   - When the letter is unfolded, clicking the volume button in the letter header toggled an internal state variable that had **zero effect** on background music or any narration!
   - This explains why the user reported that the mute button was non-functional. The new architecture fixes this completely by introducing a unified audio coordinator.

---

## 3. AI Letter Narration Provider Evaluation & Cost Comparison

> [!IMPORTANT]
> **Approved AI Exception**: Letter narration is the **only approved AI feature** for this release. All other proposed AI integrations (moderation AI, sentiment analysis, AI wish suggestions) are deferred.

To ensure natural voice quality, proper pronunciation of Indian/Bengali names, and zero unexpected infrastructure costs, four text-to-speech architectures were evaluated:

| Provider / Model | Voice Quality & Naturalness | Indian English (`en-IN`) & Bengali Name Pronunciation | Pricing & Free Tier | Commercial Rights & SLA | Recommended? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Google Cloud Text-to-Speech (Neural2 / Journey)** | **Excellent**: Human-like prosody, warmth, and expressive pacing. | **Superb**: Dedicated `en-IN` models (`en-IN-Neural2-A/B/C/D`) natively pronounce Indian English and names like *Kuheli*, *Sudip*, *Debolina* accurately. Native `bn-IN` also available. | **1,000,000 characters FREE every month** (covers ~2,000 letters/mo at \$0.00). Beyond free tier: \$16 / 1M chars (\$0.008 per letter). | Included in standard GCP Terms of Service. Enterprise 99.9% uptime SLA. | **RECOMMENDED (Primary Provider)** |
| **ElevenLabs (Multilingual v2)** | Exceptional cinematic emotion. | Good for generic English, but frequently Americanizes regional Bengali names unless custom phonetics/IPA are used. | Free tier is only 10,000 chars/mo. Commercial use requires Paid Creator Plan (\$11 - \$22/mo) + \$0.30/1,000 chars. | Requires monthly paid subscription; rate-limited. | Not Recommended (Violates Cost Control) |
| **Amazon Polly (AWS Neural)** | Good conversational quality (Voice: *Kajal*). | Decent Indian English, but tone is more utilitarian/customer-service than poetic or romantic. | 1 Million chars/mo free for 12 months only, then \$16 / 1M chars. | Standard AWS commercial rights. | Alternate Fallback |
| **Browser Web Speech API** | Robotic and highly inconsistent across iOS / Android / Windows. | Varies drastically by client device; frequently fails on Indian names. | Free (\$0.00). | No server-side audio file; cannot be cached. | Not Recommended |

### Final Recommendation: Google Cloud Text-to-Speech (`en-IN-Neural2-A`)
- **Cost**: **\$0.00 / month** (all usage fits within the 1,000,000 free character monthly tier).
- **Caching Policy**: The backend hashes letter text (`SHA-256(personal_message)`) and caches the generated MP3 in Cloudinary at `universes/{slug}/letter/ai_narration_{hash}.mp3`. Subsequent visits fetch the cached file directly ($O(1)$ query, zero repeated API calls).
- **Graceful Fallback**: If the Google Cloud TTS API times out, fails, or credentials are unconfigured, the letter continues to open and read normally as text.

---

## 4. Final Database Design for Anonymous Wishes & Media Isolation

### 4.1. Active Relational Tables
1. **`birthday_wishes`**:
   - `id`: UUIDv4 Primary Key.
   - `universe_id`: FK $\to$ `universes.id` (ON DELETE CASCADE).
   - `draft_token_hash`: `HMAC-SHA256(draft_token, DRAFT_SECRET)`, Unique Index.
   - `message`: Text message (2 to 1,000 characters, Bleach sanitized).
   - `display_name`: Optional contributor name (NULL if anonymous).
   - `is_anonymous`: Boolean flag (default `FALSE`).
   - `publication_status`: `'draft'`, `'pending_approval'`, `'published'`, `'rejected'`, `'hidden'`.
   - `display_order`: Integer sequence for wall layout.
   - `created_at`, `updated_at`, `published_at`: Timestamps.
   *(Notice: Zero phone numbers, zero email addresses, zero OTP columns).*
2. **`wish_media`**:
   - `id`: UUIDv4 Primary Key.
   - `wish_id`: FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE).
   - `media_type`: `'photo'` or `'audio'`.
   - `url`: Cloudinary secure delivery URL.
   - `public_id`: Cloudinary asset ID for lifecycle deletion.
   - `duration_seconds`: Playback duration (max 60 seconds for audio).
   - `file_size_bytes`: Max 5 MB for photos, 2 MB for audio.
   - `display_order`: Sequence order within the wish card.
3. **`universe_recovery_credentials`**:
   - `id`: UUIDv4 Primary Key.
   - `universe_id`: FK $\to$ `universes.id` (ON DELETE CASCADE), Unique.
   - `recovery_key_hash`: `SHA-256(recovery_key)`.
   - `created_at`: Generation timestamp.
   - `used_at`: Timestamp of usage (Nullable).
4. **`universes` Extensions**:
   - `allow_wishes`: Boolean toggle (default `TRUE`).
   - `has_personal_voiceover`: Boolean (default `FALSE`).
   - `letter_voiceover_url`: Text URL of creator's recorded/uploaded audio.
   - `letter_narration_cached_url`: Text URL of cached AI narration MP3.
   - `letter_narration_hash`: `SHA-256(personal_message)` for cache invalidation.

### 4.2. Critical Media Isolation Invariant
- Creator media (`universe_media`) and community media (`wish_media`) reside in separate tables.
- Cloudinary asset paths are partitioned:
  - Creator: `universes/{slug}/media/` and `universes/{slug}/audio/`
  - Wishes: `universes/{slug}/wishes/{wish_id}/media/`
  - Letter: `universes/{slug}/letter/`
- Deleting community wish photos or voice notes **never touches** `universe_media` or `universe_soundtracks`.

---

## 5. Secret Edit Key Recovery & Universe Deletion Architecture

### 5.1. The Security Invariant
> [!CAUTION]
> Knowing a public birthday URL or slug must **NEVER** authorize universe deletion. Public unauthenticated delete endpoints and hidden bypasses are strictly prohibited.

### 5.2. Workflow Specifications

```
                       ┌───────────────────────────────────────────────┐
                       │          Creator Wants to Delete / Recover    │
                       └───────────────────────┬───────────────────────┘
                                               │
                       ┌───────────────────────┴───────────────────────┐
                       │ Does Creator Have Secret Edit Key (#edit=...)? │
                       └───────┬───────────────────────────────┬───────┘
                               │ YES                           │ NO
                               ▼                               ▼
               ┌───────────────────────────────┐ ┌───────────────────────────────┐
               │    Normal Deletion Path       │ │     Lost-Key Recovery Path    │
               │  Header: X-Edit-Token: <key>  │ │   Body: recovery_key: <key>   │
               │  DELETE /universes/{slug}     │ │ POST /universes/{slug}/...    │
               └───────────────┬───────────────┘ └───────────────┬───────────────┘
                               │                               │
                               ▼                               ▼
               ┌───────────────────────────────────────────────────────────────┐
               │              Verify SHA-256 Hash Against Database             │
               └───────────────────────────────┬───────────────────────────────┘
                                               │ Authenticated!
                                               ▼
               ┌───────────────────────────────────────────────────────────────┐
               │                  Execute Coordinated Cascade                  │
               │  1. Cloudinary purge: universes/{slug}/ (photos + audio)      │
               │  2. Cloudinary purge: universes/{slug}/wishes/ (wish media)   │
               │  3. Database cascade: DELETE FROM universes WHERE slug=:slug  │
               │  4. Invalidate all cache entries                              │
               └───────────────────────────────┬───────────────────────────────┘
                                               │
                                               ▼
                                  Public Slug Returns HTTP 404
```

1. **Recovery Credential Generation**: At creation, the creator receives their secret edit link AND a 256-bit Emergency Recovery Key (`sec_rec_...`). Only `SHA-256(recovery_key)` is stored.
2. **Lost-Key Deletion**: Creator enters slug + Recovery Key. The backend verifies the hash and executes the cascade deletion.
3. **Lost-Key Token Rotation**: Creator enters slug + Recovery Key. The backend verifies the hash, revokes old edit credentials, and returns a new `#edit=TOKEN&slug=SLUG` link.
4. **Legacy Universes**: Handled via `backend/app/scripts/recover_universe_token.py --slug <slug>`.

---

## 6. Interactive Letter Audio Enhancement & BGM Ducking

### 6.1. The Unified Audio Experience Controller
To fix the broken mute button and synchronize letter narration with background music:
1. `AudioExperienceController` manages global audio state across the birthday experience.
2. **BGM Volume Ducking**:
   - Normal BGM volume: 70%.
   - When letter narration starts (personal voiceover or AI fallback), BGM volume smoothly transitions from 70% to 20% over 600ms.
   - When narration ends, pauses, or the letter is closed, BGM volume smoothly returns from 20% to 70%.
3. **Unified Mute Control**:
   - The letter header volume button toggles the global mute state.
   - Muting immediately silences both BGM and letter narration.
   - Unmuting restores the exact previous volume levels (preserving ducked levels if narration is actively playing).

---

## 7. Master Implementation Roadmap (Phases 5.0.2 Through 5.7)

| Milestone | Scope Summary | Type | Status |
| :--- | :--- | :--- | :--- |
| **Phase 5.0.2** | Final Scope Revision & Pre-Deployment Blueprint (WhatsApp/SMS removed, Recovery & Audio added). | Documentation | **Completed (Current)** |
| **Phase 5.1** | Anonymous Birthday Wishes Backend (Models, Schemas, Migration, Category A Endpoints, Tests). | Backend | **Next Milestone (Awaiting Approval)** |
| **Phase 5.2** | Birthday Wishes Composer & Media (React modal, photo uploads, 60s voice recorder, Category B Endpoints). | Fullstack | Scheduled |
| **Phase 5.3** | Public Wishes Wall & Creator Moderation Hub (Public wall UI, Studio moderation, Category C Endpoints). | Fullstack | Scheduled |
| **Phase 5.4** | Secret Edit Key Recovery & Universe Deletion (Recovery Key, Category D Endpoints, Cloudinary Cascade Purge). | Fullstack | Scheduled |
| **Phase 5.5** | Interactive Letter Audio Enhancement (Personal voiceover, Google Cloud TTS fallback, BGM ducking, Mute fix). | Fullstack | Scheduled |
| **Phase 5.6** | Complete Regression & Production Readiness (E2E browser tests, A11y WCAG 2.1 AA, CORS/Security review). | QA / Audit | Scheduled |
| **Phase 5.7** | Production Deployment (Vercel Frontend, Render Backend, Neon DB, Cloudinary Live Release). | DevOps | Scheduled |

---

## 8. Immediate Action & Stop Condition

In strict accordance with master instructions:
1. All documentation under `docs/phase-5/` has been harmonized and verified.
2. Conflicting WhatsApp, SMS, and OTP infrastructure has been excised from active milestones.
3. This revision will be committed and pushed to `origin/main`.
4. **Antigravity will STOP and await explicit project-owner approval before beginning Phase 5.1.**

---
*End of Milestone Phase 5.0.2 Final Scope Revision & Pre-Deployment Execution Plan*
