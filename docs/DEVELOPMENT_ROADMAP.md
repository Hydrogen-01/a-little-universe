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
    P421 --> P43["Phase 4.3: Countdown Celebration & Interactive Polish (Next)"]
    P43 --> P5["Phase 5: Cloud Deployment & QA"]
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

### Phase 4.3: Countdown Celebration & Interactive Polish (Planned — Ready to Resume ✅)
> [!NOTE]
> Critical media data-integrity, photo/audio isolation, and editor reload persistence have been fully resolved, tested, and verified in production. Phase 4.3 is now unblocked and ready for implementation.

#### Approved Product Decisions (Task 1: Countdown Engine)
1. **Decision A — Stored Recipient Timezone (Option 3)**:
   - Add a `recipient_timezone` field to the `Universe` model storing canonical IANA timezone identifiers (e.g. `Asia/Kolkata`, `America/New_York`, `UTC`).
   - Add explicit timezone picker to Creation Studio Step 2, defaulting intelligently to the creator's detected local timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`).
   - Preserve existing universes via a forward-only database migration assigning a documented fallback timezone (`UTC` or detected region based on historical data audit).
   - Recipient public countdown evaluates against the recipient's timezone so that midnight strikes accurately in their local world, displaying the timezone badge clearly on the public page.
2. **Decision B — Passed Birthday Annual Recurrence (Option 1)**:
   - If the birthday has already passed in the current calendar year, the countdown engine automatically computes the next annual birthday date and counts down to it, displaying the upcoming target date.
3. **Decision C — February 29 Leap Day Observance (Option 1)**:
   - In non-leap years, February 29 birthdays are celebrated on March 1 (the astronomical day immediately following February 28).

#### Phase 4.3 Task Breakdown
- [ ] **Task 1: Birthday Countdown Engine**:
  - [ ] Forward-only Alembic migration adding `recipient_timezone` to `universes`.
  - [ ] Backend schema updates in `UniverseBase`, `UniverseCreate`, `UniverseUpdate`, `UniverseResponse`.
  - [ ] Creation Studio Step 2 timezone selection with creator-local prefill.
  - [ ] Real-time `countdownEngine.js` with IANA timezone calculations, annual recurrence rollover, and Feb 29 -> March 1 logic.
  - [ ] Theme-aware `countdown` tokens across all 4 themes in `themes.js`.
  - [ ] Accessible, reduced-motion-friendly `Countdown.jsx` component.
  - [ ] Comprehensive unit tests for timezone arithmetic, leap years, and annual rollovers.
- [ ] **Task 2: Live Countdown Zero-Hour Celebration Mode**:
  - [ ] Zero-hour midnight transition detection.
  - [ ] Midnight celestial celebration mode, fireworks, and confetti bursts.
- [ ] **Task 3: Interactive Polish & Photo Memory Constellation**:
  - [ ] Interactive wishes / love notes guestbook (optional creator toggle).
  - [ ] Photo memory constellation enhancement.

---

### Phase 5: Cloud Deployment, Monitoring & SEO
- [ ] Deploy frontend to Vercel with custom domain and OpenGraph previews.
- [ ] Deploy backend to Render with Uvicorn production worker pool.
- [ ] Configure Supabase production connection pooling (PgBouncer).
- [ ] End-to-end security audit and rate-limiting on creation endpoints.
- [ ] Final visual regression and cross-device QA testing.
