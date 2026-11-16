# A Little Universe — Development Roadmap

This document outlines the multi-phase engineering and product roadmap for **A Little Universe**, created by **Sudip Saha**.

---

## Roadmap Overview

```mermaid
flowchart LR
    P1["Phase 1: Foundation & Homepage (Done)"] --> P2["Phase 2: Studio & Database (Done)"]
    P2 --> P21["Phase 2.1: Security Audit & Hardening (Done)"]
    P21 --> P31["Phase 3.1: Neon PostgreSQL Migration (Done)"]
    P31 --> P31A["Phase 3.1A: Migration & Test Audit (Done)"]
    P31A --> P32A["Phase 3.2A: Cloudinary Backend Foundation (Done)"]
    P32A --> P32B["Phase 3.2B: Studio & Gallery Frontend (Done)"]
    P32B --> P33["Phase 3.3: Creator Dashboard & Performance (Done)"]
    P33 --> P41["Phase 4.1: Interactive Love Letter Experience (Done)"]
    P41 --> P42["Phase 4.2: Birthday Audio Experience (Done)"]
    P42 --> P421["Critical Bugfix: Media Integrity & Editor Persistence (Done)"]
    P421 --> P43["Phase 4.3: Countdown Celebration & Interactive Polish (Done)"]
    P43 --> P5["Phase 5: Cloud Deployment & QA (Next)"]
```

---

### Phase 1: Product Foundation, Branding & Public Homepage (Completed ✅)
- [x] Establish product principles, architecture, and documentation.
- [x] Define brand identity: "A Little Universe", tagline *"Every person deserves their own little universe."*, and attribution *"Created by Sudip Saha"*.
- [x] Build premium romantic public homepage with:
  - Navigation with brand logo and quick links.
  - Full hero section with high-impact serif typography.
  - Primary CTA navigating to `/create`.
  - Interactive preview of birthday experiences (abstract, no real personal photos).
  - "How It Works" 3-step walkthrough.
  - Feature highlights (no account required, permanent link, secret edit key, romantic interactive features).
  - Creator attribution and romantic footer.
  - Backend status indicator preserving FastAPI connectivity (`/api/v1/health`).
- [x] Setup client-side routing (`/` and `/create` studio placeholder).

---

### Phase 2: Creation Studio & Database Foundation (Completed ✅)
- [x] Design standardized database entities (`universes`, `universe_edit_credentials`, `universe_media`) with UUID primary keys and indexes.
- [x] Configure SQLAlchemy 2.0 async engine and Alembic migrations (`create_universes_and_credentials_tables`).
- [x] Implement cryptographically secure token generation (`secrets.token_urlsafe(32)`) and SHA-256 token hashing.
- [x] Implement versioned FastAPI REST endpoints (`POST`, `GET`, `PUT`, `DELETE`, `regenerate-token`).
- [x] Transform `/create` into a functional 5-step creation wizard.
- [x] Build `/birthday/:slug` responsive recipient-facing birthday page.

---

### Phase 2.1: Security Hardening & Database Audit (Completed ✅)
- [x] **URL Fragment Security**: Switched editing link generation to client-side fragments (`/create#edit=TOKEN&slug=SLUG`) to prevent access log leakage.
- [x] **History Scrubbing**: Added immediate `window.history.replaceState` removal of fragment upon mount.
- [x] **Header-Only Authorization**: Removed query parameter fallback from FastAPI `extract_token`. Tokens must be transmitted via `X-Edit-Token` or `Authorization: Bearer`.
- [x] **Constant-Time Verification**: Replaced direct comparison with `hmac.compare_digest` in `verify_edit_token`.
- [x] **Input Validation & Sanitization**: Added Pydantic field validators for `recipient_name` (no whitespace-only, no `<>` HTML/XSS chars), `theme` (whitelist validation against `VALID_THEMES`), and `birthday_date` (year range checks).
- [x] **Database Audit**: Distinguish clearly between local SQLite development (`aiosqlite`) and production Supabase PostgreSQL (`asyncpg`). Added `check_database_health()` and resilient connection pooling.
- [x] **Security Test Suite**: Expanded `tests/test_universes.py` to cover lifecycle, token revocation, header-only enforcement, input validation, and unauthorized deletion rejection.

---

### Phase 3.1: Neon PostgreSQL Integration & Migration (Completed ✅)
- [x] Connect dedicated Neon PostgreSQL database (`a-little-universe`, ID: `floral-resonance-40573021`, Branch: `production`).
- [x] Configure SQLAlchemy 2.0 async with `asyncpg` driver and SSL mode normalization (`ssl=require`).
- [x] Implement Neon-optimized serverless connection pooling (`pool_pre_ping=True`, `pool_recycle=300`, `pool_size=5`, `max_overflow=10`).
- [x] Execute idempotent Alembic migration (`8f2d0a8563e6_create_universes_and_credentials_tables`) on Neon PostgreSQL schema.
- [x] Verify live database health endpoint reporting `{"status": "healthy", "database": "connected", "dialect": "postgresql"}`.
- [x] Verify complete live CRUD lifecycle on Neon: creation, slug retrieval, token regeneration, 403 authorization rejections, cascade deletion, and 404 verification.
- [x] Implement zero secret leakage guarantee via masked URL formatting in logs (`Settings.get_masked_database_url()`).
- [x] Preserve full local SQLite test compatibility (`DATABASE_URL=sqlite+aiosqlite:///./universes.db pytest backend/tests`).
- [x] Create dedicated PostgreSQL integration test file `backend/tests/test_postgres_integration.py`.

