# A Little Universe — Phase 5 Database Design
## Relational Schema, Cryptographic PII Protection & Migration Sequence

---

## 1. Entity-Relationship (ER) Architecture

The Phase 5 database design extends the existing Neon PostgreSQL schema (`universes`, `universe_edit_credentials`, `universe_media`, `universe_soundtracks`) by introducing distinct, decoupled entities for **Collaborative Wishes**, **Privacy-Isolated Contacts**, and **Durable Notification Scheduling**.

```mermaid
erDiagram
    UNIVERSES ||--o{ UNIVERSE_EDIT_CREDENTIALS : "authenticates via"
    UNIVERSES ||--o{ UNIVERSE_MEDIA : "owns (creator photos)"
    UNIVERSES ||--o| UNIVERSE_SOUNDTRACKS : "configures (creator soundtrack)"
    
    UNIVERSES ||--o{ BIRTHDAY_WISHES : "receives"
    BIRTHDAY_WISHES ||--o{ WISH_MEDIA : "attaches"
    BIRTHDAY_WISHES ||--o| CONTRIBUTOR_CONTACTS : "verified by"
    BIRTHDAY_WISHES ||--o{ CONTENT_REPORTS : "flagged by"
    BIRTHDAY_WISHES ||--o{ WISH_REACTIONS : "receives (future)"

    UNIVERSES ||--o| RECIPIENT_NOTIFICATION_SETTINGS : "configures"
    RECIPIENT_NOTIFICATION_SETTINGS ||--o{ NOTIFICATION_CONSENTS : "governed by"
    UNIVERSES ||--o{ NOTIFICATION_JOBS : "schedules"
    NOTIFICATION_JOBS ||--o{ NOTIFICATION_DELIVERY_LOGS : "logs"

    UNIVERSES {
        UUID id PK
        VARCHAR public_slug UK
        VARCHAR recipient_name
        DATE birthday_date
        VARCHAR recipient_timezone
        TEXT personal_message
        VARCHAR sender_name
        VARCHAR theme
        VARCHAR status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    BIRTHDAY_WISHES {
        UUID id PK
        UUID universe_id FK
        TEXT message
        VARCHAR display_name
        BOOLEAN is_anonymous
        VARCHAR publication_status
        VARCHAR verification_status
        TIMESTAMPTZ published_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
        TIMESTAMPTZ deleted_at
    }

    WISH_MEDIA {
        UUID id PK
        UUID wish_id FK
        VARCHAR media_type
        VARCHAR storage_path
        VARCHAR cloudinary_public_id
        VARCHAR secure_url
        VARCHAR resource_type
        VARCHAR format
        INTEGER bytes
        INTEGER width
        INTEGER height
        FLOAT duration
        INTEGER display_order
        TIMESTAMPTZ created_at
    }

    CONTRIBUTOR_CONTACTS {
        UUID id PK
        UUID wish_id FK,UK
        VARCHAR country_code
        TEXT phone_number_encrypted
        VARCHAR phone_number_hash UK,IDX
        VARCHAR verification_status
        VARCHAR verification_code_hash
        INTEGER verification_attempts
        TIMESTAMPTZ verification_expires_at
        TIMESTAMPTZ verified_at
        TIMESTAMPTZ created_at
    }

    RECIPIENT_NOTIFICATION_SETTINGS {
        UUID id PK
        UUID universe_id FK,UK
        VARCHAR country_code
        TEXT recipient_phone_encrypted
        VARCHAR recipient_phone_hash IDX
        BOOLEAN is_enabled
        VARCHAR verification_status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    NOTIFICATION_CONSENTS {
        UUID id PK
        UUID settings_id FK
        UUID universe_id FK
        VARCHAR consent_status
        VARCHAR consent_source
        VARCHAR consent_text_version
        VARCHAR ip_address_hash
        TIMESTAMPTZ consented_at
        TIMESTAMPTZ revoked_at
    }

    NOTIFICATION_JOBS {
        UUID id PK
        UUID universe_id FK
        VARCHAR channel
        VARCHAR status IDX
        TIMESTAMPTZ scheduled_at_utc IDX
        VARCHAR recipient_timezone
        INTEGER attempt_count
        INTEGER max_attempts
        UUID idempotency_key UK
        TEXT failure_reason
        TIMESTAMPTZ locked_at
        TIMESTAMPTZ completed_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    NOTIFICATION_DELIVERY_LOGS {
        UUID id PK
        UUID job_id FK
        VARCHAR provider
        VARCHAR provider_message_id IDX
        VARCHAR status
        INTEGER http_status_code
        JSONB raw_provider_response
        TIMESTAMPTZ sent_at
        TIMESTAMPTZ delivered_at
        TIMESTAMPTZ created_at
    }

    CONTENT_REPORTS {
        UUID id PK
        UUID wish_id FK
        VARCHAR reporter_ip_hash
        VARCHAR reason
        TEXT details
        VARCHAR status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ resolved_at
    }

    WISH_REACTIONS {
        UUID id PK
        UUID wish_id FK
        VARCHAR reaction_type
        VARCHAR client_fingerprint_hash
        TIMESTAMPTZ created_at
    }
```

