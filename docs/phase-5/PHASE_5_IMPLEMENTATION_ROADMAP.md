# A Little Universe — Phase 5 Implementation Roadmap
## Phased Milestone Breakdown, Work Packages, Test Gates & Dependency Graph
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## 1. Final Implementation Dependency Graph

```mermaid
flowchart TD
    P502["Phase 5.0.2: Final Scope Revision<br/>(Documentation Only — Active Milestone)"]
    P51["Phase 5.1: Anonymous Wishes Backend<br/>(Models, Schemas, Migration, CRUD, Tests)"]
    P52["Phase 5.2: Wishes Composer & Media<br/>(Composer Drawer, Photos & Audio Notes)"]
    P53["Phase 5.3: Public Wall & Creator Moderation<br/>(Wall UI, Studio Moderation Hub, Toggle)"]
    P54["Phase 5.4: Recovery Key & Universe Deletion<br/>(Recovery Credential, Lost-Key Cascade Purge)"]
    P55["Phase 5.5: Letter Audio Enhancement<br/>(Personal Voiceover, AI TTS, BGM Ducking, Mute Fix)"]
    P56["Phase 5.6: Regression & Production Readiness<br/>(Security, A11y, Performance, E2E Tests)"]
    P57["Phase 5.7: Production Deployment<br/>(Vercel, Render, Neon, Cloudinary Live Release)"]

    P502 --> P51
    P51 --> P52
    P51 --> P53
    P52 --> P53
    P53 --> P54
    P54 --> P55
    P55 --> P56
    P56 --> P57
```

---

## 2. Milestone Work Packages & Specifications

### Phase 5.0.2: Final Scope Revision (Current Task)
- **Objective**: Formally update all Phase 5 architecture documents to reflect the approved product scope, eliminate cancelled WhatsApp/SMS/OTP/phone infrastructure, specify the lost-key recovery/deletion design, evaluate AI narration TTS options, and define the master pre-deployment roadmap.
- **Type**: Documentation only. Zero application code or database changes.

---

### Phase 5.1: Anonymous Birthday Wishes Backend
- **Objective**: Establish the core relational data models, Pydantic schemas, forward-only migration, and REST API routes for anonymous and named birthday wish submissions and retrieval.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `birthday_wishes` table and adding `allow_wishes` boolean to `universes`.
  - Pydantic v2 schemas: `WishCreate`, `WishResponse`, `WishDraftUpdate`, `WishModerationUpdate`.
  - CRUD operations: `create_wish`, `get_wish_by_id`, `update_wish_draft`, `delete_wish_draft`, `get_published_wishes_by_slug`, `get_creator_wishes_by_slug`.
  - Category A REST API routes (5 routes):
    - `GET /api/v1/universes/{slug}/wishes` (Public approved wall)
    - `POST /api/v1/universes/{slug}/wishes` (Submit wish, returns `draft_token`)
    - `GET /api/v1/universes/{slug}/wishes/{wish_id}` (Get single wish)
    - `PATCH /api/v1/universes/{slug}/wishes/{wish_id}` (Update wish draft)
    - `DELETE /api/v1/universes/{slug}/wishes/{wish_id}` (Delete wish draft)
  - Input sanitization via Bleach (HTML/scripts stripped, 2-1000 characters).
  - Rate limiting via SlowAPI (5 draft submissions/hour per IP).
- **Files Created/Modified**:
  - `backend/alembic/versions/xxxx_create_birthday_wishes_table.py`
  - `backend/app/models/wishes.py`
  - `backend/app/schemas/wishes.py`
  - `backend/app/crud/wishes.py`
  - `backend/app/api/v1/wishes.py`
- **Testing Requirements**:
  - Unit tests for validation, XSS sanitization, and character boundaries.
  - Integration tests verifying `pending_approval` wishes never appear on the public wall.
- **Rollback Strategy**: Revert migration via `alembic downgrade -1`.

---

### Phase 5.2: Birthday Wishes Composer & Media Attachments
- **Objective**: Implement client-side wish composer drawer and direct-to-Cloudinary media upload flow for photos and voice recordings.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `wish_media` table.
  - Category B REST API routes (3 routes):
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/signature`
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/verify`
    - `DELETE /api/v1/universes/{slug}/wishes/{wish_id}/media/{media_id}`
  - Cloudinary folder partitioning: `universes/{slug}/wishes/{wish_id}/media/`.
  - React Wish Composer modal:
    - Text message input with live character counter.
    - Named vs Anonymous submission toggle.
    - In-browser microphone voice recorder hook (`useVoiceRecorder`) with 60-second timer and audio preview.
    - Photo selector (max 3 photos, 5 MB limit each).
- **Testing Requirements**:
  - Verify creator's 11-photo gallery count and custom soundtrack remain strictly unaffected.
  - Verify Cloudinary asset cleanup when a media item is deleted.

---

