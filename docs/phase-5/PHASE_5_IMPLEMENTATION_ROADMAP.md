# A Little Universe — Phase 5 Implementation Roadmap
## Phased Milestone Breakdown, Work Packages, Test Gates & Dependency Graph
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. Implementation Dependency Graph

```mermaid
flowchart TD
    P51["Phase 5.1: Wishes Backend Foundation<br/>(Drafts, Wishes Table, 6 Cat-A Endpoints)"]
    P52["Phase 5.2: Wish Composer & Media Attachments<br/>(Photo/Audio Uploads, 3 Cat-C Endpoints)"]
    P53["Phase 5.3: Public Wall & Moderation Hub<br/>(Public UI, Moderation, 4 Cat-D Endpoints)"]
    P54["Phase 5.4: Phone Verification & Keyed HMAC OTP<br/>(Encryption, 2 Cat-B Endpoints)"]
    P55["Phase 5.5: WhatsApp Messaging Infrastructure<br/>(Meta Cloud API v21.0, 5 Cat-E/F Endpoints)"]
    P56["Phase 5.6: Midnight Delivery Engine & Worker<br/>(ARQ + Redis, Webhook Reconciliation)"]
    P57["Phase 5.7: Hardening, DPDP Audit & Release<br/>(End-to-End Acceptance Tests)"]

    P51 --> P52
    P51 --> P53
    P51 --> P54
    P52 --> P53
    P54 --> P53
    P54 --> P55
    P55 --> P56
    P53 --> P57
    P56 --> P57
```

---

## 2. Milestone Work Packages & Specifications

### Phase 5.1: Collaborative Birthday Wishes Backend Foundation
- **Objective**: Establish the core relational data models, Pydantic schemas, CRUD services, and REST API routes for draft submission, draft editing, and public wall queries.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `birthday_wishes` table.
  - Pydantic v2 schemas: `WishCreate`, `WishDraftResponse`, `WishUpdate`, `WishPublicResponse`, `WishModerationResponse`.
  - CRUD operations: `create_wish_draft`, `get_wish_by_id`, `update_wish_draft`, `delete_wish_draft`, `publish_wish`, `get_published_wishes_by_slug`.
  - Reconciled Category A API Endpoints (6 routes):
    - `GET /api/v1/universes/{slug}/wishes`
    - `POST /api/v1/universes/{slug}/wishes`
    - `GET /api/v1/universes/{slug}/wishes/{wish_id}`
    - `PATCH /api/v1/universes/{slug}/wishes/{wish_id}`
    - `DELETE /api/v1/universes/{slug}/wishes/{wish_id}`
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/publish`
  - Scoped UUIDv4 `draft_token` generation and authorization middleware (`X-Wish-Draft-Token`).
  - Input sanitization via Bleach and SlowAPI rate limiting (5 draft submissions/hour per IP).
- **Dependencies**: Baseline `b1c8768`.
- **Files Created/Modified**:
  - `backend/alembic/versions/xxxx_add_birthday_wishes_table.py`
  - `backend/app/models/wishes.py`
  - `backend/app/schemas/wishes.py`
  - `backend/app/crud/wishes.py`
  - `backend/app/api/v1/wishes.py`
- **Testing Requirements**:
  - Unit tests for validation (2-1000 chars) and HTML/XSS sanitization.
  - Zero-PII serialization tests verifying phone numbers never leak in responses.
- **Rollback Strategy**: Revert migration via `alembic downgrade -1`.

---

### Phase 5.2: Wish Composer & Media Attachments (Photos & Audio)
- **Objective**: Implement client-side wish composer modal and direct-to-Cloudinary media upload flow for photos and voice recordings.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `wish_media` table.
  - Reconciled Category C API Endpoints (3 routes):
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/signature`
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/verify`
    - `DELETE /api/v1/universes/{slug}/wishes/{wish_id}/media/{media_id}`
  - Cloudinary folder partitioning: `universes/{slug}/wishes/{wish_id}/media/`.
  - Client-side microphone recording hook (`useVoiceRecorder`) with visual waveform and timer.
  - Photo attachment selector (max 3 images, 5 MB limit per photo).
- **Dependencies**: Phase 5.1.
- **Testing Requirements**:
  - Verify creator's 11-photo gallery count and custom soundtrack remain strictly unaffected.
  - Verify Cloudinary asset cleanup when a media item is deleted.

---

### Phase 5.3: Public Wishes Wall & Creator Moderation Hub
- **Objective**: Build the recipient-facing public wishes wall and the creator-facing moderation dashboard.
- **Scope & Deliverables**:
  - Reconciled Category D API Endpoints (4 routes):
    - `GET /api/v1/universes/{slug}/creator/wishes`
    - `PATCH /api/v1/universes/{slug}/creator/wishes/{wish_id}`
    - `DELETE /api/v1/universes/{slug}/creator/wishes/{wish_id}`
    - `GET /api/v1/universes/{slug}/creator/wishes/stats`
  - Public frontend component: `WishesWall.jsx` with masonry/grid layout matching the 4 existing universe themes.
  - Moderation Hub in Creation Studio: pending approval queue, approve/reject buttons, audio preview player.
  - 100% redaction of anonymous contributor phone numbers in creator views.
- **Dependencies**: Phase 5.1, Phase 5.2.
- **Testing Requirements**:
  - Verify unapproved wishes never appear on the public wall.
  - Responsive visual testing across mobile and desktop.

---

### Phase 5.4: Contributor Phone Verification & Contact Management
- **Objective**: Implement secure contributor phone number collection and Keyed HMAC OTP verification.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `contributor_contacts` table.
  - Reconciled Category B API Endpoints (2 routes):
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/request-otp`
    - `POST /api/v1/universes/{slug}/wishes/{wish_id}/verify-otp`
  - Dual-key cryptography: AES-256-GCM encryption + HMAC-SHA256 blind indexing.
  - Keyed HMAC-SHA256 OTP storage (`HMAC-SHA256(otp + salt, OTP_SECRET_KEY)`) with per-record 16-byte random salt.
  - Security constraints: 5-minute TTL, max 3 attempts before 60-minute lockout, immediate code invalidation on success.
  - Rate limiting: Max 1 OTP/60s per phone, max 5 OTPs/24h per IP. Zero OTP values in logs.
