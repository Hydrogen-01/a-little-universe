# A Little Universe — Phase 5 Architecture Decision Records (ADR)
## Technical Decisions, Alternatives Evaluated & Architectural Invariants

---

## ADR Index

| ADR ID | Title | Status | Category | Date |
| :--- | :--- | :--- | :--- | :--- |
| **ADR-001** | Dedicated `wish_media` Table for Strict Media Isolation | **Approved** | Database Architecture | 2026-11-16 |
| **ADR-002** | Dual-Key Cryptography (AES-256-GCM + HMAC Blind Index) for Phone Numbers | **Approved** | Security & Privacy | 2026-11-16 |
| **ADR-003** | Structural Separation of Public vs Private Contributor Identity | **Approved** | Privacy & API Design | 2026-11-16 |
| **ADR-004** | Direct Meta WhatsApp Business Cloud API with Twilio Dev Fallback | **Approved** | External Integration | 2026-11-16 |
| **ADR-005** | PostgreSQL-Backed Redis + ARQ Background Worker Pattern | **Approved** | Background Processing | 2026-11-16 |
| **ADR-006** | Direct Client-to-Cloudinary Signed Uploads for Contributor Attachments | **Approved** | Storage & Performance | 2026-11-16 |
| **ADR-007** | OTP Phone Verification Prior to Wish Moderation & Publication | **Approved** | Abuse Prevention | 2026-11-16 |
| **ADR-008** | Default Manual Creator Moderation Policy for Wishes Wall | **Approved** | Product & Safety | 2026-11-16 |
| **ADR-009** | Affirmative Legal Recipient Consent Requirement for Automated WhatsApp | **Approved** | Legal & Compliance | 2026-11-16 |
| **ADR-010** | Gradual Subsystem Modularity over Monolithic Restructuring | **Approved** | Codebase Organization | 2026-11-16 |

---

## Detailed Architecture Decision Records

### ADR-001: Dedicated `wish_media` Table for Strict Media Isolation

#### Context & Problem Statement
In Phase 4.2.1, the project experienced a severe data-integrity defect: because `universe_media` was used polymorphically for both photos and audio soundtracks without query-level isolation, an uploaded MP3 was miscounted as a 12th photo. Deleting the phantom photo severed the soundtrack foreign key.

With Phase 5 introducing community-submitted photos and voice notes, sharing `universe_media` for contributor uploads risks catastrophic contamination of the creator's curated 11-photo gallery.

#### Decision
Create a completely separate table, **`wish_media`**, dedicated exclusively to contributor attachments.
- `universe_media` remains restricted to creator photos (max 11) and soundtracks.
- `wish_media` links strictly to `birthday_wishes.id` via foreign key with `ON DELETE CASCADE`.
- Cloudinary storage paths are partitioned: `universes/{id}/wishes/{wish_id}/media/`.

#### Alternatives Considered
1. *Polymorphic `universe_media` with an additional `wish_id` column*: Rejected. Increases query complexity, risks `COUNT(*)` regressions, and entangles creator and contributor lifecycles.
2. *Storing media URLs as JSON strings in `birthday_wishes`*: Rejected. Lacks foreign-key integrity, prevents structured query indexing (bytes, duration, formats), and complicates orphaned asset cleanup.

#### Consequences
- **Positive**: Absolute mathematical guarantee that contributor photos can never appear in creator galleries or break soundtrack references.
- **Positive**: Clean cascade: deleting a wish automatically purges its related media rows and Cloudinary assets.
- **Negative**: Requires maintaining two separate media tables with similar metadata columns.

---

### ADR-002: Dual-Key Cryptography (AES-256-GCM + HMAC Blind Index) for Phone Numbers

#### Context & Problem Statement
Phase 5 requires collecting phone numbers from contributors (for verification) and recipients (for WhatsApp delivery). Phone numbers are protected personal data under India's Digital Personal Data Protection (DPDP) Act 2023.

Storing raw phone numbers exposes the platform to catastrophic breach liability. Storing standard SHA-256 hashes alone is vulnerable to rainbow table pre-computation because the phone number keyspace is small ($\sim 10^{10}$). Storing random-IV AES ciphertext alone prevents exact equality searches (`WHERE phone = :p`) needed for rate-limiting and duplicate detection.

#### Decision
Implement a dual-key cryptographic protection layer:
1. **`phone_number_encrypted`**: Encrypted at rest using **AES-256-GCM** with a master application encryption key (`FIELD_ENCRYPTION_KEY`). Each write produces a unique random 96-bit IV and authentication tag.
2. **`phone_number_hash`**: A keyed hash computed via **HMAC-SHA256** using an isolated secret key (`PHONE_BLIND_INDEX_KEY`). This provides a deterministic blind index for fast SQL lookups (`WHERE phone_number_hash = :h`) without exposing plaintext numbers.

