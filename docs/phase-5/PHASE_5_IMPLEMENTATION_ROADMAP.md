# A Little Universe — Phase 5 Implementation Roadmap
## Phased Milestone Breakdown, Work Packages, Test Gates & Dependency Graph

---

## 1. Implementation Dependency Graph

The Phase 5 roadmap is broken down into seven structured, test-gated milestones. Each milestone delivers an independently testable increment without breaking existing functionality or modifying production data prematurely.

```mermaid
flowchart TD
    M50["Phase 5.0: Architecture & Technical Audit<br/>(Current - Documentation Only)"] --> M51["Phase 5.1: Birthday Wishes Backend<br/>(Models, Schemas, Endpoints & Tests)"]
    
    M51 --> M52["Phase 5.2: Wish Composer & Media<br/>(Composer UI, Cloudinary Uploads & Voice Notes)"]
    M51 --> M54["Phase 5.4: Phone Verification & Contacts<br/>(OTP Dispatch, Encryption & DPDP Compliance)"]

    M52 --> M53["Phase 5.3: Public Wall & Moderation<br/>(Universe of Wishes Wall & Studio Moderation Tab)"]
    M54 --> M53

    M53 --> M55["Phase 5.5: WhatsApp Infrastructure<br/>(Meta Cloud API Provider & Template Setup)"]
    M54 --> M55

    M55 --> M56["Phase 5.6: Scheduled Birthday Delivery<br/>(Redis + ARQ Worker, Timezone Scheduler, Webhooks)"]

    M56 --> M57["Phase 5.7: Integration & Release<br/>(E2E Testing, Security Audit & Cloud Deploy)"]
```

---

## 2. Milestone Work Packages & Specifications

### Phase 5.1: Collaborative Birthday Wishes Backend Foundation
- **Objective**: Establish the core relational data models, Pydantic schemas, CRUD services, and REST API routes for draft submission and public viewing.
- **Scope & Deliverables**:
  - Alembic forward-only migration: create `birthday_wishes` table.
  - Pydantic v2 schemas: `WishCreate`, `WishPublicResponse`, `WishModerationResponse`.
  - CRUD layer: `create_wish`, `get_published_wishes_by_slug`, `get_creator_wishes`.
  - Fast-API router: `GET /universes/{slug}/wishes` and `POST /universes/{slug}/wishes`.
  - Text sanitization engine (stripping XSS/HTML, enforcing 2-1000 char limits).
  - Rate-limiting rules (max 5 wishes/hour per IP).
- **Dependencies**: Baseline `ce18848`.
- **Files Created/Modified**:
  - `backend/alembic/versions/xxxx_add_birthday_wishes_table.py`
  - `backend/app/models/wishes.py`
  - `backend/app/schemas/wishes.py`
  - `backend/app/crud/wishes.py`
  - `backend/app/api/v1/wishes.py`
- **Testing Requirements**:
  - Automated unit tests for wish validation, length boundaries, and XSS sanitization.
  - Integration tests verifying `published` wishes return while `pending_approval` wishes are hidden.
  - Zero-PII serialization tests verifying phone numbers never leak in responses.
- **Rollback Strategy**: Revert migration via `alembic downgrade -1`.

---

### Phase 5.2: Wish Composer & Media Attachments (Photos & Audio)
- **Objective**: Enable well-wishers to attach photos and voice notes directly through Cloudinary signed uploads.
- **Scope & Deliverables**:
  - Alembic forward-only migration: create `wish_media` table.
  - Extend `cloudinary_service.py` with scoped folder generation: `universes/{id}/wishes/{wish_id}/media/`.
  - Endpoints: `POST /wishes/{id}/media/signature`, `POST /wishes/{id}/media/verify`, `DELETE /wishes/{id}/media/{id}`.
  - Frontend `WishComposer.jsx`: Responsive drawer/modal with text area, identity toggle (Named vs Anonymous), photo preview grid, and browser audio recorder.
  - Client-side MediaRecorder API integration for live voice note recording (MP3/WAV/WebM, max 180s).
- **Dependencies**: Phase 5.1 completed.
- **Strict Invariant**: Enforce strict separation between `wish_media` and `universe_media`. Contributor uploads must **never** increment or pollute creator's 11-photo gallery.
- **Testing Requirements**:
  - Cloudinary signature verification tests.
  - MIME-type whitelist validation tests (JPEG, PNG, WebP, MP3).
  - Cross-universe media isolation tests.
- **Rollback Strategy**: Revert `wish_media` migration and remove composer component.

---

### Phase 5.3: Public Wishes Wall & Creator Moderation Hub
- **Objective**: Deliver the visual recipient-facing wishes experience across all four themes and empower creators to curate incoming wishes.
- **Scope & Deliverables**:
  - Frontend `UniverseOfWishes.jsx`: Responsive, paginated Masonry/grid wall with custom audio playback bars, photo lightboxes, and theme-adaptive styling.
  - Empty, loading, and error state components with romantic celestial animations.
  - Creation Studio & Dashboard Moderation Tab: Review queue with single-click `Approve`, `Hide`, `Reject`, and `Delete` actions.
  - Creator wish policy settings: Toggle between `Manual Approval` (default) and `Auto-Publish Verified`.
  - Content reporting modal (`POST /wishes/{id}/report`).
- **Dependencies**: Phase 5.1 & Phase 5.2 completed.
- **Testing Requirements**:
  - Four-theme visual regression tests (`celestial-blush`, `lavender-dream`, `rose-quartz`, `midnight-starlight`).
  - Accessibility audit (WCAG 2.1 AA keyboard focus in modal, ARIA audio labels).
  - Creator moderation permission tests (verifying invalid edit token returns 403).
