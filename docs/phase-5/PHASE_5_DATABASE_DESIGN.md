# A Little Universe — Phase 5 Database Design
## Relational Schema, Cryptographic PII Protection & Migration Sequence
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. Entity-Relationship (ER) Architecture

```mermaid
erDiagram
    UNIVERSES ||--o{ BIRTHDAY_WISHES : "contains"
    UNIVERSES ||--o{ UNIVERSE_MEDIA : "owns (creator gallery)"
    UNIVERSES ||--o| RECIPIENT_NOTIFICATION_SETTINGS : "configures"
    UNIVERSES ||--o{ NOTIFICATION_CONSENTS : "records"
    UNIVERSES ||--o{ NOTIFICATION_JOBS : "schedules"

    BIRTHDAY_WISHES ||--o{ WISH_MEDIA : "attaches (photos & audio)"
    BIRTHDAY_WISHES ||--o| CONTRIBUTOR_CONTACTS : "identifies (PII)"
    BIRTHDAY_WISHES ||--o{ CONTENT_REPORTS : "receives"
    BIRTHDAY_WISHES ||--o{ WISH_REACTIONS : "receives (future)"

    NOTIFICATION_JOBS ||--o{ NOTIFICATION_DELIVERY_LOGS : "logs"

    UNIVERSES {
        UUID id PK
        VARCHAR slug UK
        VARCHAR creator_name
        VARCHAR recipient_name
        DATE birthday_date
        VARCHAR recipient_timezone
        TIMESTAMPTZ created_at
    }

    UNIVERSE_MEDIA {
        UUID id PK
        UUID universe_id FK
        VARCHAR media_type "photo | audio"
        TEXT url
        INTEGER display_order
        BOOLEAN is_soundtrack
    }

    BIRTHDAY_WISHES {
        UUID id PK
        UUID universe_id FK
        VARCHAR draft_token_hash UK "HMAC-SHA256(draft_token)"
        TEXT message
        VARCHAR display_name
        BOOLEAN is_anonymous
        VARCHAR publication_status "draft | pending_approval | published | rejected | hidden"
        VARCHAR verification_status "unverified | verified | locked"
        INTEGER display_order
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
        TIMESTAMPTZ published_at
    }

    WISH_MEDIA {
        UUID id PK
        UUID wish_id FK
        VARCHAR media_type "photo | audio"
        TEXT url
        VARCHAR public_id
        INTEGER duration_seconds
        INTEGER file_size_bytes
        INTEGER display_order
        TIMESTAMPTZ created_at
    }

    CONTRIBUTOR_CONTACTS {
        UUID id PK
        UUID wish_id FK, UK
        VARCHAR country_code
        TEXT phone_number_encrypted "AES-256-GCM"
        VARCHAR phone_number_hash UK "HMAC-SHA256 Blind Index"
        VARCHAR verification_status "pending | verified | locked"
        VARCHAR verification_code_hash "Keyed HMAC-SHA256(otp + salt)"
        VARCHAR verification_salt "16-byte random salt"
        INTEGER verification_attempts "max 3"
        TIMESTAMPTZ verification_expires_at "5-minute TTL"
        TIMESTAMPTZ verification_locked_until "60-minute lockout"
        TIMESTAMPTZ verified_at
        TIMESTAMPTZ created_at
    }

    RECIPIENT_NOTIFICATION_SETTINGS {
        UUID id PK
        UUID universe_id FK, UK
        VARCHAR channel "whatsapp"
        VARCHAR country_code
        TEXT phone_number_encrypted "AES-256-GCM"
        VARCHAR phone_number_hash "HMAC-SHA256 Blind Index"
        BOOLEAN is_enabled
        BOOLEAN opt_out "default FALSE"
        TIMESTAMPTZ opt_out_at
        BOOLEAN is_minor_confirmed "default FALSE"
        TIMESTAMPTZ scheduled_at_utc
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    NOTIFICATION_CONSENTS {
        UUID id PK
        UUID universe_id FK
        VARCHAR consent_text_version
        VARCHAR creator_ip_hash
        BOOLEAN affirmed
        TIMESTAMPTZ affirmed_at
    }

    NOTIFICATION_JOBS {
        UUID id PK
        UUID universe_id FK
        VARCHAR channel "whatsapp"
        VARCHAR status "scheduled | processing | ambiguous_timeout | sent | delivered | failed | cancelled"
        VARCHAR provider_message_id "wamid from Meta"
        VARCHAR worker_id
        TIMESTAMPTZ scheduled_at_utc
        VARCHAR recipient_timezone
        INTEGER attempt_count
        INTEGER max_attempts "3"
        UUID idempotency_key UK
        TEXT failure_reason
        TIMESTAMPTZ locked_at
        TIMESTAMPTZ completed_at
        TIMESTAMPTZ created_at
    }

    NOTIFICATION_DELIVERY_LOGS {
        UUID id PK
        UUID job_id FK
        VARCHAR provider "meta_cloud_api"
        VARCHAR event_type "dispatch | webhook_status"
        VARCHAR status_code
        TEXT raw_response
        TIMESTAMPTZ created_at
    }
```

