# A Little Universe — Phase 5 Architecture Decision Records (ADR)
## Technical Decisions, Alternatives Evaluated & Architectural Invariants
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## ADR Index

- **ADR-001**: Dedicated `wish_media` Table for Strict Media Isolation
- **ADR-002**: Dual-Key Cryptography (AES-256-GCM + Blind Index) & Keyed HMAC OTP Storage
- **ADR-003**: Structural Separation of Public vs Private Contributor Identity & 100% Redaction for Anonymous Wishes
- **ADR-004**: Direct Meta WhatsApp Business Cloud API (Graph API v21.0) with Twilio Dev Fallback
- **ADR-005**: PostgreSQL-Backed Redis + ARQ Background Worker & Defensively Monitored At-Most-Once Delivery
- **ADR-006**: Direct Client-to-Cloudinary Signed Uploads for Contributor Attachments
- **ADR-007**: OTP Phone Verification Prior to Wish Moderation & Multi-Channel Provider Strategy
- **ADR-008**: Default Manual Creator Moderation Policy for Wishes Wall
- **ADR-009**: Affirmative Third-Party Consent Assertion & Automated Webhook Opt-Out Protocol
- **ADR-010**: Gradual Subsystem Modularity over Monolithic Restructuring

---

## Detailed Architecture Decision Records

### ADR-001: Dedicated `wish_media` Table for Strict Media Isolation

#### Context & Problem Statement
In Phase 4.3, A Little Universe resolved a critical media integrity issue where audio assets were accidentally returned in photo listings. With Phase 5 introducing photo and voice note uploads from arbitrary community contributors, there is a risk of community assets polluting the creator's curated gallery or soundtrack.

#### Decision
Create a dedicated relational table: `wish_media` with foreign key `wish_id` referencing `birthday_wishes.id`. The existing `universe_media` table remains exclusively dedicated to the creator's 11 photos and 1 soundtrack. Furthermore, Cloudinary storage paths are strictly partitioned:
- Creator assets: `universes/{slug}/media/`
- Wish assets: `universes/{slug}/wishes/{wish_id}/media/`

#### Consequences
- **Positive**: Complete physical and query-level isolation. Zero chance of community photos appearing in the hero gallery.
- **Negative**: Requires separate migration and distinct media management endpoints.

---

### ADR-002: Dual-Key Cryptography (AES-256-GCM + Blind Index) & Keyed HMAC OTP Storage

#### Context & Problem Statement
Contributor phone numbers are PII and must be protected. However, phone numbers must be searchable for abuse detection. Furthermore, 6-digit OTP codes have a small search space ($10^6$ combinations) and must not be stored in plaintext or standard unsalted SHA-256.

#### Decision
1. **Reversible Storage**: Phone numbers are encrypted using **AES-256-GCM** with a unique 96-bit initialization vector (nonce) per row, authenticated with an encryption key (`PII_ENCRYPTION_KEY`).
2. **Searchability**: A blind index column `phone_number_hash` is computed using **HMAC-SHA256** with an independent server secret (`BLIND_INDEX_SECRET_KEY`).
3. **Keyed HMAC OTP Storage**: OTP verification codes are stored using a **per-record 16-byte random salt** and a **Keyed HMAC-SHA256 (`HMAC-SHA256(otp + salt, OTP_SECRET_KEY)`)**. Standard unsalted SHA-256 is strictly prohibited.
4. **Replay Prevention**: Upon successful verification, `verification_code_hash`, `verification_salt`, and `verification_expires_at` are immediately set to `NULL`.

#### Consequences
- **Positive**: Defense-in-depth against SQL injection and database dumps. Offline cracking is prevented because the HMAC key resides outside the database.
- **Negative**: Requires managing separate cryptographic keys in the application environment.

---

### ADR-003: Structural Separation of Public vs Private Contributor Identity & 100% Redaction for Anonymous Wishes

#### Context & Problem Statement
Contributors must be able to submit wishes either with their real name or anonymously. If a creator can view even masked phone digits (e.g. `+91 ••••• ••210`) for an anonymous wish, they can easily deduce the contributor's identity within a small circle of friends, violating contributor trust.

#### Decision
1. Formally establish **three tiers of identity**:
   - *Public Display Identity*: Display name or romantic celestial pseudonym (e.g. "A Kind Soul").
   - *Private Contributor Contact Information*: AES-256-GCM encrypted phone number.
   - *Platform-Only Verification Identity*: Keyed HMAC OTP hashes, attempt counters, and audit logs.
2. **Anonymous Contact Redaction Policy**: For anonymous wishes, creators see **zero phone digits** (100% redacted). *(Marked as awaiting creator approval)*.

#### Consequences
- **Positive**: Guarantees true anonymity; protects contributors from social deanonymization.
- **Negative**: Creators cannot verify the identity behind anonymous messages.

---

### ADR-004: Direct Meta WhatsApp Business Cloud API (Graph API v21.0) with Twilio Dev Fallback

#### Context & Problem Statement
Automated birthday notifications require high delivery reliability and cost efficiency. The platform needs an integration strategy for WhatsApp messaging.

#### Decision
Integrate directly with **Meta WhatsApp Business Cloud API (Graph API v21.0)** for production. Maintain a lightweight Twilio adapter for local developer sandboxes and integration testing.

#### Consequences
- **Positive**: Pure Meta wholesale conversation rates; direct access to native WhatsApp features (Authentication templates, OTP buttons).
- **Negative**: Requires Meta Business Verification and template pre-approval.

