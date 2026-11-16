# A Little Universe — Phase 5 Database Design
## Relational Schema, Media Isolation & Alembic Migration Sequence
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## 1. Entity-Relationship (ER) Architecture (Active Schema)

```mermaid
erDiagram
    UNIVERSES ||--o{ UNIVERSE_EDIT_CREDENTIALS : "authenticates"
    UNIVERSES ||--o| UNIVERSE_RECOVERY_CREDENTIALS : "recovers (lost key)"
    UNIVERSES ||--o{ UNIVERSE_MEDIA : "owns (creator gallery)"
    UNIVERSES ||--o| UNIVERSE_SOUNDTRACKS : "configures"
    UNIVERSES ||--o{ BIRTHDAY_WISHES : "contains"

    BIRTHDAY_WISHES ||--o{ WISH_MEDIA : "attaches (photos & audio)"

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
        BOOLEAN allow_wishes "default TRUE"
        BOOLEAN has_personal_voiceover "default FALSE"
        TEXT letter_voiceover_url
        TEXT letter_narration_cached_url
        VARCHAR letter_narration_hash
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    UNIVERSE_EDIT_CREDENTIALS {
        UUID id PK
        UUID universe_id FK
        VARCHAR token_hash "SHA-256 of Edit Key"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ revoked_at
    }

    UNIVERSE_RECOVERY_CREDENTIALS {
        UUID id PK
        UUID universe_id FK, UK
        VARCHAR recovery_key_hash "SHA-256 of Recovery Key"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ used_at
    }

    UNIVERSE_MEDIA {
        UUID id PK
        UUID universe_id FK
        VARCHAR media_type "photo | audio"
        VARCHAR storage_path
        VARCHAR caption
        INTEGER display_order
        VARCHAR cloudinary_public_id
        VARCHAR secure_url
        VARCHAR resource_type
        VARCHAR format
        INTEGER bytes
        INTEGER width
        INTEGER height
        FLOAT duration
        TIMESTAMPTZ created_at
    }

    UNIVERSE_SOUNDTRACKS {
        UUID id PK
        UUID universe_id FK, UK
        VARCHAR audio_source "builtin | upload"
        VARCHAR builtin_track_id
        UUID uploaded_media_id FK
        VARCHAR title
        VARCHAR artist
        FLOAT duration_seconds
        BOOLEAN is_enabled
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    BIRTHDAY_WISHES {
        UUID id PK
        UUID universe_id FK
        VARCHAR draft_token_hash UK "HMAC-SHA256(draft_token)"
        TEXT message
        VARCHAR display_name
        BOOLEAN is_anonymous "default FALSE"
        VARCHAR publication_status "draft | pending_approval | published | rejected | hidden"
        INTEGER display_order "default 0"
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
```

---

## 2. Table Specifications (Active Schema)

### 2.1. `birthday_wishes` (Active Feature 8)
**Purpose**: Stores community birthday messages contributed to a universe.

| Column | Type | Nullable | Default | Description & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE), Index |
| `draft_token_hash` | `VARCHAR(64)` | Yes | `NULL` | `HMAC-SHA256(draft_token, DRAFT_SECRET)`, UK Index |
| `message` | `TEXT` | No | None | Sanitized text message (2 to 1000 characters) |
| `display_name` | `VARCHAR(100)` | Yes | `NULL` | Name entered by contributor (NULL if anonymous) |
| `is_anonymous` | `BOOLEAN` | No | `FALSE` | When TRUE, display identity is a celestial pseudonym |
| `publication_status` | `VARCHAR(30)` | No | `'pending_approval'` | `'draft'`, `'pending_approval'`, `'published'`, `'rejected'`, `'hidden'` (Index) |
| `display_order` | `INTEGER` | No | `0` | Sequence order on public wall |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Submission timestamp |
| `updated_at` | `TIMESTAMPTZ` | No | `NOW()` | Last modification timestamp |
| `published_at` | `TIMESTAMPTZ` | Yes | `NULL` | Creator approval timestamp |

> [!IMPORTANT]
> **Zero Contact Data**: Notice that `birthday_wishes` collects **no phone numbers, email addresses, or IP addresses**. Zero PII is stored.

---

### 2.2. `wish_media` (Active Feature 8)
**Purpose**: Stores structured metadata for photos and voice notes attached to wishes.