#### Alternatives Considered
1. *Plaintext storage with column-level database permissions*: Rejected. Leaves data vulnerable to database dumps, SQL injection, or unencrypted backups.
2. *Deterministic AES encryption without IV*: Rejected. Vulnerable to frequency analysis and pattern identification.
3. *Unsalted SHA-256 hashing*: Rejected. Trivial to reverse using rainbow tables.

#### Consequences
- **Positive**: Complete compliance with India DPDP Act 2023 principles of purpose limitation and security safeguards.
- **Positive**: Fast, indexed database queries for anti-spam rate limiting and duplicate detection.
- **Negative**: Requires managing two distinct 256-bit server secrets in environment configurations.

---

### ADR-003: Structural Separation of Public vs Private Contributor Identity

#### Context & Problem Statement
Contributors must be permitted to submit either named wishes or anonymous wishes. Simply storing a generic name like "Anonymous" while returning the original author record or contact ID in the API payload creates an unacceptable risk of accidental deanonymization via network traffic inspection.

#### Decision
Enforce strict structural separation between public wish data and private contributor identity:
- When a wish is marked anonymous (`is_anonymous = true`), `display_name` is set to `NULL` at the database level.
- Private contact records (`contributor_contacts`) are stored in a separate table and never joined in public queries.
- Public Pydantic response models (`WishPublicResponse`) contain zero fields relating to phone numbers, contact IDs, or real names.
- Public responses render romantic pseudonyms (e.g. *"A Dear Friend"*, *"A Well-Wisher"*).

#### Consequences
- **Positive**: Zero risk of anonymous identity leakage via API inspection or client-side reverse engineering.
- **Positive**: High trust for contributors sharing intimate or vulnerable birthday wishes.
- **Negative**: Platform cannot publicly credit an anonymous contributor if they change their mind after publication without database updates.

---

### ADR-004: Direct Meta WhatsApp Business Cloud API with Twilio Dev Fallback

#### Context & Problem Statement
Automated birthday notifications require sending business-initiated WhatsApp messages to recipients outside the 24-hour service window. The platform evaluated integrating directly with Meta's official Cloud API versus third-party aggregators (Twilio, Gupshup, MessageBird).

#### Decision
Implement an abstract `NotificationProvider` interface. Use **Meta WhatsApp Business Cloud API (Graph API v21.0)** as the production provider, and provide a **Twilio Sandbox / Mock Provider** for local offline testing.

#### Alternatives Considered
1. *Twilio as exclusive production provider*: Evaluated. Rejected for production due to Twilio's \$0.005 per message markup on top of Meta's raw fee, dual-dashboard template approval overhead, and additional network latency.
2. *Unofficial WhatsApp Web automation (e.g., Puppeteer / Baileys)*: Strictly rejected. Violates WhatsApp Terms of Service, risks instant phone number bans, and cannot support production SLAs.

#### Consequences
- **Positive**: Lowest per-message delivery costs ($\sim 60\%$ savings compared to Twilio in India).
- **Positive**: Direct access to native Meta features: Utility templates, OTP Authentication templates with Copy Code buttons, and real-time delivery receipts.
- **Negative**: Requires completing official Meta Business Manager verification prior to production launch.

---

### ADR-005: PostgreSQL-Backed Redis + ARQ Background Worker Pattern

#### Context & Problem Statement
Automated birthday notifications must be scheduled months or days in advance and dispatched at exact recipient midnight (`00:00:00` in their local timezone).

In-memory schedulers (e.g., standard APScheduler in FastAPI) run inside the web server process. When Render or Vercel restarts, scales, or deploys new code, in-memory schedules are completely wiped out. Conversely, enterprise task frameworks like Celery with RabbitMQ introduce heavy operational complexity (Erlang brokers, separate workers, thread pool tuning).

#### Decision
Adopt the **Dual-Write State Sync Pattern** using **Redis + ARQ** with **Neon PostgreSQL as the durable source of truth**:
1. All scheduled notification jobs are persisted in Neon PostgreSQL (`notification_jobs`).
2. Jobs due for execution are enqueued in Redis via ARQ for sub-second asynchronous dispatch.
3. Every 5 minutes, an ARQ cron task reconciles PostgreSQL, automatically re-enqueuing any due jobs missed due to worker restarts.
4. Worker claims jobs via database row-level locking (`SELECT FOR UPDATE`) to guarantee at-most-once delivery.

#### Consequences
- **Positive**: Zero data loss even if Redis is completely flushed or restarted.
- **Positive**: 100% native Python `asyncio` synergy with FastAPI and SQLAlchemy async.
- **Positive**: Extremely economical (Upstash free tier or \$7/mo Render Redis).
- **Negative**: Requires running a dedicated background worker process alongside the web API.

---

### ADR-006: Direct Client-to-Cloudinary Signed Uploads for Contributor Attachments

#### Context & Problem Statement
Allowing contributors to upload high-resolution photos (up to 10 MB) and voice recordings (up to 15 MB) through the FastAPI web server would consume heavy network bandwidth, tie up web worker threads during slow mobile uploads, and risk server memory exhaustion.