---

### ADR-005: PostgreSQL-Backed Redis + ARQ Worker & Defensively Monitored At-Most-Once Delivery

#### Context & Problem Statement
Meta's WhatsApp Cloud API does **not** accept client-provided idempotency keys on `POST /{phone_number_id}/messages`. If an asynchronous worker crashes after Meta accepts a message but before the database can commit the status update from `processing` to `sent`, the job remains in an ambiguous state. Blind retries would send duplicate birthday greetings.

#### Decision
1. **Durable Source of Truth**: Neon PostgreSQL stores all job records. Redis + ARQ acts as the ephemeral execution layer.
2. **Defensively Monitored At-Most-Once Delivery**:
   - Job claimed with row lock (`SELECT FOR UPDATE WHERE status='scheduled'`).
   - Status updated to `processing` with `locked_at = NOW()` and `worker_id`.
   - If a lock expires (> 5 minutes), status transitions to `ambiguous_timeout` instead of blindly re-dispatching.
   - Inbound Meta status webhooks matching the recipient phone and timestamp safely reconcile orphaned jobs to `sent` or `delivered`.

#### Consequences
- **Positive**: Prevents duplicate WhatsApp messages even during worker crashes or network timeouts.
- **Negative**: Requires webhook receiver to handle state reconciliation for in-flight jobs.

---

### ADR-006: Direct Client-to-Cloudinary Signed Uploads for Contributor Attachments

#### Context & Problem Statement
Contributor photos and voice recordings can create substantial network bandwidth load. Streaming multi-megabyte audio files through the FastAPI backend would exhaust server resources.

#### Decision
Use **Direct-to-Cloudinary Signed Uploads**. The client requests an upload authorization signature (`POST /media/signature`), uploads directly to Cloudinary via multipart form data, and then confirms the asset via `POST /media/verify`.

#### Consequences
- **Positive**: Backend handles zero heavy binary streaming; minimal latency and memory usage.
- **Negative**: Requires client-side coordination of two-step upload lifecycle.

---

### ADR-007: OTP Phone Verification Prior to Wish Moderation & Multi-Channel Provider Strategy

#### Context & Problem Statement
Allowing unverified submissions on the public wishes wall creates an unacceptable vector for spam, harassment, and bot abuse.

#### Decision
Require contributors to verify their phone number via a 6-digit OTP before a wish transitions to the creator's moderation queue.
- **Provider Recommendation**: Primary SMS gateway (Fast2SMS/MSG91) for universal reach, with Meta WhatsApp Authentication templates as secondary fallback. *(Marked as awaiting creator approval)*.
- **Security Limits**: 5-minute TTL, max 3 attempts before 60-minute lockout, max 1 request/60s per phone, max 5 requests/24h per IP.

#### Consequences
- **Positive**: Drastically suppresses spam and creates verifiable accountability.
- **Negative**: Adds friction to the contribution flow; incurs small per-verification cost ($\sim ₹0.15$).

---

### ADR-008: Default Manual Creator Moderation Policy for Wishes Wall

#### Context & Problem Statement
A birthday universe is a deeply personal and emotional gift. Unvetted content appearing publicly could ruin the celebrant's experience.

#### Decision
Adopt **Default Manual Creator Moderation (`approved = false`)**. Contributed wishes must be reviewed and explicitly approved by the creator in the Creation Studio before appearing on the public page. *(Marked as awaiting creator approval)*.

#### Consequences
- **Positive**: Creator maintains 100% control over the celebrant's surprise experience.
- **Negative**: Slight delay between contribution and publication on the wall.

---

### ADR-009: Affirmative Third-Party Consent Assertion & Automated Webhook Opt-Out Protocol

#### Context & Problem Statement
Sending automated WhatsApp messages to a birthday celebrant involves processing personal data under the India Digital Personal Data Protection Act, 2023 (DPDP Act). The creator supplies the recipient's number.

#### Decision
1. Reframe the creator's confirmation as a **third-party assertion of consent**, explicitly recording the timestamp, creator IP hash, and consent version.
2. The outbound WhatsApp message template must clearly identify the creator and the purpose of the message.
3. Implement an immediate **automated opt-out protocol**: if the recipient replies with `STOP` or `UNSUBSCRIBE`, the webhook receiver immediately updates `recipient_notification_settings.opt_out = true` and cancels all scheduled jobs.
4. If the recipient is a minor (under 18), creator must affirm legal parental/guardian consent.
5. All PII is soft-deleted and permanently scrubbed 30 days after the birthday.

#### Consequences
- **Positive**: Aligns with global privacy principles (DPDP Act, GDPR) and Meta Business Policies.
- **Negative**: Requires maintaining webhook infrastructure for inbound keyword parsing.

---

### ADR-010: Gradual Subsystem Modularity over Monolithic Restructuring

#### Context & Problem Statement
The existing application operates cleanly with dedicated files (`main.py`, `crud.py`, `models.py`). Refactoring everything into separate microservices or isolated packages prior to feature delivery risks regressions.

#### Decision
Organize Phase 5 code into modular domain folders under `backend/app/` (e.g. `wishes/`, `verification/`, `notifications/`, `wish_media/`) while keeping shared database sessions and existing FastAPI routers intact.

#### Consequences
- **Positive**: Preserves existing working code while maintaining clean separation of concerns for new Phase 5 features.
- **Negative**: Requires maintaining clear boundaries to prevent cross-subsystem circular imports.

---
*End of Phase 5 Architecture Decision Records*