---

## 2. Media Isolation & Table Separation Rationale

### Why `wish_media` is Strictly Separated from `universe_media`
In Phase 4.2.1, the project resolved a critical data-integrity bug where polymorphic queries on `universe_media` caused uploaded audio soundtracks to be miscounted as photos, resulting in the infamous "12th photo" defect.

To maintain permanent architectural isolation:
1. **`universe_media`**: Exclusively stores **creator-owned personal photos** (maximum 11 items) displayed in the recipient's private memory gallery, plus soundtrack records.
2. **`wish_media`**: Exclusively stores **community-contributed attachments** associated with individual birthday wishes.
3. **Guarantees**:
   - `SELECT COUNT(*) FROM universe_media WHERE universe_id = :id AND media_type = 'photo'` can never be affected by community wishes.
   - Deleting a contributor wish cascades only to `wish_media`, leaving creator assets 100% untouched.
   - Cloudinary folder separation (`universes/{id}/wishes/{wish_id}/media/` vs `universes/{id}/media/`) prevents cross-asset overwrites.

---

## 3. Data Dictionary & Entity Specifications

### 3.1. `birthday_wishes`
**Purpose**: Stores community birthday messages contributed to a universe.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE) | Internal FK |
| `message` | `TEXT` | No | None | Text content (2 to 1,000 chars, sanitized) | Public |
| `display_name` | `VARCHAR(60)` | Yes | `NULL` | Contributor chosen name; `NULL` if anonymous | Public (or Null) |
| `is_anonymous` | `BOOLEAN` | No | `false` | True if contributor requested anonymity | Public Flag |
| `publication_status` | `VARCHAR(30)`| No | `'pending_approval'`| `'pending_verification'`, `'pending_approval'`, `'published'`, `'rejected'`, `'hidden'` | Internal Enum |
| `verification_status`| `VARCHAR(30)`| No | `'unverified'`| `'unverified'`, `'verified'`, `'failed'` | Internal Enum |
| `published_at` | `TIMESTAMPTZ`| Yes | `NULL` | Instant when wish was approved and made public | Public Timestamp |
| `created_at` | `TIMESTAMPTZ`| No | `NOW()` | Submission creation instant | Public Timestamp |
| `updated_at` | `TIMESTAMPTZ`| No | `NOW()` | Last modification instant | Internal Timestamp |
| `deleted_at` | `TIMESTAMPTZ`| Yes | `NULL` | Soft-delete timestamp (for creator deletions) | Internal Audit |

**Indexes**:
- `ix_wishes_universe_published`: `(universe_id, publication_status, created_at DESC)` (Optimizes public wall queries).
- `ix_wishes_creator_moderation`: `(universe_id, publication_status)` (Optimizes creator review tab).

---