---

### Phase 3.1A: Migration Integrity & PostgreSQL Test Isolation Audit (Completed ✅)
- [x] **Alembic Migration Integrity**: Inspected complete migration history and verified `8f2d0a8563e6` as the permanent, immutable initial baseline.
- [x] **Schema Verification**: Confirmed actual Neon PostgreSQL database schema matches SQLAlchemy models (`universes`, `universe_edit_credentials`, `universe_media`, `alembic_version`) across all PKs, FKs, CASCADE constraints, and indexes.
- [x] **Migration Immutability Policy**: Formalized forward-only migration policy; existing migrations are immutable and all future evolutions must be new sequential revisions.
- [x] **Test Isolation & Data Safety**: Verified tests use unique random suffixes (`secrets.token_hex(4)`), guaranteed `try...finally` teardown cleanup, and capability-based deletion via individual `X-Edit-Token`.
- [x] **Zero User Data Interference**: Confirmed real user data (`kuheli-birthday-f257`) is completely untouched and protected from test operations.
- [x] **Multi-Dialect Compatibility**: Verified `backend/alembic/env.py` and test suites execute cleanly on both Neon PostgreSQL and local SQLite.

---

### Phase 3.2A: Cloudinary Backend Integration & Secure Media Foundation (Completed ✅)
- [x] **SDK & Config**: Installed official Cloudinary Python SDK (`cloudinary>=1.40.0`) and added backend settings with zero secret exposure.
- [x] **Service Layer**: Created modular `app/services/cloudinary_service.py` for signature generation, asset validation, and folder cleanup.
- [x] **Signed Upload API**: Implemented `POST /api/v1/universes/{slug}/media/signature` requiring valid `X-Edit-Token`.
- [x] **MIME Whitelist**: Restricted uploads strictly to approved image formats (`image/jpeg`, `image/png`, `image/webp`).
- [x] **Scoped Storage**: Locked upload targets to dedicated universe folder structure (`universes/{universe_id}/media/`).
- [x] **Authoritative Server Validation**: Implemented `POST /api/v1/universes/{slug}/media/verify` querying Cloudinary Admin API server-to-server to prevent forged metadata.
- [x] **Forward-Only Database Migration**: Created and applied new Alembic migration `3f6d1b95919e` adding Cloudinary metadata fields to `universe_media` on Neon PostgreSQL and SQLite.
- [x] **Public Gallery API**: Implemented `GET /api/v1/universes/{slug}/media` for public recipient view.
- [x] **Automated Security Tests**: Added `backend/tests/test_cloudinary_media.py` covering config, signatures, token auth, MIME validation, cross-universe rejection, and mock persistence.
- [x] **Live Cloudinary Verification**: Successfully verified real signed upload, server-side retrieval, and teardown cleanup against live Cloudinary infrastructure.

---

### Phase 3.2B: Creation Studio & Recipient Gallery Frontend (Completed ✅)
- [x] **Visual Media Uploader**: Built `MediaUploader.jsx` with drag-and-drop, file picker fallback, format/size validation (JPEG, PNG, WebP, max 10MB), preview cards, and individual progress bars.
- [x] **Direct Cloudinary Signed Pipeline**: Integrated client upload pipeline via `universeApi.uploadToCloudinary` directly to Cloudinary using backend-signed signatures.
- [x] **Authoritative Verification & Persistence**: Connected client flow with `POST /api/v1/universes/{slug}/media/verify` ensuring zero unverified assets appear in the UI.
- [x] **Creator Photo Management**: Built `MediaManager.jsx` enabling creators to edit photo captions, reorder items, view upload details, and safely delete photos with confirmation modals.
- [x] **Backend Media Extensions**: Implemented `PATCH /{slug}/media/reorder`, `PATCH /{slug}/media/{media_id}`, and `DELETE /{slug}/media/{media_id}` with Cloudinary asset cleanup and `X-Edit-Token` authorization.
- [x] **Recipient Memory Gallery**: Built `MemoryGallery.jsx` on `/birthday/:slug` featuring dreamy celestial constellation styling, responsive card grids, lazy loading, romantic empty state, and high-res lightbox modal with keyboard navigation.
- [x] **Creation Studio Integration**: Embedded media upload and management in Creation Studio for both editing existing universes and immediately after publishing new universes.

---