#### Decision
Extend the signed direct-upload pattern established in Phase 3.2:
1. Client requests a cryptographic upload signature from the backend: `POST /wishes/{id}/media/signature`.
2. Backend validates file type and size constraints, generates a timestamped signature, and assigns a strict folder path: `universes/{id}/wishes/{wish_id}/media/`.
3. Client streams media directly from the browser to Cloudinary's multi-region CDN.
4. Client notifies the backend (`POST /wishes/{id}/media/verify`); backend verifies the asset server-to-server and links it to the database.

#### Consequences
- **Positive**: Near-zero CPU and memory load on the FastAPI backend during file uploads.
- **Positive**: Fast uploads leveraging Cloudinary's edge ingress network worldwide.
- **Negative**: Requires two-step API handshake (sign $\to$ upload $\to$ verify).

---

### ADR-007: OTP Phone Verification Prior to Wish Moderation & Publication

#### Context & Problem Statement
Allowing unverified public submissions to appear on moderation dashboards or public walls creates an immediate vector for spam bots, abusive flooding, and offensive harassment.

#### Decision
Require contributors to verify their phone number via a 6-digit One-Time Password (OTP) before their wish is submitted for creator review:
- OTPs are cryptographically generated, valid for 5 minutes, and rate-limited to 3 attempts.
- Only salted hashes (or Redis TTL keys) are stored in the database.
- Wishes remain in `pending_verification` until the OTP succeeds.

#### Consequences
- **Positive**: Stops automated bots and spam scripts; raises the barrier for abusive submissions.
- **Positive**: Creates an authentic, verified community space for the birthday recipient.
- **Negative**: Introduces a minor friction point for well-wishers submitting quick text messages.

---

### ADR-008: Default Manual Creator Moderation Policy for Wishes Wall

#### Context & Problem Statement
Community birthday wishes are personal and emotionally sensitive. If a malicious or offensive message publishes automatically on a public birthday page, the celebrant's special day can be spoiled before the creator has a chance to react.

#### Decision
Set the platform default moderation policy to **`manual_approval`**:
- Wishes verified via OTP enter `pending_approval` status.
- Creators receive review badges in the Creation Studio and Dashboard.
- Only when the creator clicks *"Approve & Publish"* does the wish appear on the public wall.
- Creators who prefer spontaneous real-time contributions can opt in to *"Auto-Publish Verified"*.

#### Consequences
- **Positive**: Maximum emotional safety and quality control for the birthday recipient.
- **Positive**: Zero risk of uncurated offensive content on public pages by default.
- **Negative**: Approved wishes require creator action, causing a slight delay before they appear on the public wall.

---

### ADR-009: Affirmative Legal Recipient Consent Requirement for Automated WhatsApp

#### Context & Problem Statement
Sending automated WhatsApp messages to a recipient without valid consent violates Meta's WhatsApp Business Messaging Policy and India's DPDP Act 2023. Violations risk immediate suspension of the business phone number and platform liability.

#### Decision
Enforce strict affirmative consent recording in the Creation Studio:
- Creators must actively check an unbundled, affirmative consent confirmation box stating that the celebrant agreed to receive the birthday greeting.
- The system logs an immutable audit trail in `notification_consents` (timestamp, IP hash, consent text version `v1.0`).
- Disabling the notification toggle immediately revokes consent and cancels scheduled jobs.

#### Consequences
- **Positive**: Full compliance with Meta Business Policies and Indian data protection laws.
- **Positive**: Clear audit defensibility in the event of recipient spam complaints.
- **Negative**: Adds a mandatory legal confirmation step during notification setup.

---

### ADR-010: Gradual Subsystem Modularity over Monolithic Restructuring

#### Context & Problem Statement
The existing application has clean, functioning modules in `backend/app/api/v1/` and `app/crud/`. Completely reorganizing the entire project into a new folder hierarchy (e.g. `app/modules/universe/`, `app/modules/wishes/`) during Phase 5 risks breaking existing import paths, test fixtures, and Alembic environments.

#### Decision
Adopt a **gradual modular evolution strategy**:
- Keep existing core files intact in `backend/app/api/v1/universes.py`, `app/models/universe.py`, and `app/crud/universe.py`.
- Introduce new Phase 5 capabilities as cleanly decoupled sibling files:
  - Models: `app/models/wishes.py`, `app/models/notifications.py`
  - Routers: `app/api/v1/wishes.py`, `app/api/v1/notifications.py`
  - Services: `app/services/whatsapp_service.py`, `app/services/scheduler_service.py`
  - Workers: `app/workers/tasks.py`
- Consolidate into full domain modules only during a subsequent scheduled cleanup milestone.

#### Consequences
- **Positive**: Zero disruption to working Phase 4.3 features, existing test suites, or live production deployments.
- **Positive**: Clean, independent PRs and commits for each Phase 5 sub-milestone.
- **Negative**: Codebase temporarily spans both legacy and modular organizational styles.