### 3.2. `wish_media`
**Purpose**: Stores structured metadata for photos and voice notes attached to wishes.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE) | Internal FK |
| `media_type` | `VARCHAR(30)` | No | None | `'photo'`, `'audio'`, `'video'` (future) | Public Enum |
| `storage_path` | `VARCHAR(512)`| No | None | Cloudinary relative storage path | Internal String |
| `cloudinary_public_id` | `VARCHAR(255)`| No | None | Full Cloudinary public ID | Internal String |
| `secure_url` | `VARCHAR(1024)`| No | None | Canonical HTTPS delivery URL | Public URL |
| `resource_type`| `VARCHAR(30)` | No | None | Cloudinary asset type: `'image'`, `'video'`, `'raw'` | Internal String |
| `format` | `VARCHAR(20)` | Yes | `NULL` | Extension: `'jpg'`, `'png'`, `'webp'`, `'mp3'` | Public String |
| `bytes` | `INTEGER` | Yes | `NULL` | File size in bytes | Internal Integer |
| `width` | `INTEGER` | Yes | `NULL` | Pixel width (photos) | Public Integer |
| `height` | `INTEGER` | Yes | `NULL` | Pixel height (photos) | Public Integer |
| `duration` | `FLOAT` | Yes | `NULL` | Audio/video duration in seconds | Public Float |
| `display_order` | `INTEGER` | No | `0` | Order of photos within wish card | Public Integer |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Creation instant | Internal Timestamp |

**Indexes**:
- `ix_wish_media_wish_order`: `(wish_id, display_order ASC)`

---