| Column | Type | Nullable | Default | Description & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key |
| `wish_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `birthday_wishes.id` (ON DELETE CASCADE), Index |
| `media_type` | `VARCHAR(20)` | No | None | `'photo'` or `'audio'` |
| `url` | `TEXT` | No | None | Cloudinary secure delivery URL |
| `public_id` | `VARCHAR(255)` | No | None | Cloudinary asset ID for management and deletion |
| `duration_seconds` | `INTEGER` | Yes | `NULL` | Audio playback duration in seconds (capped at 60s) |
| `file_size_bytes` | `INTEGER` | No | None | File size (max 5 MB photo, 2 MB audio) |
| `display_order` | `INTEGER` | No | `0` | Sequence within wish card (max 3 photos) |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Upload timestamp |

---

### 2.3. `universe_recovery_credentials` (Active Feature 10)
**Purpose**: Stores hashed recovery credentials allowing universe deletion or credential recovery when the Secret Edit Key is lost.

| Column | Type | Nullable | Default | Description & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `GUID` (UUIDv4) | No | `uuid.uuid4` | Primary key |
| `universe_id` | `GUID` (UUIDv4) | No | None | FK $\to$ `universes.id` (ON DELETE CASCADE), UNIQUE, Index |
| `recovery_key_hash` | `VARCHAR(64)` | No | None | `SHA-256(recovery_key)` (Index) |
| `created_at` | `TIMESTAMPTZ` | No | `NOW()` | Generation timestamp |
| `used_at` | `TIMESTAMPTZ` | Yes | `NULL` | Timestamp of recovery or deletion usage |

---

### 2.4. `universes` Modifications (Active Features 6, 7 & 8)
The existing `universes` table will be extended with the following columns via migration:

| New Column | Type | Nullable | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `allow_wishes` | `BOOLEAN` | No | `TRUE` | Creator control to enable/disable new community wish submissions |
| `has_personal_voiceover` | `BOOLEAN` | No | `FALSE` | Indicates whether creator uploaded a personal letter voiceover |
| `letter_voiceover_url` | `TEXT` | Yes | `NULL` | Cloudinary URL for personal voiceover audio file |
| `letter_narration_cached_url` | `TEXT` | Yes | `NULL` | Cloudinary URL for cached AI-generated narration audio |
| `letter_narration_hash` | `VARCHAR(64)` | Yes | `NULL` | `SHA256(personal_message)` for AI narration cache invalidation |

---

## 3. Cancelled / Deferred Tables (Current Release)

The following tables previously outlined in Phases 5.0 and 5.0.1 are **OFFICIALLY CANCELLED** from the active schema for this release:
- ❌ `contributor_contacts`: CANCELLED (No phone number collection or OTP storage).
- ❌ `recipient_notification_settings`: CANCELLED (No WhatsApp delivery scheduling).
- ❌ `notification_consents`: CANCELLED (No WhatsApp third-party consent tracking).
- ❌ `notification_jobs`: CANCELLED (No background execution state machine).
- ❌ `notification_delivery_logs`: CANCELLED (No WhatsApp provider webhook logging).

---

## 4. Alembic Migration Execution Sequence

All migrations follow the repository's strict forward-only Alembic migration standard. Baseline head is verified at `e3d8f1a7b9c2`.

| Milestone | Migration File Name | Target Operations | Rollback Strategy |
| :--- | :--- | :--- | :--- |
| **Phase 5.1** | `xxxx_create_birthday_wishes_table.py` | Create `birthday_wishes` table; add `allow_wishes` column to `universes`. | Drop `birthday_wishes`; drop column `allow_wishes`. |
| **Phase 5.2** | `xxxx_create_wish_media_table.py` | Create `wish_media` table with foreign key cascade to `birthday_wishes`. | Drop `wish_media`. |
| **Phase 5.4** | `xxxx_create_universe_recovery_credentials.py` | Create `universe_recovery_credentials` table with foreign key cascade to `universes`. | Drop `universe_recovery_credentials`. |
| **Phase 5.5** | `xxxx_add_letter_audio_fields_to_universes.py` | Add `has_personal_voiceover`, `letter_voiceover_url`, `letter_narration_cached_url`, `letter_narration_hash` to `universes`. | Drop added columns. |

---
*End of Phase 5 Master Database Design Document*
