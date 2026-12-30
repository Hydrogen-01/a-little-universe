# PHASE 5.3: PUBLIC WISHES WALL — IMPLEMENTATION REPORT & ARCHITECTURE RECORD

**Milestone:** Phase 5.3 — Public Wishes Wall  
**Branch:** `feature/phase-5-3-wishes-wall`  
**Base Commit:** `8183e8d`  
**Status:** COMPLETE & VERIFIED  

---

## 1. Executive Summary

Phase 5.3 introduces the **Public Wishes Wall** to *A Little Universe*, enabling recipients and visitors to view community birthday messages, photo attachments, and spoken voice notes approved by the universe creator. The wall is built with a responsive celestial masonry layout that seamlessly coordinates with all four visual universe themes (`celestial-blush`, `lavender-dream`, `midnight-starlight`, and `golden-hour`).

---

## 2. Key Architecture & Design Decisions

### A. Strict Visibility & Privacy Isolation
- **Approved Only (`publication_status == 'published'`)**: Unapproved (`pending_approval`), rejected (`rejected`), and soft-deleted wishes are strictly excluded from the public response and UI.
- **Deterministic Celestial Pseudonyms**: When `is_anonymous` is `true`, the contributor's name is deterministically mapped by wish UUID to romantic celestial pseudonyms (`"A Kind Soul"`, `"A Star Gazer"`, `"A Cosmic Well-Wisher"`, `"A Dear Friend"`, `"A Guiding Star"`, `"A Gentle Comet"`). Contributor identity is fully protected; zero PII (`phone`, `email`, raw names) is ever exposed.
- **Universe Scoping**: Public wishes queries are strictly scoped to `universe.public_slug`. Wishes from other universes cannot cross-contaminate.

### B. Single-Audio Playback Coordinator
- To prevent acoustic chaos from multiple voice notes playing simultaneously, `WishesWall` implements a global audio coordinator state (`activePlayingAudioId`).
- When a user activates playback on any wish card, any actively playing audio on other cards is automatically paused.
- Supports all whitelisted audio MIME types (`audio/mpeg`, `audio/webm`, `audio/mp4`, `audio/wav`).
- Features a live progress scrubber, animated equalizer waveform bars, honest elapsed and total duration formatting (`M:SS`), and graceful fallback to `"Audio Clip"` if metadata is unresolved.

### C. Photo Gallery & Lightbox Viewer
- Supports 1, 2, or 3 photo attachments per wish card.
- Enforces fixed aspect-ratio placeholders (`aspect-[4/3]` and `aspect-square`) with shimmer skeletons while images load, eliminating Cumulative Layout Shift (CLS).
- Features an accessible, fullscreen photo lightbox with dark backdrop blur (`bg-black/90 backdrop-blur-md`), sequential photo navigation (`ChevronLeft` / `ChevronRight`), boundary wrapping, and full keyboard navigation (`Escape`, `ArrowLeft`, `ArrowRight`).
- Employs Cloudinary dynamic transforms via `getOptimizedCloudinaryUrl` (`f_auto,q_auto,w_800` for cards, `w_1400` for lightbox).
- Gracefully handles broken images with a fallback placeholder.

### D. CSS Columns Masonry Architecture
- Employs lightweight, native CSS columns (`columns-1 sm:columns-2 lg:columns-3 gap-6`) paired with `break-inside-avoid mb-6` on individual cards.
- Adapts dynamically to content height without artificial white space, eliminating the performance overhead of heavy JavaScript-calculated masonry libraries.

### E. Comprehensive UX States
1. **Loading State**: Responsive skeleton cards matching the active theme with animated pulse shimmers for avatars, text, and media.
2. **Empty State**: Friendly celestial illustration and message explaining that no approved wishes have been shared yet, inviting visitors to leave the first wish.
3. **Error State with Retry**: Graceful error alert with a retry button (`handleRetry`), ensuring the core birthday page remains fully functional even if the wishes API is unreachable.
4. **Submissions Paused State**: Clearly indicates when `allow_wishes === false`, while preserving visibility of existing approved wishes.

---

## 3. Files Created & Modified

### Created:
1. `frontend/src/components/WishesWall.jsx`:
   - Main public wall container, `WishCard`, `WishAudioPlayer`, `WishPhotoGallery`, and `WishLightbox`.
2. `frontend/src/utils/wishFormatting.js`:
   - Safe date formatting (`formatWishDate`) and honest audio duration formatting (`formatAudioDuration`).
3. `frontend/tests/wishesWall.test.js`:
   - 7 unit tests covering formatting, privacy, single-audio coordination, lightbox navigation, and UX states.
4. `docs/phase-5/PHASE_5_3_PUBLIC_WISHES_WALL_IMPLEMENTATION.md`:
   - This architecture record and milestone documentation.

### Modified:
1. `frontend/src/pages/BirthdayUniversePage.jsx`:
   - Integrated `WishesWall` into the public birthday page.
   - Connected `WishComposer` modal trigger and wired `onWishSubmitted` refresh lifecycle.
2. `backend/tests/test_wishes.py`:
   - Added `test_phase_5_3_public_wishes_wall_scenarios` verifying privacy filtering, media serialization, universe scoping, submission toggling, and media isolation.

---

## 4. Verification & Test Results

### Backend Pytest Suite:
- `tests/test_wishes.py`: **6/6 passed** (513.47s)
  - `test_wishes_comprehensive_lifecycle`: PASSED
  - `test_wish_media_attachments_and_isolation`: PASSED
  - `test_phase_5_2_1_audio_compatibility_and_uploads`: PASSED
  - `test_authoritative_duration_boundary_checks`: PASSED
  - `test_sqlite_alembic_migration_wishes_upgrade_and_downgrade`: PASSED
  - `test_phase_5_3_public_wishes_wall_scenarios`: PASSED
- `tests/test_media_isolation_regression.py`: **6/6 passed** (579.08s)
  - 100% isolation verified between creator gallery/soundtrack and contributor wish media.

### Frontend Automated Suite:
- `node --test frontend/tests/*.test.js`: **61/61 passed** across all 6 test suites.
- ESLint (`frontend/src`): **0 errors, 0 warnings**.
- Vite Production Build: Built in **2.41s** cleanly.

### Live Production Database Verification:
- Production universe [`kuheli-birthday-02c7`](http://127.0.0.1:8000/api/v1/universes/kuheli-birthday-02c7):
  - Creator Photos: Exactly **11 photos** intact.
  - Creator Soundtrack: `"Khat Navjot Ahuja 128 Kbps"` (`audio_source: "upload"`) configured and intact.
  - Public Wishes Wall: Returns `200 OK`, `total_count: 0`, `allow_wishes: True`.