### 3.3. `contributor_contacts`
**Purpose**: Stores private phone numbers and OTP verification state for well-wishers.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE), UNIQUE | Internal FK |
| `country_code` | `VARCHAR(8)` | No | `'+91'` | International dialing code | Internal PII |
| `phone_number_encrypted` | `TEXT` | No | None | AES-256-GCM ciphertext + IV + tag | **Confidential PII** |
| `phone_number_hash` | `VARCHAR(64)` | No | None | HMAC-SHA256 blind index hash (Index) | **Pseudonymous PII** |
| `verification_status` | `VARCHAR(30)` | No | `'pending'` | `'pending'`, `'verified'`, `'locked'` | Internal Enum |
| `verification_code_hash` | `VARCHAR(128)` | Yes | `NULL` | Salted cryptographic hash of active OTP | **Highly Sensitive** |
| `verification_attempts` | `INTEGER` | No | `0` | Failed attempts counter (max 3 before lockout) | Internal Integer |
| `verification_expires_at`| `TIMESTAMPTZ` | Yes | `NULL` | Expiration time of active OTP (5m TTL) | Internal Timestamp |
| `verified_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant when OTP succeeded | Internal Timestamp |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Creation timestamp | Internal Timestamp |

**Security & Privacy Rules**:
- **Zero API Exposure**: This table is strictly internal. No column from this table is ever serialized in public API responses.
- `phone_number_hash` allows duplicate detection and rate-limiting without decrypting numbers.

---

### 3.4. `recipient_notification_settings`
**Purpose**: Stores the birthday celebrant's contact details configured by the creator.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE), UNIQUE | Internal FK |
| `country_code` | `VARCHAR(8)` | No | `'+91'` | Recipient dialing code | Internal PII |
| `recipient_phone_encrypted` | `TEXT` | No | None | AES-256-GCM ciphertext + IV + tag | **Confidential PII** |
| `recipient_phone_hash` | `VARCHAR(64)` | No | None | HMAC-SHA256 blind index hash | **Pseudonymous PII** |
| `is_enabled` | `BOOLEAN` | No | `false` | Master toggle: creator enabled delivery | Internal Flag |
| `verification_status` | `VARCHAR(30)` | No | `'unverified'`| `'unverified'`, `'valid_format'`, `'opted_in'` | Internal Enum |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Configuration timestamp | Internal Timestamp |
| `updated_at` | `TIMESTAMPTZ` | No | `NOW()` | Last update timestamp | Internal Timestamp |

---

### 3.5. `notification_consents`
**Purpose**: Legal compliance audit trail recording creator affirmation of recipient consent.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `settings_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `recipient_notification_settings.id` (CASCADE) | Internal FK |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (CASCADE) | Internal FK |
| `consent_status` | `VARCHAR(30)` | No | `'active'` | `'active'`, `'revoked'`, `'expired'` | Compliance Status |
| `consent_source` | `VARCHAR(50)` | No | `'creator_studio'`| Origin of consent record | Compliance String |
| `consent_text_version` | `VARCHAR(20)` | No | `'v1.0'` | Version of legal disclaimer text displayed | Compliance String |
| `ip_address_hash` | `VARCHAR(64)` | No | None | SHA-256 hash of creator IP address | Audit Hash |
| `consented_at` | `TIMESTAMPTZ` | No | `NOW()` | Instant consent was affirmatively granted | Compliance Timestamp|
| `revoked_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant consent was withdrawn/disabled | Compliance Timestamp|

---

### 3.6. `notification_jobs`
**Purpose**: Durable PostgreSQL-backed state machine for scheduled birthday deliveries.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE) | Internal FK |
| `channel` | `VARCHAR(30)` | No | `'whatsapp'` | Channel: `'whatsapp'`, `'sms'`, `'email'` | Internal String |
| `status` | `VARCHAR(30)` | No | `'scheduled'` | `'scheduled'`, `'processing'`, `'sent'`, `'delivered'`, `'failed'`, `'cancelled'`, `'skipped_no_consent'` | Internal State |
| `scheduled_at_utc` | `TIMESTAMPTZ` | No | None | Exact target delivery instant in UTC | Scheduled Time |
| `recipient_timezone`| `VARCHAR(64)` | No | None | Snapshot of recipient IANA timezone | Timezone String |
| `attempt_count` | `INTEGER` | No | `0` | Number of execution attempts made | Worker Integer |
| `max_attempts` | `INTEGER` | No | `5` | Maximum retry limit | Worker Integer |
| `idempotency_key` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Unique key preventing duplicate provider calls | Internal UK |
| `failure_reason` | `TEXT` | Yes | `NULL` | Error summary if dispatch failed | Internal Audit |
| `locked_at` | `TIMESTAMPTZ` | Yes | `NULL` | Row-level locking instant during worker pickup | Worker Lock |
| `completed_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant job reached terminal state | Internal Timestamp |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Creation timestamp | Internal Timestamp |
| `updated_at` | `TIMESTAMPTZ` | No | `NOW()` | Last state transition timestamp | Internal Timestamp |

**Indexes**:
- `ix_notification_jobs_due`: `(status, scheduled_at_utc ASC)` WHERE `status IN ('scheduled', 'processing')`
- `ix_notification_jobs_universe`: `(universe_id, status)`

---

### 3.7. `notification_delivery_logs`
**Purpose**: Immutable audit log of individual provider API calls and webhook callbacks.

| Column | Type | Nullable | Default | Description & Constraints | Privacy Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key | Internal ID |
| `job_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `notification_jobs.id` (CASCADE) | Internal FK |
| `provider` | `VARCHAR(50)` | No | `'meta_whatsapp'` | Provider identifier | Internal String |
| `provider_message_id`| `VARCHAR(255)`| Yes | `NULL` | External message ID (e.g. `wamid.HBgL...`) | Provider Reference |
| `status` | `VARCHAR(30)` | No | None | `'accepted'`, `'sent'`, `'delivered'`, `'read'`, `'failed'` | Status String |
| `http_status_code` | `INTEGER` | Yes | `NULL` | HTTP response code from provider | Technical Audit |
| `raw_provider_response`| `JSONB` | Yes | `NULL` | Raw JSON response (sanitized of PII) | Technical Audit |
| `sent_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant provider accepted message | Technical Audit |
| `delivered_at` | `TIMESTAMPTZ` | Yes | `NULL` | Instant webhook confirmed delivery to device | Technical Audit |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Log creation timestamp | Technical Audit |