- **Rollback Strategy**: Hide wishes wall behind feature toggle `wishes_enabled = false`.

---

### Phase 5.4: Contributor Phone Verification & Contact Management
- **Objective**: Enforce phone number verification to stop spam, protect contributor privacy, and satisfy India DPDP Act 2023 compliance.
- **Scope & Deliverables**:
  - Alembic migration: create `contributor_contacts` and `notification_consents`.
  - Cryptographic layer: AES-256-GCM encryption at rest + HMAC-SHA256 blind indexing.
  - Verification service: Generate 6-digit random OTP, salt/hash storage with 5m TTL, 3-attempt lockout.
  - Endpoints: `POST /wishes/{id}/verify-phone` and `POST /wishes/{id}/resend-otp`.
  - Rate limiting: Max 1 OTP / 60 seconds per phone, max 5 OTPs / 24h per IP.
  - Affirmative consent audit logging in `notification_consents`.
- **Dependencies**: Phase 5.1 completed.
- **Testing Requirements**:
  - Cryptographic encryption/decryption roundtrip tests.
  - Blind index deterministic lookup tests.
  - OTP expiration, retry limit, and lockout tests.
- **Rollback Strategy**: Disable verification requirement via configuration flag.

---

### Phase 5.5: WhatsApp Messaging Infrastructure (Meta Cloud API)
- **Objective**: Connect the backend to Meta WhatsApp Business Cloud API with abstract provider interfaces.
- **Scope & Deliverables**:
  - Abstract `NotificationProvider` and `VerificationProvider` base classes.
  - Implementation: `MetaWhatsAppProvider` using HTTPX async client.
  - Submission and registration of pre-approved Meta message templates:
    - `birthday_celebration_invitation` (Utility)
    - `contributor_verification_code` (Authentication)
  - Webhook endpoint: `GET /api/v1/webhooks/whatsapp` (Hub verification challenge) and `POST /api/v1/webhooks/whatsapp` (Delivery receipts).
  - Webhook signature security: `X-Hub-Signature-256` HMAC validation.
  - Creation Studio *"Automated Delivery"* UI tab: Recipient phone input, legal affirmative consent checkbox, delivery time preview.
- **Dependencies**: Phase 5.4 completed; Meta Developer Account approved.
- **Testing Requirements**:
  - Webhook signature validation tests (rejecting forged payloads).
  - Mock provider unit tests for template generation and error handling.
- **Rollback Strategy**: Switch provider to `MockNotificationProvider` in config.

---

### Phase 5.6: Scheduled Birthday Midnight Delivery & ARQ Worker
- **Objective**: Automate the exact midnight delivery of the birthday greeting in the recipient's home timezone.
- **Scope & Deliverables**:
  - Alembic migration: create `notification_jobs` and `notification_delivery_logs`.
  - Background worker setup: Redis broker + ARQ Python async worker.
  - Timezone calculation engine: Schedule delivery for `00:00:00` in `recipient_timezone` (incorporating Feb 29 and DST rules).
  - At-most-once delivery guarantee: PostgreSQL row-level locks (`SELECT FOR UPDATE`) and UUID `idempotency_key`.
  - Worker dispatch task: `send_birthday_notification(job_id)`.
  - Retry & exponential backoff engine (up to 5 attempts for temporary 5xx errors).
  - Status reconciliation: Webhooks updating job status to `delivered` or `read`.
- **Dependencies**: Phase 5.5 completed.
- **Testing Requirements**:
  - Worker crash and restart simulation (verifying zero duplicate sends).
  - Multi-instance concurrency tests with simultaneous simulated deliveries.
  - Timezone rollover tests across international date boundaries.
- **Rollback Strategy**: Stop ARQ worker process; mark pending jobs as `cancelled`.

---

### Phase 5.7: Integration, Security Hardening & Production Release
- **Objective**: Conduct comprehensive cross-browser acceptance testing, security penetration audits, and production deployment.
- **Scope & Deliverables**:
  - End-to-end integration tests connecting composer, moderation, and public wall.
  - Full mobile responsive QA across iOS Safari, Android Chrome, and Desktop browsers.
  - Performance benchmarking under simulated load (500 wishes per universe).
  - Deployment configuration for Render web service, Render background worker, and Upstash Redis.
  - Documentation update across `PROJECT_CONTEXT.md`, `ARCHITECTURE.md`, and `DEVELOPMENT_ROADMAP.md`.
  - Official Phase 5 release tag.
- **Dependencies**: All preceding milestones (5.1 through 5.6) verified and signed off.

---

## 3. Milestone Risk Register & Mitigation Strategy

| Risk ID | Identified Risk | Impact | Likelihood | Mitigation Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **R-1** | Meta rejects `birthday_celebration_invitation` template under Utility category. | High | Medium | Follow strict Meta Utility guidelines: omit marketing language; include creator attribution; utilize standard invitation phrasing. |
| **R-2** | SMS/WhatsApp OTP costs escalate due to automated bot traffic. | High | Low | Cloudflare Turnstile CAPTCHA on composer; strict per-IP rate limits; block burner VOIP number ranges. |
| **R-3** | Worker crash during midnight dispatch leads to delayed or missed greetings. | High | Low | PostgreSQL-backed dual-write scheduler: periodic cron task automatically picks up and retries overdue scheduled jobs. |
| **R-4** | Anonymous contributor identity accidentally exposed in client bundle. | Critical | Low | Zero-PII Pydantic response models; strict automated regression tests asserting phone/name keys are absent from JSON. |
| **R-5** | Large image/audio uploads cause network timeouts or high bills. | Medium | Medium | Direct client-to-Cloudinary signed uploads; client-side downscaling; strict file size caps (10 MB photo, 15 MB audio). |