---

## 2. Media Isolation & Table Separation Rationale

### Why `wish_media` is Strictly Separated from `universe_media`
In Phase 4.3, A Little Universe resolved a critical media integrity issue where audio assets were accidentally included in photo listings. To permanently protect the creator's curated experience:
1. **Structural Query Boundary**: The public universe renderer queries `universe_media` strictly for the 11 creator photographs and 1 custom soundtrack. It is physically impossible for community wish uploads to pollute this query because they reside in a separate table (`wish_media`).
2. **Distinct Lifecycle**: Creator media is edited exclusively via the Creation Studio (`#edit=...`). Wish media is managed by independent contributors during draft composition.
3. **Partitioned Cloudinary Paths**:
   - Creator assets: `universes/{slug}/media/`
   - Wish assets: `universes/{slug}/wishes/{wish_id}/media/`

---

## 3. Data Dictionary & Detailed Table Specifications

### 3.1. `birthday_wishes`
**Purpose**: Stores community birthday messages contributed to a universe.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE), Index | Internal FK |
| `draft_token_hash` | `VARCHAR(64)` | Yes | `NULL` | `HMAC-SHA256(draft_token, DRAFT_SECRET_KEY)`, UK | Internal Auth Secret |
| `message` | `TEXT` | No | None | Sanitized text message (2 to 1000 characters) | Public Content |
| `display_name` | `VARCHAR(100)` | Yes | `NULL` | Name entered by contributor (NULL if anonymous) | Public / Confidential |
| `is_anonymous` | `BOOLEAN` | No | `FALSE` | When TRUE, display identity is romantic celestial pseudonym | Public Flag |
| `publication_status` | `VARCHAR(30)` | No | `'draft'` | `'draft'`, `'pending_approval'`, `'published'`, `'rejected'`, `'hidden'` | Moderation State |
| `verification_status` | `VARCHAR(30)` | No | `'unverified'`| `'unverified'`, `'verified'`, `'locked'` | Verification State |
| `display_order` | `INTEGER` | No | `0` | Order of appearance on public wall (Index) | Display Control |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Submission timestamp | Internal Timestamp |
| `updated_at` | `TIMESTAMPTZ` | No | `NOW()` | Last modification timestamp | Internal Timestamp |
| `published_at` | `TIMESTAMPTZ` | Yes | `NULL` | Creator approval timestamp | Public Timestamp |

---

### 3.2. `wish_media`
**Purpose**: Stores structured metadata for photos and voice notes attached to wishes.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE), Index | Internal FK |
| `media_type` | `VARCHAR(20)` | No | None | `'photo'` or `'audio'` | Media Enum |
| `url` | `TEXT` | No | None | Cloudinary secure delivery URL (`https://res.cloudinary...`) | Public Content |
| `public_id` | `VARCHAR(255)` | No | None | Cloudinary asset identifier for management and deletion | Internal Storage ID |
| `duration_seconds` | `INTEGER` | Yes | `NULL` | Audio playback duration (capped at policy limit) | Media Metadata |
| `file_size_bytes` | `INTEGER` | No | None | Asset size (max 5 MB photo, 2 MB audio) | Media Metadata |
| `display_order` | `INTEGER` | No | `0` | Sequence within wish card (max 3 photos) | Display Sequence |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Upload timestamp | Internal Timestamp |

---