### Phase 3.3: Creator Dashboard, Universe History & Overall Performance Optimization (Completed ✅)
- [x] **Device-Based Creator History**: Built `creatorHistoryService.js` persisting public universe summaries in `localStorage` (`alu_device_history`) with zero account friction.
- [x] **Security Token Quarantining**: Strictly quarantined unhashed edit tokens out of persistent storage, managing active tokens in volatile `sessionStorage` (`alu_edit_token_<slug>`).
- [x] **On-Demand Secret Access Restoration**: Built "Restore with Secret Link" prompt & modal supporting both URL fragment parsing and query fallbacks to restore private editing rights.
- [x] **Creator Dashboard UI**: Created `MyUniversesDashboard.jsx` (embedded on `/` and standalone on `/dashboard`) with live status badges, remaining days indicator, copy link action, edit navigation, restore modal, and safe deletion.
- [x] **Backend In-Memory Cache**: Built thread-safe `SimpleTTLCache` in `cache_service.py` (60s TTL), cutting repeated GET latency from ~2.9s to <10ms with automated invalidation on write/delete/media endpoints.
- [x] **Batch Lookup API**: Implemented `POST /api/v1/universes/batch` resolving up to 50 slugs in a single query and returning active universes and unavailable slugs.
- [x] **Frontend Code & Vendor Splitting**: Converted routes in `App.jsx` to `React.lazy()` with `<Suspense>`, configured Vite Rollup `manualChunks` (`vendor-react`, `vendor-motion`, `vendor-icons`, `vendor-axios`), reducing initial bundle load by >50%.
- [x] **Component Render Optimizations**: Optimized `FloatingParticles.jsx` for 60fps mobile execution, fixed synchronous effect updates in `BackendStatus.jsx`, `Countdown.jsx`, and `SurpriseModal.jsx`, and eliminated unused imports (zero ESLint errors).
- [x] **PostgreSQL & Neon Verification**: Ran integration test suites against Neon PostgreSQL with 100% pass rate; verified 4 existing user universes and 11 media assets remain completely intact.

---