### Phase 5.3: Public Wishes Wall & Creator Moderation Hub
- **Objective**: Build the recipient-facing public wishes wall and the creator-facing moderation dashboard.
- **Scope & Deliverables**:
  - Category C REST API routes (5 routes):
    - `GET /api/v1/universes/{slug}/creator/wishes` (Moderation list)
    - `PATCH /api/v1/universes/{slug}/creator/wishes/{wish_id}` (Approve, reject, hide)
    - `DELETE /api/v1/universes/{slug}/creator/wishes/{wish_id}` (Permanent delete)
    - `PATCH /api/v1/universes/{slug}/creator/wishes/toggle-submissions` (Enable/disable submissions)
    - `GET /api/v1/universes/{slug}/creator/wishes/stats` (Queue count summary)
  - Public frontend component: `WishesWall.jsx` matching the 4 existing universe themes.
  - Moderation Hub in Creation Studio: pending approval queue, approve/reject buttons, audio preview player, submission toggle.
- **Testing Requirements**:
  - Verify unapproved wishes never appear on the public wall.
  - Verify disabled submissions prevent new wish drafts.
  - Responsive visual testing across mobile and desktop.

---

### Phase 5.4: Secret Edit Key Recovery & Universe Deletion
- **Objective**: Implement permanent universe deletion and secure recovery credentials for lost-key scenarios.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `universe_recovery_credentials` table.
  - Universe Creation Update: Generate 256-bit `recovery_key` alongside Secret Edit Key; store only `SHA256(recovery_key)`.
  - Category D REST API routes (3 routes):
    - `DELETE /api/v1/universes/{slug}` (Authenticated deletion with Secret Edit Key)
    - `POST /api/v1/universes/{slug}/recover-token` (Regenerate edit key with Recovery Key)
    - `POST /api/v1/universes/{slug}/recover-delete` (Permanent deletion with Recovery Key)
  - Coordinated Cascade Purge:
    - Deletes Cloudinary folder `universes/{slug}/` (curated photos + soundtrack + letter audio).
    - Deletes Cloudinary folder `universes/{slug}/wishes/` (all community photos + voice notes).
    - Transactionally deletes database records across all tables.
  - Frontend Recovery Modal: allows creator to paste their Recovery Key to restore editing rights or delete their universe.
- **Testing Requirements**:
  - Verify that knowing a public slug alone returns HTTP 401/403 and CANNOT delete a universe.
  - Verify that deletion purges all Cloudinary assets and database records.
  - Verify that deleted universes return HTTP 404.

---

### Phase 5.5: Interactive Letter Audio Enhancement
- **Objective**: Fix letter mute/unmute control, support personal creator voiceovers, integrate AI narration fallback with caching, and implement background music ducking.
- **Scope & Deliverables**:
  - Forward-only Alembic migration adding `has_personal_voiceover`, `letter_voiceover_url`, `letter_narration_cached_url`, `letter_narration_hash` to `universes`.
  - Category E REST API routes (4 routes):
    - `POST /api/v1/universes/{slug}/letter-voiceover/signature`
    - `POST /api/v1/universes/{slug}/letter-voiceover/verify`
    - `DELETE /api/v1/universes/{slug}/letter-voiceover`
    - `GET /api/v1/universes/{slug}/letter-narration` (Cached Google Cloud TTS `en-IN` audio)
  - Audio Experience Controller (`AudioExperienceController.jsx`):
    - Unified Mute/Unmute toggle: truly mutes and restores both BGM and letter narration.
    - Background Music Ducking: BGM smoothly ducks from 70% to 20% while letter narration plays, and smoothly restores to 70% when narration pauses or ends.
    - Personal Voiceover Support: Creator can record or upload MP3 in Creation Studio.
    - AI Narration Fallback: If no personal voiceover is present, letter fetches cached AI narration.
    - Graceful Degradation: If AI TTS fails, letter opens and reads as text with zero errors.
- **Testing Requirements**:
  - Test audio ducking volume transitions.
  - Test mute/unmute during BGM, voiceover, and AI narration.
  - Test that letter text changes invalidate cached TTS and trigger re-generation.

---

### Phase 5.6: Complete Regression & Production Readiness
- **Objective**: Comprehensive end-to-end regression testing, accessibility audits, security validation, and deployment asset optimization.
- **Scope & Deliverables**:
  - End-to-end browser testing across all 4 themes.
  - Accessibility audit (WCAG 2.1 AA keyboard navigation, contrast, ARIA labels).
  - Security review: verify zero credentials in client bundle, verify CORS rules, verify rate limits.
  - Frontend production build verification (`npm run build`).
  - Backend test suite execution (`pytest`).

---

### Phase 5.7: Production Deployment
- **Objective**: Execute live production deployment of *A Little Universe*.
- **Scope & Deliverables**:
  - Frontend deployment on Vercel with custom domain configuration.
  - Backend deployment on Render with production environment variables.
  - Neon PostgreSQL connection string verification.
  - Cloudinary production asset delivery verification.
  - Live smoke testing of full user journey (Creation -> Sharing -> Countdown -> Letter & Audio -> Wishes & Moderation).

---
*End of Phase 5 Master Implementation Roadmap*