- **Dependencies**: Phase 5.1.
- **Testing Requirements**:
  - Test rate limiting, 3-attempt lockout, replay attack prevention, and cryptographic blind index lookup.

---

### Phase 5.5: WhatsApp Messaging Infrastructure (Meta Cloud API)
- **Objective**: Build direct integration with Meta WhatsApp Business Cloud API (Graph API v21.0), webhook receiver, and consent management.
- **Scope & Deliverables**:
  - Forward-only Alembic migration creating `recipient_notification_settings`, `notification_consents`, `notification_jobs`, and `notification_delivery_logs`.
  - Reconciled Category E API Endpoints (3 routes):
    - `GET /api/v1/universes/{slug}/notification-settings`
    - `POST /api/v1/universes/{slug}/notification-settings`
    - `DELETE /api/v1/universes/{slug}/notification-settings`
  - Reconciled Category F Webhook Endpoints (2 routes):
    - `GET /api/v1/webhooks/whatsapp` (Hub challenge)
    - `POST /api/v1/webhooks/whatsapp` (Status callbacks and `STOP` opt-out handler)
  - Signature verification middleware (`X-Hub-Signature-256`).
- **Dependencies**: Phase 5.4.
- **Testing Requirements**:
  - Mocked webhook tests for status updates (`sent`, `delivered`, `failed`).
  - Opt-out tests verifying `STOP` keyword cancels scheduled jobs and marks `opt_out = true`.

---

### Phase 5.6: Scheduled Birthday Midnight Delivery & ARQ Worker
- **Objective**: Implement durable background job scheduler and asynchronous ARQ worker.
- **Scope & Deliverables**:
  - ARQ background worker implementation in Python (`backend/app/worker.py`).
  - Recipient timezone midnight arithmetic utilizing `countdownEngine.js` rules.
  - Defensively Monitored At-Most-Once Delivery engine:
    - Row-level lock acquisition (`SELECT FOR UPDATE WHERE status='scheduled'`).
    - Worker transition to `processing`.
    - Handling of `ambiguous_timeout` status if worker crashes.
    - Webhook reconciliation matching `wamid` / recipient to resolve orphaned jobs without duplicate dispatch.
- **Dependencies**: Phase 5.5.
- **Testing Requirements**:
  - Simulate worker crash after Meta API dispatch; verify that webhook reconciliation safely completes job without re-dispatch.

---

### Phase 5.7: Integration, Security Hardening & Production Release
- **Objective**: Final security audit, load testing, WCAG 2.1 AA accessibility audit, and production deployment.
- **Scope & Deliverables**:
  - Comprehensive end-to-end testing across all 20 API endpoints.
  - Verification of zero PII leaks across all public and creator endpoints.
  - Full documentation update across `docs/` and production release tag.
- **Dependencies**: Phases 5.1 through 5.6.

---
*End of Phase 5 Implementation Roadmap*