### 3.3. `contributor_contacts`
**Purpose**: Stores private phone numbers and keyed HMAC OTP verification state for well-wishers.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE), UNIQUE | Internal FK |
| `country_code` | `VARCHAR(8)` | No | `'+91'` | International dialing code (E.164 prefix) | Internal PII |
| `phone_number_encrypted` | `TEXT` | No | None | AES-256-GCM ciphertext + IV + auth tag | **Confidential PII** |
| `phone_number_hash` | `VARCHAR(64)` | No | None | HMAC-SHA256 blind index hash (Index) | **Pseudonymous PII** |
| `verification_status` | `VARCHAR(30)` | No | `'pending'` | `'pending'`, `'verified'`, `'locked'` | Internal Enum |
| `verification_code_hash` | `VARCHAR(128)` | Yes | `NULL` | Keyed `HMAC-SHA256(otp + salt, OTP_SECRET_KEY)` | **Highly Sensitive** |
| `verification_salt` | `VARCHAR(32)` | Yes | `NULL` | 16-byte random hex salt generated per OTP | **Security Salt** |
| `verification_attempts` | `INTEGER` | No | `0` | Failed attempts counter (max 3 before lockout) | Internal Integer |
| `verification_expires_at`| `TIMESTAMPTZ` | Yes | `NULL` | Expiration time of active OTP (5m TTL) | Internal Timestamp |
| `verification_locked_until`| `TIMESTAMPTZ` | Yes | `NULL` | 60-minute lockout timestamp if attempts $\ge 3$ | Security Timestamp |
| `verified_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant when OTP succeeded | Internal Timestamp |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Creation timestamp | Internal Timestamp |

**Security Rules for `contributor_contacts`**:
1. **Zero Public API Exposure**: This table is strictly excluded from all public and creator-facing Pydantic models.
2. **Immediate Invalidation on Success**: When OTP verification succeeds, `verification_code_hash`, `verification_salt`, and `verification_expires_at` are immediately set to `NULL` to prevent replay attacks.
3. **Lockout Protection**: If `verification_attempts >= 3`, `verification_status` is updated to `'locked'`, `verification_locked_until = NOW() + INTERVAL '60 minutes'`, and the code hash is wiped.

---

### 3.4. `recipient_notification_settings`
**Purpose**: Stores the birthday celebrant's contact details configured by the creator.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE), UNIQUE | Internal FK |
| `channel` | `VARCHAR(30)` | No | `'whatsapp'` | Channel: `'whatsapp'` | Internal String |
| `country_code` | `VARCHAR(8)` | No | `'+91'` | International dialing code | Internal PII |
| `phone_number_encrypted` | `TEXT` | No | None | AES-256-GCM ciphertext + IV + tag | **Confidential PII** |
| `phone_number_hash` | `VARCHAR(64)` | No | None | HMAC-SHA256 blind index hash | **Pseudonymous PII** |
| `is_enabled` | `BOOLEAN` | No | `TRUE` | Master toggle for automated delivery | Creator Control |
| `opt_out` | `BOOLEAN` | No | `FALSE` | Set to TRUE if recipient sends STOP / UNSUBSCRIBE | Legal Opt-Out Flag |
| `opt_out_at` | `TIMESTAMPTZ` | Yes | `NULL` | Timestamp of recipient opt-out | Audit Timestamp |
| `is_minor_confirmed` | `BOOLEAN` | No | `FALSE` | Creator confirmation that recipient is 18+ or has guardian consent | Compliance Flag |
| `scheduled_at_utc` | `TIMESTAMPTZ` | No | None | Target delivery instant in UTC | Scheduled Time |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Creation timestamp | Internal Timestamp |
| `updated_at` | `TIMESTAMPTZ` | No | `NOW()` | Last update timestamp | Internal Timestamp |

---

### 3.5. `notification_jobs`
**Purpose**: Durable PostgreSQL-backed state machine for scheduled birthday deliveries.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE), Index | Internal FK |
| `channel` | `VARCHAR(30)` | No | `'whatsapp'` | Delivery channel | Internal String |
| `status` | `VARCHAR(30)` | No | `'scheduled'` | `'scheduled'`, `'processing'`, `'ambiguous_timeout'`, `'sent'`, `'delivered'`, `'failed'`, `'cancelled'`, `'skipped_no_consent'` | Internal State |
| `provider_message_id` | `VARCHAR(128)` | Yes | `NULL` | Meta `wamid` message identifier | Provider Audit ID |
| `worker_id` | `VARCHAR(64)` | Yes | `NULL` | Hostname / ID of worker currently locking job | Operational Debug |
| `scheduled_at_utc` | `TIMESTAMPTZ` | No | None | Target delivery instant in UTC (Index) | Scheduled Time |
| `recipient_timezone`| `VARCHAR(64)` | No | None | Snapshot of recipient IANA timezone | Timezone String |
| `attempt_count` | `INTEGER` | No | `0` | Number of execution attempts made | Worker Integer |
| `max_attempts` | `INTEGER` | No | `3` | Maximum retry limit for transient errors | Worker Integer |
| `idempotency_key` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Internal tracking key preventing duplicate dispatches | Internal UK |
| `failure_reason` | `TEXT` | Yes | `NULL` | Error summary if dispatch failed | Internal Audit |
| `locked_at` | `TIMESTAMPTZ` | Yes | `NULL` | Row-level locking instant during worker pickup | Worker Lock |
| `completed_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant when provider returned HTTP 200 | Internal Timestamp |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Creation timestamp | Internal Timestamp |

---

## 4. Alembic Migration Strategy

All database modifications follow the repository's strict forward-only migration philosophy:
1. **Migration Verification**: Before creating any migration, the active database schema is verified against the Neon database head (`e3d8f1a7b9c2`).
2. **Phase 5.1 Migration**: Creates `birthday_wishes` table only.
3. **Phase 5.2 Migration**: Creates `wish_media` table with foreign keys and cascade rules.
4. **Phase 5.4 Migration**: Creates `contributor_contacts` table with cryptographic constraints.
5. **Phase 5.5 Migration**: Creates `recipient_notification_settings`, `notification_consents`, `notification_jobs`, and `notification_delivery_logs`.

---
*End of Phase 5 Database Design Document*