### Phase 4.1: Interactive Love Letter, Wax Seal & Envelope Unfolding Experience (Completed ✅)
- [x] **Interactive Envelope Experience**: Built `InteractiveLoveLetter.jsx` featuring authentic cream parchment envelope folds with realistic 3D perspective flap (`rotateX: -160deg`), top flap geometry, recipient address calligraphy (*Alex Brush*), and dimensional wax seal medallion.
- [x] **Wax Seal Breaking & Particle Burst**: Interactive wax seal button with hover state, pulse halo, keyboard access (`Enter`/`Space`), and dynamic 16-point glowing stardust & heart particle burst.
- [x] **Synthesized Web Audio Harp Chime**: Built zero-dependency `SealChimeAudio` synthesizing an arpeggiated romantic harp chord (E5, G#5, B5, E6) on seal break, with audio mute toggle.
- [x] **Unfolded Parchment Letter View**: Seamless transition from breaking flap to unfolded letter parchment with warm deckle-edge paper texture, recipient greeting, scrollable message body with preserved formatting, romantic sign-off, and calligraphic sender signature.
- [x] **Theme Token Integration**: Extended `themes.js` with comprehensive `envelope` design tokens (`sealBg`, `sealBorder`, `sealGlow`, `envelopeBody`, `envelopeFlap`, `envelopeBorder`, `parchmentBg`, `parchmentBorder`, `letterHeader`, `letterBody`, `letterMuted`, `signature`) across all 4 themes (*Celestial Blush*, *Lavender Dream*, *Rose Quartz*, *Midnight Starlight*).
- [x] **Resealing & Closing Transitions**: "Fold & Reseal Envelope" allows recipients to experience the wax-seal break repeatedly; "Close & Treasure" smoothly dismisses the modal.
- [x] **Full Integration**: Replaced legacy modal in `BirthdayUniversePage.jsx`, embedded interactive preview in `ExperiencePreview.jsx` (`standalone={true}`), and integrated live preview in `CreationStudioPage.jsx` Step 4.
- [x] **Accessibility & Motion Preference**: Semantic `dialog`, `aria-modal`, keyboard focus control (`Escape`, `Enter`, `Space`), and full `prefers-reduced-motion` compliance.

---

### Phase 4.1.1: Modal Focus Management Accessibility Polish (Completed ✅)
- [x] **Initial Focus Placement**: Save triggering element before opening and smoothly transfer focus to the wax seal button on modal mount via `requestAnimationFrame`.
- [x] **Modal Focus Trap**: Coordinated Tab/Shift+Tab focus loop cycling through all visible, non-disabled interactive elements inside the dialog without escaping to background elements.
- [x] **Focus Restoration**: Automatically restore focus to the exact triggering element after modal dismissal via close button, Escape key, or backdrop click.
- [x] **Event Safety & Scoping**: Event listeners registered safely with ref-backed state; standalone preview modes isolated from focus trapping.

---

### Phase 4.2: Birthday Audio Experience — Built-in Library & Personal MP3s (Completed ✅)
- [x] **Forward-Only Database Migration**: Created and applied `4b1e5a8721c0_add_universe_soundtracks_table.py` adding `universe_soundtracks` table with foreign key constraint, cascade deletion, unique `universe_id`, and `duration` column to `universe_media` on both SQLite and Neon PostgreSQL.
- [x] **Curated Built-in Audio Library**: Authored 6 platform-original romantic ambient soundtracks with authentic licensing metadata in `audio_service.py` and generated high-fidelity audio assets (`.m4a` and `.wav`) in `frontend/public/audio/library/`:
  - *Celestial Blush Waltz* (Ethereal ambient waltz with celeste & strings)
  - *Lavender Twilight* (Dreamy ambient acoustic guitar & soft pads)
  - *Starlight Serenade* (Lofi romance piano with subtle vinyl texture)
  - *Heartbeat Constellation* (Warm orchestral cello & ambient piano)
  - *Midnight Reverie* (Cosmic synth pads & delicate music box)
  - *Golden Stardust Celebration* (Uplifting acoustic guitar & joyful chimes)
- [x] **Public Catalog API**: Implemented `GET /api/v1/audio/library` returning structured track listings, audio URLs, durations, and license metadata.
- [x] **Secure Cloudinary MP3 Audio Infrastructure**:
  - Implemented `POST /api/v1/universes/{slug}/audio/signature` generating short-lived upload signatures locked to `resource_type="video"` and scoped folder `universes/{universe_id}/audio/`.
  - Resolved Cloudinary signature mismatch (`c2adfe1`) by strictly excluding `resource_type` from signed parameter hash per Cloudinary specification.
  - Implemented authoritative server-side verification `POST /api/v1/universes/{slug}/audio/verify` using Cloudinary Admin API with audio duration and format validation.
  - Implemented `PUT /api/v1/universes/{slug}/audio` and `DELETE /api/v1/universes/{slug}/audio` with Cloudinary asset cleanup and `X-Edit-Token` authorization.
- [x] **Creation Studio Audio Manager**: Built `AudioExperienceManager.jsx` with category filters, inline track previews, master soundtrack enable/disable switch, custom MP3 file uploader with progress tracking, and current soundtrack card.
- [x] **Studio Integration**: Added "Soundtrack" tab to Creation Studio editor and integrated optional soundtrack setup in Step 5 creation confirmation and Step 4 preview.
- [x] **Recipient Birthday Audio Player**: Built `BirthdayAudioPlayer.jsx` featuring theme-aware styling, play/pause controls, volume & mute toggles, interactive scrubber seekbar, vinyl spinning animation, mobile collapsible controls, accessible ARIA attributes, and **strict zero-autoplay enforcement** (playback strictly awaits explicit user click).
- [x] **In-Memory Query Cache Integration**: Added automatic audio cache invalidation (`audio:{slug}`) in `cache_service.py` upon soundtrack updates and deletions.
- [x] **Secret Edit Key Regeneration & Owner Recovery (`f54d537`)**: Added in-app dual-auth key rotation in `MyUniversesDashboard.jsx` and administrative disaster recovery CLI tool `recover_universe_token.py`.
- [x] **Automated Audio Test Suite**: Added `backend/tests/test_audio.py` verifying catalog retrieval, signature generation, authorization barriers, and soundtrack CRUD lifecycle (13 passed, 2 skipped in 0.62s).
- [x] **Frontend Quality & Build**: 0 ESLint errors/warnings; production Vite build passes cleanly (2.20s).

#### Phase 4.2 Confirmed Manual Acceptance Results
The project owner personally executed and verified all 8 manual browser checks:
1. Opened the Creation Studio.
2. Selected built-in music and previewed it successfully.
3. Uploaded a personal MP3 successfully.
4. Confirmed the uploaded track appeared as selected.
5. Opened the public birthday page.
6. Started playback manually.
7. Tested pause, volume, mute, and progress controls successfully.
8. Confirmed the Interactive Love Letter and Photo Gallery continued working correctly.

**Status: 8/8 PASSED.**

#### Known Limitations & Production-Readiness Requirements
1. **Audio Format Scope**: Platform catalog uses `.m4a` and `.wav`; creator uploads are strictly constrained to `.mp3` format (MIME `audio/mpeg` or `audio/mp3`, max 15MB, max 600 seconds). Future enhancements may add client-side transcoding or broader container support (`.m4a`, `.ogg`).
2. **Cloudinary Resource Management**: Audio files are indexed under Cloudinary's `video` resource type. Bandwidth and storage track against standard Cloudinary account quotas.
3. **Zero-Autoplay Guarantee**: Strict browser autoplay policy compliance is enforced; music will never autoplay without a direct recipient gesture.
4. **Mobile Audio Lifecycle**: On iOS/Android mobile browsers, HTML5 audio playback requires an active tap gesture and may pause when the screen is locked or browser tab is backgrounded.
5. **Cache Architecture**: Server-side `SimpleTTLCache` operates in-memory on the active process. For future multi-instance production deployments (e.g., Render autoscaling), a distributed Redis instance should back `cache_service.py`.

---

### Critical Bugfix: Media Data-Integrity, Strict Isolation & Creation Studio Persistence (Completed ✅)

#### Background & Root-Cause Diagnosis
During live verification of existing universes, creators encountered an unexpected 12th photo card in universes configured with 11 photos. Deleting this phantom card caused the selected soundtrack to vanish upon reload, leading to an unstable flip-flop (12 photos with audio, or 11 photos without audio). Furthermore, reloading `/create` reset the editor wizard to Step 1 because client-side URL scrubbing stripped both the secret fragment and public slug.

**Confirmed Root Causes**:
1. **Polymorphic Table Query Leak**: `UniverseMedia` stores both photos (`media_type="photo"`) and custom audio (`media_type="audio"`). The backend function `get_universe_media_list` queried `UniverseMedia.universe_id == universe_id` without filtering on `media_type`. Consequently, the uploaded MP3 was included in photo listings, appearing as a 12th photo card.
2. **Coupled Deletion Side-Effect**: Deleting the unexpected 12th card invoked `DELETE /api/v1/universes/{slug}/media/{id}`, which deleted the audio row from `UniverseMedia` and set `UniverseSoundtrack.uploaded_media_id = None`.
3. **Studio Reload Context Loss**: The studio scrubbed `/create#edit=TOKEN&slug=SLUG` down to `/create`, leaving no recovery pointer on page refresh.

#### Implementation Summary

- [x] **Commit `47df190` — Session Recovery & Omnipresent Save**:
  - Preserved public slug in URL as `/create?slug=PUBLIC_SLUG` after scrubbing secret token fragment.
  - Kept secret tokens strictly in `sessionStorage` (`alu_edit_token_<slug>`) and transmitted them only via secure `X-Edit-Token` headers.
  - Added tab-scoped recovery pointer `alu_active_edit_slug` in `creatorHistoryService.js`.
  - Persisted wizard step and active tab in component state, restoring exact position on reload.
  - Added omnipresent floating "Save Changes" button accessible from any step or tab.
- [x] **Commit `93231a3` — Safe Cloudinary Replacement & Lifecycle Protection**:
  - Differentiated Cloudinary resource types (`resource_type="image"` for photos, `resource_type="video"` for audio).
  - Implemented transactional safe replacement: new audio assets are verified and saved in Neon PostgreSQL before old assets are deleted from Cloudinary.
  - Authored orphaned media reconciliation script `backend/app/scripts/cleanup_orphaned_media.py`.
  - Authored automated lifecycle test suite `backend/tests/test_media_lifecycle.py` (5/5 tests passed).
- [x] **Commit `91e6c98` — Strict Isolation Between Photos and Audio Across API & UI**:
  - Updated `get_universe_media_list` to enforce `media_type="photo"` by default.
  - Updated `delete_universe_media` to only clear `soundtrack.uploaded_media_id` if `media_type == "audio"`. Photo deletion never clears soundtrack associations.
  - Added type guard in `DELETE` and `PATCH /media/{media_id}`, rejecting non-photo IDs with `HTTP 400 Bad Request`.
  - Enforced client-side filtering in `CreationStudioPage.jsx`, `MediaManager.jsx`, and `MemoryGallery.jsx` (`item.media_type === "photo"`).
  - Authored comprehensive regression suite `backend/tests/test_media_isolation_regression.py` covering Tests A through F (6/6 passed).
- [x] **Live Neon Production Restoration & Manual Verification (`kuheli-birthday-02c7`)**:
  - Target universe: `kuheli-birthday-02c7` (ID: `7c943a08-c4f2-484e-b553-9593b7aa5cc1`).
  - Restored `UniverseMedia` audio row (`828bc575-3999-42de-82f5-4ce17d7e0ac0`) linked to Cloudinary asset `audio_7a1cf4ac_1794773075`.
  - Linked `UniverseSoundtrack` with `title = "Khat Navjot Ahuja 128 Kbps"`, `audio_source = "upload"`, `is_enabled = True`.
  - Verified live API and audio streaming: exactly 11 photos, active soundtrack stream (4,763,554 bytes, `audio/mpeg`).
  - Preserved three older Cloudinary audio assets (`audio_249312c4_1794771926`, `audio_04e3ef60_1794772816`, `audio_034785de_1794776937`) pending separate administrative review.
  - Project owner confirmed manual acceptance in browser: exactly 11 photos present, soundtrack enabled and playing, browser reload preserves editing context and all assets.

---

### Phase 4.3: Countdown Celebration & Interactive Polish (Completed ✅)

#### Implementation Summary
- [x] **Task 1: Birthday Calendar Date & Recipient Timezone Architecture (`629a6e9`)**:
  - Replaced timezone-sensitive timestamp with SQL `DATE` representation for `birthday_date`.
  - Added `recipient_timezone` string storing canonical IANA timezone identifiers (e.g. `Asia/Kolkata`).
  - Executed forward-only Alembic migration `e3d8f1a7b9c2` on Neon PostgreSQL.
  - Updated Pydantic v2 schemas with backward-compatibility for historical ISO strings.
  - Verified preservation of all 8 existing Kuheli universes on Neon PostgreSQL.
- [x] **Task 2: Creation Studio Recipient Timezone UI & Persistence (`e678f16`)**:
  - Built `TimezoneSelect.jsx` and `timezoneUtils.js` with auto-detection via `Intl.DateTimeFormat().resolvedOptions().timeZone`.
  - Searchable dropdown supporting cities, regions, UTC offsets, and popular aliases.
  - Supported persistence across device history (`alu_device_history`) and studio draft state (`alu_studio_draft`).
- [x] **Task 3: Countdown Calculation Engine & Birthday State Correction (`52cc021`)**:
  - Authored pure calculation engine (`frontend/src/utils/countdownEngine.js`) implementing `calculateBirthdayCountdown`.
  - Resolved historical birthday bug (e.g., Feb 10, 1972 on Nov 16, 2026 correctly evaluates as upcoming to Feb 10, 2027).
  - Handles annual recurrence rollover, Feb 29 leap-day rule (March 1 in non-leap years), DST transitions, and visitor-independent calculations.
  - Authored 16 unit tests in `frontend/tests/countdownEngine.test.js`.
- [x] **Task 4: Public Birthday Page: Live Themed Countdown Experience (`158f5c5`)**:
  - Built 3-state recipient countdown in `Countdown.jsx`:
    - **State A (Upcoming)**: 4 themed cards (`DAYS`, `HOURS`, `MINUTES`, `SECONDS`), timezone badge, anticipatory greeting.
    - **State B (Today)**: Joyful celebration card, remaining birthday hours, theme-adaptive `<BirthdayConfetti />` with 7s auto-cleanup, no negative countdown.
    - **State C (Invalid)**: Graceful non-crashing fallback card.
  - Dedicated visual themes across all 4 palettes with luminous starlight digits (`#fdf9ff`) on `midnight-starlight`.
  - Single interval timer lifecycle with `visibilitychange` focus synchronization and polite screen-reader announcements.
- [x] **Milestone Polish & Acceptance: Countdown Digit Transition Refinement (`a6fb09d`)**:
  - Replaced overlapping `mode="popLayout"` with absolute slot containment (`absolute inset-0 flex items-center justify-center`).
  - Fixed-height slot (`h-10 sm:h-14 w-full overflow-hidden select-none`) ensures exiting numbers roll up to `-100%` and entering numbers roll in from `+100%` over 220ms without ghost overlap.
  - Integrated Framer Motion `useReducedMotion()` to safely disable translations when motion reduction is requested.
  - Expanded frontend test suite to 44 automated tests in `countdownUI.test.js` and `countdownEngine.test.js`.
  - Verified zero errors on ESLint, clean production Vite build, and 10/10 backend regression tests passing.

---

### Phase 5: Anonymous Birthday Wishes, Cloud Deployment & Polish

#### Master Scope Revision Notice (Phase 5.0.2)
Per project owner directive in `docs/phase-5/PHASE_5_0_2_FINAL_SCOPE_REVISION.md`, WhatsApp delivery, SMS, contributor phone number collection, OTP authentication, and automated delivery scheduling have been cancelled for this release. The platform remains focused on pure romantic intimacy, creative expression, zero-account simplicity, and anonymous heartfelt community wishes.

---

### Phase 5.1: Anonymous Birthday Wishes Backend Foundation (Completed ✅)

#### Implementation Summary
- [x] **Alembic Forward-Only Migration (`f5a1c8b92d04`)**:
  - Created `birthday_wishes` table on Neon PostgreSQL:
    - Primary key: UUID `id`
    - Foreign key: `universe_id -> universes.id` with `ON DELETE CASCADE`
    - Core fields: `message` (Text, 2-1000 chars), `display_name` (String(100), nullable), `is_anonymous` (Boolean, default False)
    - Moderation fields: `publication_status` (String(30), default `'pending_approval'`), `display_order` (Integer, default 0), `published_at` (DateTime, nullable)
    - Security token: `draft_token_hash` (String(64), nullable)
    - Timestamps: `created_at`, `updated_at` (DateTime with timezone)
    - Indexes: `ix_birthday_wishes_universe_status` on `(universe_id, publication_status)`, `ix_birthday_wishes_created_at` on `created_at`
  - Added `allow_wishes` column to `universes` table (Boolean, nullable=False, default=True, server_default="true").
  - Verified clean upgrade and downgrade on SQLite and applied forward migration to active Neon PostgreSQL head `f5a1c8b92d04`.
- [x] **SQLAlchemy Models (`BirthdayWish`, `Universe`)**:
  - Defined `BirthdayWish` model in `backend/app/models/wishes.py` with relationship to `Universe`.
  - Updated `Universe` model in `backend/app/models/universe.py` with `allow_wishes` column and `wishes = relationship("BirthdayWish", cascade="all, delete-orphan", lazy="selectin")`.
- [x] **Pydantic v2 Schemas (`backend/app/schemas/wishes.py`)**:
  - Request schemas: `WishCreateRequest`, `WishDraftUpdateRequest`, `WishStatusUpdateRequest`, `WishToggleSubmissionsRequest`.
  - Response schemas: `WishCreateResponse`, `WishPublicResponse`, `WishPublicListResponse`, `WishModerationResponse`, `WishModerationListResponse`, `WishModerationStatsResponse`.
  - Comprehensive field validators with HTML/XSS sanitization, message length enforcement (2-1000 characters), whitespace stripping, and anonymous name stripping.
- [x] **Services & Security Guardrails**:
  - `backend/app/services/sanitizer.py`: Zero-dependency HTML/XSS sanitizer completely stripping `<script>` and `<style>` blocks and all HTML tags while preserving genuine unicode text and emojis.
  - `backend/app/services/rate_limiter.py`: Thread-safe in-memory sliding window rate limiter enforcing 10 submissions/minute/IP with standard `Retry-After` header.
- [x] **CRUD Operations (`backend/app/crud/wishes.py`)**:
  - Implemented `create_wish`, `get_wish_by_id`, `get_published_wishes_by_slug`, `get_creator_wishes_by_slug`, `update_wish_moderation_status`, `update_wish_draft`, `delete_wish`, `toggle_universe_wishes`, `get_wish_stats`, `verify_draft_token`.
- [x] **API Endpoints (`backend/app/api/v1/wishes.py`)**:
  - Public & Contributor Endpoints:
    - `POST /api/v1/universes/{slug}/wishes` — Submit wish (named or anonymous, rate-limited, returns draft token)
    - `GET /api/v1/universes/{slug}/wishes` — List approved published wishes with deterministic celestial pseudonyms for anonymous authors
    - `GET /api/v1/universes/{slug}/wishes/{wish_id}` — View single approved wish
    - `PATCH /api/v1/universes/{slug}/wishes/{wish_id}` — Update unapproved draft wish (`X-Wish-Draft-Token`)
    - `DELETE /api/v1/universes/{slug}/wishes/{wish_id}` — Retract/delete unapproved draft wish (`X-Wish-Draft-Token`)
  - Creator Moderation Endpoints:
    - `GET /api/v1/universes/{slug}/creator/wishes` — List all wishes with moderation filters (`X-Edit-Token`)
    - `GET /api/v1/universes/{slug}/creator/wishes/stats` — Wish counts by status (`X-Edit-Token`)
    - `PATCH /api/v1/universes/{slug}/creator/wishes/toggle-submissions` — Toggle community submissions on/off (`X-Edit-Token`)
    - `PATCH /api/v1/universes/{slug}/creator/wishes/{wish_id}` — Approve (`published`), reject, or hide wish (`X-Edit-Token`)
    - `DELETE /api/v1/universes/{slug}/creator/wishes/{wish_id}` — Permanently delete wish (`X-Edit-Token`)
- [x] **Automated Testing & Verification**:
  - `backend/tests/test_wishes.py`: 16 comprehensive test scenarios covering the complete wish lifecycle, privacy leakage prevention, XSS stripping, rate-limiting, moderation, and cascade deletion.
  - Alembic SQLite upgrade/downgrade test passed.
  - 10/10 regression tests passed (`test_timezone_and_date_migration.py`, `test_universes.py`, `test_audio.py`).

---

### Phase 5.2: Birthday Wishes Composer & Contributor Media Uploads (Completed ✅)

#### Implementation Summary
- [x] **Alembic Forward-Only Migration (`a7c4e2d19f8b`)**:
  - Created `wish_media` table on Neon PostgreSQL:
    - Primary key: UUID `id`
    - Foreign key: `wish_id -> birthday_wishes.id` with `ON DELETE CASCADE`
    - Media metadata: `media_type` ('photo' | 'audio'), `url` (Cloudinary HTTPS secure URL), `public_id` (VARCHAR(255)), `duration_seconds` (Integer, nullable, capped at 60s for voice notes), `file_size_bytes` (Integer, max 10MB), `display_order` (Integer, default 0), `created_at` (TIMESTAMPTZ)
    - Indexes: `ix_wish_media_wish_id`, `ix_wish_media_public_id`, `ix_wish_media_wish_order` on `(wish_id, display_order)`
  - Verified clean upgrade and downgrade on SQLite and applied forward migration to active Neon PostgreSQL head `a7c4e2d19f8b`.
- [x] **SQLAlchemy Models (`WishMedia`)**:
  - Defined `WishMedia` model in `backend/app/models/wishes.py` with relationship to `BirthdayWish`.
  - Configured `BirthdayWish.media = relationship("WishMedia", cascade="all, delete-orphan", order_by="WishMedia.display_order", lazy="selectin")`.
  - Strictly separated from `UniverseMedia` to guarantee 100% media isolation.
- [x] **Cloudinary Service for Wish Media (`backend/app/services/wish_media_service.py`)**:
  - Scoped folder hierarchy: `universes/{universe_id}/wishes/{wish_id}/media/`.
  - Authoritative validation: photos (JPEG, PNG, WebP <= 10MB, max 3 photos/wish), audio voice notes (MP3, WebM, M4A, WAV <= 10MB, max 60s duration, max 1 voice note/wish).
  - Cross-universe and cross-wish asset attachment strictly rejected with `PermissionError` (HTTP 403 Forbidden).
  - Safe asset deletion (`delete_wish_media_resource`) and folder cleanup (`delete_wish_folder`).
- [x] **API Endpoints (Category B Wish Media)**:
  - `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/signature`: Generates signed Cloudinary upload authorization (`X-Wish-Draft-Token`).
  - `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/verify`: Verifies asset server-to-server and persists metadata (`X-Wish-Draft-Token`).
  - `DELETE /api/v1/universes/{slug}/wishes/{wish_id}/media/{media_id}`: Deletes attached asset from Cloudinary and database (`X-Wish-Draft-Token`).
  - Deleting a wish draft or creator deleting a wish triggers `delete_wish_folder` to safely purge attached Cloudinary assets.
- [x] **Visitor-Facing Birthday Wish Composer UI (`frontend/src/components/WishComposer.jsx`)**:
  - Accessible, mobile-first modal dialog with romantic backdrop blur and reduced-motion support.
  - Name input with "Wish Anonymously" toggle that cleanly hides the name and prevents any PII leakage.
  - Message textarea (2–1000 characters) with real-time character counter.
  - Live "Write Message" vs "Preview" tabs to view the formatted card before sending.
  - Photo attachment picker (up to 3 photos with thumbnail previews and remove actions).
  - Integrated in-browser voice note recording (`MediaRecorder` API) with live timer, waveform pulse, auto-stop at 60 seconds, and audio playback preview.
  - Audio file upload fallback (MP3, WebM, M4A, WAV <= 10MB).
  - Clear multi-stage upload progress indicator ("Delivering wish...", "Uploading photo...", etc.).
  - Preserves entered text and chosen files on failure for seamless retries.
  - Clear confirmation screen explaining that wishes are pending creator approval before appearing on the public wall.
- [x] **Public Birthday Page Integration (`BirthdayUniversePage.jsx`)**:
  - Added dedicated "Community Birthday Wishes" section inviting visitors to leave a wish.
  - Respects `universe.allow_wishes` setting (shows graceful notice when closed).
- [x] **Automated Testing & Verification**:
  - Backend: 33/33 tests passing (including media signature/verification/cross-universe rejection tests in `test_wishes.py` and 6/6 `test_media_isolation_regression.py`).
  - Frontend: 50/50 unit tests passing (`wishComposer.test.js`, `countdownEngine.test.js`, etc.).
  - ESLint passing with 0 errors and 0 warnings.
  - Production Vite build verified (`npm run build` cleanly compiled in 2.08s).

---

### Phase 5.2.1: Voice Recording Compatibility & Audio File Upload Enhancement (Completed ✅)

#### Implementation Summary
- [x] **MIME Normalization & Browser Compatibility (Issue A)**:
  - Resolved `Unsupported audio format 'audio/webm;codecs=opus'` by adding `normalize_mime_type(mime)` to `wish_media_service.py` and client-side normalization in `WishComposer.jsx`.
  - Normalized all browser MIME types before validation, extracting base MIME types and discarding codec parameter strings (e.g., `audio/webm;codecs=opus` -> `audio/webm`).
  - Expanded whitelist to include `audio/webm`, `video/webm`, `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/m4a`, `audio/wav`, `audio/x-wav`, `audio/wave`, `audio/ogg`, `audio/opus`, `audio/aac`.
  - Cloudinary Admin API verification accepts `mp3`, `webm`, `m4a`, `mp4`, `wav`, `opus`, `ogg`, `aac`.
- [x] **Dual Independent Audio Controls in Composer UI (Issue B)**:
  - Redesigned `WishComposer.jsx` to feature two clearly distinguished, independent options:
    - **Option 1: Record Voice Note**:
      - Microphone recording using `MediaRecorder`.
      - Live timer display (`0:xx / 1:00`) with bouncing soundwave animation bars.
      - Automatic stop at 60 seconds.
      - Audio playback preview with play/pause, duration badge, file size, "Re-record", and "Delete" actions.
    - **Option 2: Upload Audio File**:
      - Dedicated file picker for MP3, M4A, WAV, WebM files.
      - Client-side duration detection using temporary HTML5 `<audio>` element metadata.
      - Friendly client-side rejection if duration > 60s or file size > 10MB before network transmission.
      - Audio preview card displaying filename, detected duration badge, file size, "Replace", and "Delete" actions.
  - Enforced mutual exclusion: maximum of 1 audio item per wish (recording a note clears an uploaded file and vice versa).
- [x] **Authoritative Server Validation**:
  - Validates `file_size_bytes` (1 byte to 10 MB).
  - Validates `duration_seconds` (1 to 60 seconds).
  - Strictly rejects empty recordings (0 bytes or 0 seconds).
  - Strictly rejects duplicate audio attachments per wish (returns HTTP 400 and destroys any orphaned Cloudinary asset).
- [x] **Automated Testing & Verification (14 Scenarios)**:
  - Added `test_phase_5_2_1_audio_compatibility_and_uploads` in `backend/tests/test_wishes.py` covering all 14 specified audio scenarios against the live database.
  - Updated frontend unit tests in `frontend/tests/wishComposer.test.js` (53/53 tests passing).
  - Verified 6/6 tests in `test_media_isolation_regression.py`.
  - ESLint passing with 0 errors and 0 warnings.
  - Frontend production build verified (`npm run build`).

---

### Upcoming Phases
- [ ] **Phase 5.3**: Public Wishes Wall (Grid/feed of approved community wishes on public birthday page)
- [ ] **Phase 5.4**: Creation Studio Wish Moderation Hub & Universe Deletion / Recovery Key Architecture
- [ ] **Phase 5.5**: AI Letter Voiceover & Audio Ducking
- [ ] **Phase 5.6**: Production Deployment, Monitoring & SEO