---

### 3.8. `content_reports`
**Purpose**: Captures user reports for objectionable or offensive wishes.

| Column | Type | Nullable | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE) |
| `reporter_ip_hash`| `VARCHAR(64)` | No | None | SHA-256 hash of reporting IP |
| `reason` | `VARCHAR(50)` | No | None | `'spam'`, `'harassment'`, `'offensive'`, `'other'` |
| `details` | `TEXT` | Yes | `NULL` | Optional explanation |
| `status` | `VARCHAR(30)` | No | `'pending'` | `'pending'`, `'reviewed'`, `'dismissed'`, `'actioned'` |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Report creation instant |
| `resolved_at` | `TIMESTAMPTZ` | Yes | `NULL` | Resolution instant |

---

### 3.9. `wish_reactions` (Future Scope Schema)
**Purpose**: Captures lightweight emoji reactions on wishes without schema refactoring.

| Column | Type | Nullable | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE) |
| `reaction_type`| `VARCHAR(20)` | No | None | `'heart'`, `'sparkles'`, `'cake'`, `'tears_of_joy'` |
| `client_fingerprint_hash` | `VARCHAR(64)` | No | None | SHA-256 hash of device/session identifier |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Reaction timestamp |

---

## 4. Cryptographic PII Protection Architecture

### 4.1. Dual-Key Encryption & Blind Indexing
To comply with India's DPDP Act 2023 and global privacy standards:
1. **Never Store Plaintext Phone Numbers**: Phone numbers are personal data. Storing plaintext numbers creates severe breach liability.
2. **Deterministic Search vs Ciphertext Security**:
   - Standard encryption (AES-GCM) produces unique ciphertext each time using random Initialization Vectors (IVs), making SQL `WHERE phone = :x` lookups impossible.
   - Traditional SHA-256 hashing alone is vulnerable to rainbow table attacks because phone number keyspaces are small ($\sim 10^{10}$ combinations).
3. **The Blind Index Solution**:
   - **`phone_number_encrypted`**: Encrypted with **AES-256-GCM** using a master encryption key (`FIELD_ENCRYPTION_KEY`). Payload format: `base64(iv + ciphertext + auth_tag)`.
   - **`phone_number_hash`**: Computed using **HMAC-SHA256** with an isolated blind index secret (`PHONE_BLIND_INDEX_KEY`):
     $$\text{Hash} = \text{HMAC-SHA256}(\text{E.164 Phone Number}, K_{\text{blind}})$$
   - This permits exact matching (`WHERE phone_number_hash = :hash`) for rate-limiting, duplicate detection, and moderation lookups without exposing or decrypting numbers.

---

## 5. Forward-Only Migration Sequencing

The database schema will evolve through sequential, non-destructive Alembic migrations:

```mermaid
flowchart LR
    M1["8f2d0a8563e6<br/>(Universes & Credentials)"] --> M2["3f6d1b95919e<br/>(Cloudinary Media)"]
    M2 --> M3["4b1e5a8721c0<br/>(Soundtracks)"]
    M3 --> M4["e3d8f1a7b9c2<br/>(DATE & Timezone - Current Head)"]
    M4 --> M5["Migration 5<br/>(birthday_wishes & wish_media)"]
    M5 --> M6["Migration 6<br/>(contributor_contacts & privacy)"]
    M6 --> M7["Migration 7<br/>(notification_settings, consents, jobs, logs)"]
    M7 --> M8["Migration 8<br/>(content_reports & indexes)"]
```

- **Zero-Downtime Execution**: Every migration specifies backwards-compatible defaults.
- **Rollback Discipline**: Every migration file defines symmetric `upgrade()` and `downgrade()` functions.
- **Data Safety**: Applied migrations `8f2d0a8563e6`, `3f6d1b95919e`, `4b1e5a8721c0`, and `e3d8f1a7b9c2` are permanent and immutable.
