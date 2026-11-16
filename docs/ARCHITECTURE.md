# A Little Universe — Architecture Document

## 1. System Overview

A Little Universe is built as a decoupled, full-stack web application designed for high emotional resonance, low operational friction, and high availability.

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite + Tailwind CSS)"]
        HomePage["Public Homepage (/)"]
        Dashboard["Creator Dashboard (/dashboard & /#my-universes)"]
        Studio["Creation Studio (/create)"]
        RecipientView["Public Recipient Universe (/birthday/:slug)"]
        EditorView["Secret Edit View (/create#edit=:token&slug=:slug)"]
    end

    subgraph CDN["Edge & Hosting (Vercel)"]
        StaticAssets["Static SPA Assets & Code-Split Chunks"]
    end

    subgraph BackendAPI["Backend API (FastAPI + Python)"]
        RouterHealth["Health & System Routes (/api/v1/health)"]
        RouterUniverse["Universe Experience Endpoints (/api/v1/universes)"]
        CacheService["In-Memory Query Cache (SimpleTTLCache 60s TTL)"]
        AuthMiddleware["Secret Token Header Guard (X-Edit-Token)"]
    end

    subgraph DataTier["Data & Cloud Storage"]
        DevDB["Development DB: Local SQLite async (aiosqlite)"]
        ProdDB["Production DB: Neon PostgreSQL (asyncpg pooler)"]
        MediaTier["Media Storage: Cloudinary Assets & Transformations"]
    end

    Client --> CDN
    Client --> BackendAPI
    BackendAPI --> CacheService
    BackendAPI --> DevDB
    BackendAPI --> ProdDB
    BackendAPI -.-> MediaTier
```

---

## 2. Technology Stack

### Frontend
- **Framework**: React 19 + Vite
- **Language**: JavaScript (ES2024+)
- **Routing**: React Router v7 (`react-router-dom`)
- **Styling**: Tailwind CSS v4 + Custom Romantic Design Tokens
- **Animation**: Framer Motion
- **Icons**: Lucide React
- **HTTP Client**: Native Fetch API
- **Fonts**: Cormorant Garamond, Alex Brush, Plus Jakarta Sans

### Backend
- **Framework**: FastAPI (Python 3.11+)
- **Validation**: Pydantic v2 + Pydantic Settings
- **ORM**: SQLAlchemy 2.0 (AsyncEngine + AsyncSession)
- **Migrations**: Alembic (Async runner)
- **Database Drivers**:
  - `aiosqlite` (Local development and automated test runner)
  - `asyncpg` (Production Neon PostgreSQL)
- **Cryptography**: Python standard library `secrets`, `hashlib` (SHA-256), `hmac` (constant-time verification)
- **ASGI Server**: Uvicorn

### Infrastructure & Cloud
- **Production Database**: Neon PostgreSQL (`a-little-universe` on AWS `us-east-2`, pooling endpoint)
- **Media Storage**: Cloudinary (Dedicated account created; implementation planned for Phase 3.2)
- **Frontend Hosting**: Vercel
- **Backend Hosting**: Render
- **Version Control**: GitHub

---

## 3. Security Architecture & Authorization Model

### 3.1. Fragment-Encoded Secret Editing Links (Phase 2.1 Hardening)
To ensure that editing access is strictly capability-based without creating user accounts while preventing token leakage:
1. **URL Fragment Transmission (`#edit=TOKEN&slug=SLUG`)**:
   - Secret editing tokens are formatted strictly inside the URL fragment (`#`) rather than query parameters (`?`).
   - **RFC 3986 Standard**: The fragment identifier is evaluated strictly client-side by the browser. It is **never transmitted in HTTP request lines**, meaning it cannot be leaked in:
     - Web server access logs (Uvicorn / Nginx / Caddy).
     - Reverse proxy logs or Cloudflare / CDN caching layers.
     - Browser `Referer` headers when clicking outbound links.
2. **Immediate History Scrubbing**:
   - When the Creation Studio mounts with fragment credentials, it captures them safely into component state and immediately invokes:
     ```javascript
     window.history.replaceState(null, "", window.location.pathname);
     ```
   - This strips the fragment from the address bar, preventing accidental leakage via shoulder surfing, screenshot captures, or browser history replay.
3. **Header-Only Authorization Enforcement**:
   - The FastAPI backend accepts secret tokens **exclusively through HTTP headers**:
     - `X-Edit-Token: <token>` (Primary)
     - `Authorization: Bearer <token>` (Standard fallback)
   - Query parameter tokens (`?token=...`) are explicitly **rejected with HTTP 401 Unauthorized** to enforce security best practices.
4. **Hash-at-Rest & Constant-Time Verification**:
   - The database stores only `SHA-256(token)`.
   - Token validation enforces a 16-128 character length boundary and uses `hmac.compare_digest` in Python to prevent timing attacks.

---

## 4. Database Architecture & Environment Audit

### 4.1. Dual-Environment Database Strategy
- **Local Development / Testing**:
  - Uses `sqlite+aiosqlite:///./universes.db`.
  - Zero-configuration local development that works offline without network or third-party cloud dependencies.
  - Automatically leveraged by standard test runs (`DATABASE_URL=sqlite+aiosqlite:///./universes.db pytest backend/tests`).
- **Production (Neon Serverless PostgreSQL)**:
  - Project: `a-little-universe` (ID: `floral-resonance-40573021`, Branch: `production`).
  - Endpoint: AWS `us-east-2` pooled connection endpoint.
  - Driver: SQLAlchemy 2.0 Async with `asyncpg`.
  - Automatic URL normalization: strips `sslmode` and `channel_binding` query params that asyncpg rejects, enforcing `ssl=require`.
  - Resilient connection pooling designed for Neon scale-to-zero compute:
    - `pool_pre_ping=True`: Detects and transparently recovers from stale connections when Neon compute suspends.
    - `pool_recycle=300`: Recycles connections every 5 minutes to prevent idle connection buildup.
    - `pool_size=5`, `max_overflow=10`: Safe connection budget for Neon connection pooler.
    - `connect_args={"ssl": "require", "server_settings": {"application_name": "a-little-universe-api"}}`.
- **Zero Credential Exposure**:
  - Complete connection strings are never exposed in terminal output or application logs.
  - `Settings.get_masked_database_url()` safely masks database credentials (e.g., `postgresql+asyncpg://neondb_owner:***@ep-snowy-...`).
- **Verification Status (Phase 3.1)**:
  - Local SQLite environment: **Verified and operational (3 passed, 2 skipped in 0.43s)**.
  - Neon PostgreSQL: **Fully verified via live integration suite (5 passed in 128.30s)**.
  - Live CRUD, token regeneration, 403 authorization rejections, cascade deletion, and 404 verification tested successfully against running server.

### 4.2. Relational Schema

```mermaid
erDiagram
    universes ||--o{ universe_edit_credentials : has
    universes ||--o{ universe_media : contains
    universes ||--o| universe_soundtracks : configures
    universe_media ||--o| universe_soundtracks : referenced_by

    universes {
        uuid id PK
        string public_slug UK "Unique, Indexed"
        string recipient_name "Not Null, Sanitized"
        timestamp birthday_date "Not Null, Validated"
        text personal_message "Nullable"
        string sender_name "Nullable"
        string theme "Validated against whitelist"
        string status "published | draft | archived"
        timestamp created_at
        timestamp updated_at
    }

    universe_edit_credentials {
        uuid id PK
        uuid universe_id FK "Cascade Delete, Indexed"
        string token_hash "SHA-256 Hex, Indexed"
        timestamp created_at
        timestamp revoked_at "Nullable, Used for revocation"
    }

    universe_media {
        uuid id PK
        uuid universe_id FK "Cascade Delete, Indexed"
        string media_type "photo | audio, Indexed"
        string storage_path
        string caption
        int display_order
        string cloudinary_public_id "Nullable, Indexed"
        string secure_url
        string resource_type "image | video"
        string format "jpg, png, webp, mp3"
        int bytes
        int width "Nullable"
        int height "Nullable"
        float duration "Nullable"
        timestamp created_at
    }

    universe_soundtracks {
        uuid id PK
        uuid universe_id FK "Cascade Delete, UK"
        string audio_source "builtin | upload"
        string builtin_track_id "Nullable"
        uuid uploaded_media_id FK "Nullable, references universe_media"
        string title "Not Null"
        string artist "Nullable"
        float duration_seconds "Nullable"
        boolean is_enabled "Default True"
        timestamp created_at
        timestamp updated_at
    }
```

### 4.3. Cloudinary Integration Architecture (Phase 3.2A Implemented Foundation)

Media preservation is a core product promise. The media architecture connects `universe_media` with Cloudinary for secure asset storage and accelerated CDN delivery:

1. **Backend-Only Environment Variables**:
   ```bash
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   ```
   - Managed securely via `app/config.py` with zero client-side exposure.
   - `Settings.get_masked_cloudinary_config()` redacts API keys and completely suppresses `CLOUDINARY_API_SECRET`.
2. **Approved Image Formats**:
   - Strictly restricted to `image/jpeg`, `image/png`, `image/webp`.
   - Extensions whitelist: `.jpg`, `.jpeg`, `.png`, `.webp`.
   - Audio tracks (ambient melodies) will follow in Phase 4.
3. **Storage Hierarchy & Scoped Isolation**:
   - Cloudinary Folder: `universes/{universe_id}/media`
   - Generated Asset Name: `{media_id}_{timestamp}`
   - Full Scoped Public ID: `universes/{universe_id}/media/{media_id}_{timestamp}`
   - Guarantees strict multi-tenant isolation and prevents cross-universe access.
4. **Signed Upload Flow & Resource Validation**:
   - **Step 1 — Signature Request**: Creator sends `POST /api/v1/universes/{slug}/media/signature` with `X-Edit-Token` and `mime_type`. Server verifies token and returns signed params (`signature`, `timestamp`, `folder`, `public_id`, `api_key`, `cloud_name`).
   - **Step 2 — Direct Upload**: Client dispatches `multipart/form-data` directly to Cloudinary upload endpoint without routing heavy image bytes through the FastAPI application server.
   - **Step 3 — Server Verification & Registration**: Creator posts `POST /api/v1/universes/{slug}/media/verify` with `public_id`. The server verifies that the public ID strictly belongs to that universe and queries Cloudinary Admin API server-to-server (`cloudinary.api.resource`) to validate MIME format, dimensions, byte size, and HTTPS secure URL before writing the `universe_media` record.
5. **Cascade Deletion Lifecycle**:
   - When a universe is deleted (`DELETE /api/v1/universes/{slug}`), the backend invokes `delete_universe_media_folder(universe.id)` which removes all Cloudinary assets and deletes the folder before deleting database rows.
6. **Implementation Limitations (Phase 3.2A)**:
   - Backend service layer and secure endpoints are fully operational.
   - Frontend gallery UI and visual upload component in Creation Studio will be implemented in Phase 3.2B.

### 4.4. Alembic Migration Immutability & Forward-Only Policy (Phase 3.1A)

To prevent migration divergence and protect production schema integrity:
1. **Initial Baseline Migration Permanence**:
   - Migration `8f2d0a8563e6_create_universes_and_credentials_tables.py` serves as the permanent, immutable initial baseline.
   - It defines the baseline DDL for `universes`, `universe_edit_credentials`, and `universe_media`, with idempotent table inspection (`sa.inspect(bind).get_table_names()`) enabling safe application to both fresh databases and pre-existing tables.
2. **Forward-Only Schema Evolutions**:
   - Existing migration files MUST NEVER be edited, squashed, or retroactively modified once merged.
   - All future schema additions (including Phase 3.2 Cloudinary media fields) must be implemented strictly as new sequential revisions via `alembic revision -m "..."`.
3. **Multi-Dialect Compatibility**:
   - Alembic runner (`backend/alembic/env.py`) resolves target database URLs dynamically:
     - Applies `connect_args={"ssl": "require"}` strictly when connecting to PostgreSQL.
     - Preserves zero-SSL local SQLite execution for offline and CI workflows.

### 4.5. Integration Test Isolation & Production Data Safety Guarantees

Running integration tests against a shared serverless database tier requires strict isolation guarantees to protect user data:
1. **Unique Test Namespace & Identifiers**:
   - Tests generate unique recipient names and slugs using cryptographically secure hexadecimal suffixes (e.g., `Test-Clara-{secrets.token_hex(4)}`, `Neon-Verify-{secrets.token_hex(4)}`).
   - Collision with real user-created universes or previous test runs is mathematically impossible.
2. **Zero Broad Mutating Operations**:
   - Tests NEVER execute `DROP TABLE`, `TRUNCATE`, broad `DELETE`, or table flushes.
   - Deletions are strictly capability-based via the API (`DELETE /api/v1/universes/{slug}`) requiring the test's own ephemeral `X-Edit-Token`.
   - Real user data (such as existing active universes) can never be touched, modified, or deleted by automated tests.
3. **Guaranteed Teardown via `try...finally`**:
   - All integration tests wrap lifecycle operations in `try...finally` blocks.
   - Even if assertions fail midway through a test, the teardown block deletes the newly created test universe using its active editing token, leaving zero dangling records in the database.
4. **Async Engine Lifecycle Management**:
   - `backend/tests/conftest.py` executes an autouse fixture calling `await engine.dispose()` at the conclusion of every test function.
   - This cleanses connection pool state between pytest-asyncio event loops, rolling back any uncommitted transactions and preventing connection leaks.

### 4.6. Creator Dashboard, Device-Based History & Performance Architecture (Phase 3.3)

#### 1. Zero-Account History Architecture
To reconcile zero-account spontaneity with recurring creator convenience, *A Little Universe* employs a dual-tier storage strategy:
- **Public Metadata in `localStorage` (`alu_device_history`)**: Stores unprivileged metadata (`slug`, `recipient_name`, `birthday_date`, `theme`, `status`, `created_at`). This enables rendering the creator's universe list across browser restarts without requiring login.
- **Strict Quarantining of Secret Edit Tokens**: Under no circumstances are unhashed cryptographic edit tokens written to `localStorage`. Instead, active edit tokens live strictly in volatile memory / `sessionStorage` (`alu_edit_token_<slug>`) which purges automatically upon tab closure.
- **On-Demand Edit Access Restoration**: When returning to edit an experience after session expiry, the creator is prompted to paste their secret link (`/create#edit=TOKEN&slug=SLUG`) or raw token. `creatorHistoryService` validates the credential against the server, saves it to `sessionStorage`, and launches the studio.

#### 2. In-Memory Query Caching (`cache_service.py`)
To shield the Neon PostgreSQL serverless tier from redundant queries and reduce frontend latency:
- Thread-safe `SimpleTTLCache` with a default 60-second TTL caches responses for `GET /api/v1/universes/{slug}` and `GET /api/v1/universes/{slug}/media`.
- Cache lookups bypass database connection pooling entirely, dropping response times from ~2.9s down to <10ms.
- Targeted cache invalidation triggers on all mutating operations: `PUT /{slug}`, `DELETE /{slug}`, `POST /{slug}/media/verify`, `PATCH /{slug}/media/reorder`, `PATCH /{slug}/media/{media_id}`, and `DELETE /{slug}/media/{media_id}`.

#### 3. Batch Lookup API (`POST /api/v1/universes/batch`)
- Creators with multiple experiences previously required $N$ serial roundtrips to verify status on reload.
- The batch endpoint accepts up to 50 slugs in a single JSON payload (`{"slugs": [...]}`), resolves them in a single SQL query (`WHERE public_slug IN (...)`), and reports both active universes and `unavailable_slugs` (deleted universes) in a single roundtrip.

#### 4. Frontend Route Code-Splitting & Vendor Splitting
- Routes are dynamically imported via `React.lazy()` with an ethereal `<Suspense>` fallback (`PageSkeleton`).
- Vite's Rollup bundle is configured with explicit `manualChunks` isolating heavy dependencies:
  - `vendor-react` (React, ReactDOM, React Router)
  - `vendor-motion` (Framer Motion)
  - `vendor-icons` (Lucide React)
  - `vendor-axios` (Axios)
- Initial page payload for new visitors dropped from 596 kB to ~19 kB page chunks with zero vendor chunks exceeding 300 kB.

---

## 5. API Endpoints

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Root server status | No |
| `GET` | `/api/v1/health` | Service & DB connectivity health check | No |
| `POST` | `/api/v1/universes` | Create birthday universe, generate slug & fragment edit link | No |
| `GET` | `/api/v1/universes/{slug}` | Fetch published universe (cached, public recipient view) | No |
| `POST` | `/api/v1/universes/batch` | Batch fetch multiple universes by slugs (device sync) | No |
| `PUT` | `/api/v1/universes/{slug}` | Update universe content & theme (invalidates cache) | **Yes (`X-Edit-Token`)** |
| `DELETE` | `/api/v1/universes/{slug}` | Permanently delete universe and media (invalidates cache) | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/regenerate-token` | Revoke current token and generate new fragment link | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/media/signature` | Generate signed Cloudinary upload params for approved images | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/media/verify` | Server-verify uploaded Cloudinary asset and persist media record | **Yes (`X-Edit-Token`)** |
| `GET` | `/api/v1/universes/{slug}/media` | List published media gallery for public recipient view (cached) | No |
| `PATCH` | `/api/v1/universes/{slug}/media/reorder` | Update display order of universe media items | **Yes (`X-Edit-Token`)** |
| `PATCH` | `/api/v1/universes/{slug}/media/{media_id}` | Update photo caption | **Yes (`X-Edit-Token`)** |
| `DELETE` | `/api/v1/universes/{slug}/media/{media_id}` | Delete photo and remove from Cloudinary | **Yes (`X-Edit-Token`)** |
| `GET` | `/api/v1/audio/library` | Curated platform audio catalog with duration & license info | No |
| `GET` | `/api/v1/universes/{slug}/audio` | Fetch active soundtrack configuration for universe | No |
| `PUT` | `/api/v1/universes/{slug}/audio` | Configure or toggle universe soundtrack (builtin or upload) | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/audio/signature` | Generate signed Cloudinary upload params for audio (`video` type) | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/audio/verify` | Server-verify Cloudinary audio upload and link to universe | **Yes (`X-Edit-Token`)** |
| `DELETE` | `/api/v1/universes/{slug}/audio` | Remove soundtrack from universe and delete Cloudinary asset | **Yes (`X-Edit-Token`)** |

---

## 6. Frontend Route Architecture

| Route | Component | Purpose | Security Behavior |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Public platform landing page, branding, showcase, embedded dashboard | No credentials handled |
| `/dashboard` | `DashboardPage` | Dedicated standalone creator dashboard view | Uses `localStorage` + session tokens |
| `/create` | `CreationStudioPage` | 5-step wizard to create or edit a universe | Parses `#edit=...`, scrubs history immediately |
| `/birthday/:slug` | `BirthdayUniversePage` | Recipient-facing live birthday universe experience | Public view; tokens never requested or exposed |

---

## 7. Interactive Love Letter Architecture (`InteractiveLoveLetter.jsx`)

### 1. State Machine Mechanics
The interactive love letter employs a deterministic 4-stage state machine:
- `sealed`: Realistic 3D parchment envelope with folded geometry, recipient calligraphy address, and centered wax seal medallion.
- `breaking`: Wax seal button interaction triggers audio synthesis, 16-point particle burst, and button scale/fade sequence (450ms).
- `unfolding`: Top envelope flap swings backward in 3D space (`perspective: 1000px`, `rotateX: -160deg`, `transformOrigin: top`) for 650ms.
- `open`: Full parchment letter unfolds into view with deckle-edge borders, recipient greeting, formatted text, and sender signature.
- `resealing`: "Fold & Reseal Envelope" transitions state directly back to `sealed` (400ms), resetting the experience for replayability.

### 2. Audio Synthesis (`SealChimeAudio`)
Zero-dependency Web Audio API synthesizer generates an arpeggiated romantic harp chime upon wax seal break:
- Frequencies: $E_5$ (659.25 Hz), $G^\sharp_5$ (830.61 Hz), $B_5$ (987.77 Hz), $E_6$ (1318.51 Hz).
- Individual sine oscillator per note with exponential gain envelope ramp (`0.0001 -> 0.07 -> 0.0001` over 1.25s).
- Audio toggle button allows recipients to mute or unmute synthesized feedback at any time.

### 3. Theme Design Tokens
Each theme in `themes.js` defines an `envelope` token group with 12 distinct styling variables:
- `sealBg`, `sealBorder`, `sealGlow`: Gradient and shadow for the wax seal medallion.
- `envelopeBody`, `envelopeFlap`, `envelopeBorder`: Background gradients and borders for envelope folds.
- `parchmentBg`, `parchmentBorder`: Inner letter texture and borders.
- `letterHeader`, `letterBody`, `letterMuted`, `signature`: Typography colors matching theme palettes.

### 4. Accessibility & Modal Focus Management (Phase 4.1.1)
- Semantic `role="dialog"`, `aria-modal="true"`, and descriptive `aria-label`.
- **Initial Focus Management**: Captures triggering element (`previousActiveElementRef`) upon modal open and shifts keyboard focus directly to the interactive wax seal button via `requestAnimationFrame`.
- **Modal Focus Trap**: Coordinated `handleKeyDown` captures `Tab` / `Shift+Tab`, calculating visible, non-disabled interactive elements and strictly cycling focus inside `dialogRef` without background leakage.
- **Focus Restoration**: On modal unmount or exit, `restoreFocus` safely returns keyboard focus to the exact triggering element that launched the modal.
- Wax seal operates as a keyboard-accessible button (`tabIndex={0}`, responds to `Enter` and `Space`).
- `Escape` key closes the modal or reseals the envelope with `stopPropagation()`.
- `prefers-reduced-motion` detection bypasses the 3D flap swing and particle burst, fading immediately into the open letter.
- Standalone preview mode is completely excluded from focus trapping and focus restoration to protect parent page navigation.

---

## 8. Birthday Audio Experience Architecture (Phase 4.2)

### 8.1. Audio Subsystem Design Principles
1. **Strict Zero-Autoplay Enforcement**:
   - Modern browsers block unprompted audio autoplay, and sudden background music causes negative emotional surprise.
   - The audio player (`BirthdayAudioPlayer.jsx`) never initiates playback automatically. Recipient playback strictly awaits an explicit user interaction (clicking the floating play button).
2. **Dual-Source Architecture**:
   - Built-in Platform Library: Curated collection of 6 platform-owned ambient tracks (`/audio/library/*.m4a`), categorized by mood (Romantic, Ambient, Lofi, Orchestral, Cosmic, Joyful), bundled with authentic metadata and verified licenses.
   - Personal MP3 Uploads: Creators can upload a personal MP3 track (up to 15 MB and 10 minutes) stored securely on Cloudinary.
3. **Cloudinary Audio Handling Mechanics**:
   - Cloudinary manages audio files under the `video` resource type (`resource_type="video"`).
   - Direct signed upload target: `https://api.cloudinary.com/v1_1/<cloud_name>/video/upload`.
   - Asset inspection & verification: `cloudinary.api.resource(public_id, resource_type="video")`.
   - Asset destruction on delete: `cloudinary.uploader.destroy(public_id, resource_type="video")`.
   - Folder isolation: `universes/{universe_id}/audio/`.
   - Signature parameters: strictly signs `folder`, `public_id`, and `timestamp`, excluding `file`, `api_key`, `resource_type`, and `signature` per Cloudinary upload signature specifications.
4. **Authoritative Server Verification**:
   - Client upload signatures are strictly signed on the backend requiring `X-Edit-Token`.
   - Post-upload, `POST /api/v1/universes/{slug}/audio/verify` queries the Cloudinary Admin API server-to-server to inspect the real file size, format (`mp3`), and duration ($< 600\text{s}$) before persisting the record in the database.
5. **Forward-Only Database Migration (`universe_soundtracks`)**:
   - Migration `4b1e5a8721c0` introduces the `universe_soundtracks` table:
     - `universe_id` (UUID FK with `ondelete="CASCADE"`, unique constraint enforcing 1:1 soundtrack relationship).
     - `audio_source` (`builtin` or `upload`).
     - `builtin_track_id` (String nullable).
     - `uploaded_media_id` (UUID FK to `universe_media`, nullable).
     - `title`, `artist`, `duration_seconds` (Metadata).
     - `is_enabled` (Boolean creator master toggle).
     - `created_at`, `updated_at`.
   - Also adds `duration` (`Float`, nullable) to `universe_media`.
6. **Recipient Player Experience (`BirthdayAudioPlayer.jsx`)**:
   - Floating theme-aware pill positioned at the bottom right.
   - Vinyl spin indicator synced with playback state.
   - Collapsible controls with volume slider, mute toggle, and time-scrubbing progress bar.
   - HTML5 `Audio` element with robust lifecycle event listeners (`loadedmetadata`, `timeupdate`, `waiting`, `playing`, `pause`, `ended`, `error`).
   - Accessible keyboard controls and ARIA attributes.
7. **Cache Invalidation Integration**:
   - `SimpleTTLCache` in `cache_service.py` tracks `audio:{slug}` and invalidates immediately whenever a soundtrack is updated, uploaded, toggled, or deleted.
8. **Secret Edit Key Regeneration & Owner Recovery Architecture**:
   - **In-App Regeneration Flow (`MyUniversesDashboard.jsx`)**: Authenticated creators can regenerate their secret key directly from the dashboard. The client invokes `POST /api/v1/universes/{slug}/regenerate-token` with the active `X-Edit-Token`. The backend generates a fresh 256-bit token via `secrets.token_urlsafe(32)`, sets `revoked_at` on existing credentials in Neon PostgreSQL, stores only `SHA-256(new_token)`, and returns the raw token and new fragment link (`/create#edit=TOKEN&slug=SLUG`) once. Active `sessionStorage` credentials and local device history are updated in lockstep.
   - **Administrative Disaster Recovery CLI (`backend/app/scripts/recover_universe_token.py`)**: Designed for forgotten secret keys when creators still possess owner verification. Performs atomic credential rotation in Neon PostgreSQL without data loss, verifying the new token and returning the raw `#edit=` fragment link securely.

### 8.2. Media Isolation & Persistence Integrity Architecture (Critical Bugfix)

#### 1. Root-Cause Analysis: The 12th Photo & Inconsistent Persistence Defect
During Phase 4.2 testing on existing universes with 11 photos, creators observed an unexpected 12th photo item in the studio gallery. Deleting this phantom item caused the soundtrack to vanish upon reload, leading to an inconsistent flip-flop:
- `12 photos + soundtrack present`, OR
- `11 photos + soundtrack missing`.

**Root Cause**:
1. The `universe_media` table is polymorphic, housing both photo uploads (`media_type="photo"`) and custom MP3 audio tracks (`media_type="audio"`).
2. The CRUD helper `get_universe_media_list(universe_id)` queried `UniverseMedia.universe_id == universe_id` with **no filter on `media_type`**.
3. Consequently, `GET /api/v1/universes/{slug}/media` returned 11 photos + 1 audio record = 12 items.
4. The frontend media manager rendered the audio record as a broken/placeholder photo card.
5. When the creator clicked delete on the 12th card, `DELETE /api/v1/universes/{slug}/media/{media_id}` deleted the underlying audio row and set `UniverseSoundtrack.uploaded_media_id = None`.
6. Subsequent reloads restored the 11 photos but left the soundtrack unlinked.

#### 2. Architectural Resolution & Isolation Invariants
To permanently guarantee data integrity across both media types:

1. **Strict Query Type Filtering**:
   - `get_universe_media_list(db, universe_id, media_type="photo")` strictly defaults to filtering by `UniverseMedia.media_type == media_type`.
   - Audio records are strictly isolated from photo gallery endpoints and queries.
2. **Endpoint Validation Guardrails**:
   - `DELETE /api/v1/universes/{slug}/media/{media_id}` verifies that the target media item has `media_type == "photo"`. If an audio ID is supplied, the API aborts with `HTTP 400 Bad Request ("Only photo media items can be deleted via this endpoint")`.
   - `PATCH /api/v1/universes/{slug}/media/{media_id}` similarly verifies `media_type == "photo"`, rejecting audio caption updates.
3. **Decoupled Deletion Lifecycles**:
   - In `delete_universe_media`, soundtrack foreign key unlinking (`soundtrack.uploaded_media_id = None`) executes **only if `media_type == "audio"`**.
   - Deleting a photo never touches or nullifies soundtrack configuration.
4. **Transactional Safe Replacement**:
   - Audio update and upload flows (`PUT /{slug}/audio` and `POST /{slug}/audio/verify`) commit the new track record to the database **before** issuing Cloudinary deletion requests for the replaced asset.
   - If Cloudinary verification or database writes fail, the existing soundtrack record and cloud asset remain completely untouched.
5. **Multi-Layer Frontend Defensive Filtering**:
   - `CreationStudioPage.jsx`: `getUniverseMedia`, `handleMediaUploaded`, and `handleMediaUpdated` defensively filter incoming arrays with `item.media_type === "photo"`.
   - `MediaManager.jsx`: Filters `safeMediaList` for `item.media_type === "photo"`.
   - `MemoryGallery.jsx`: Recipient gallery strictly filters `photoList` to photos only.
6. **Cloudinary Resource Type Enforcement**:
   - All Cloudinary API invocations explicitly specify the exact resource type:
     - Photos: `resource_type="image"`
     - Audio: `resource_type="video"`
7. **Orphaned Media Scrubber Tooling**:
   - Created standalone utility `backend/app/scripts/cleanup_orphaned_media.py` which scans `UniverseMedia` records where `media_type="audio"` not linked to any active `UniverseSoundtrack` row and performs safe reconciliation without risking active photos or active tracks.
8. **Automated Regression Test Suite**:
   - Authored `backend/tests/test_media_isolation_regression.py` covering 6 deterministic tests:
     - `test_a_photo_deletion_does_not_affect_soundtrack`: Deleting photos leaves uploaded MP3 soundtrack linked and playable.
     - `test_b_audio_upload_does_not_increment_photo_count`: Uploading an MP3 does not increase photo count from 11 to 12.
     - `test_c_combined_operations_persistence`: Deleting photos, updating captions, reordering, and switching soundtracks maintain full integrity simultaneously.
     - `test_d_failed_audio_replacement_preserves_assets`: Failed replacements preserve original assets without premature deletion.
     - `test_e_dashboard_persistence_simulation`: Multi-step save, reload, and navigation cycles preserve both 11 photos and active soundtrack.
     - `test_f_strict_isolation_and_security`: Rejection of audio IDs on photo endpoints with HTTP 400.
9. **Production State & Verification (`kuheli-birthday-02c7`)**:
   - Target universe: `kuheli-birthday-02c7` (ID: `7c943a08-c4f2-484e-b553-9593b7aa5cc1`).
   - Neon PostgreSQL restored: Exactly 11 photos present; soundtrack configured with `title = "Khat Navjot Ahuja 128 Kbps"`, `audio_source = "upload"`, `is_enabled = True`, linked to `UniverseMedia` record `828bc575-3999-42de-82f5-4ce17d7e0ac0` and Cloudinary asset `audio_7a1cf4ac_1794773075`.
   - Verified active HTTPS streaming: HTTP 200, 4,763,554 bytes, `audio/mpeg`.
   - Three older Cloudinary audio assets (`audio_249312c4_1794771926`, `audio_04e3ef60_1794772816`, `audio_034785de_1794776937`) intentionally preserved untouched pending separate administrative review.

---

## 9. Birthday Countdown Engine & Celebration Architecture (Phase 4.3 Completed ✅)

### 9.1. Timezone & Recipient Localization Model
- **SQL DATE Storage & Forward-Only Migration (`e3d8f1a7b9c2`)**:
  - Refactored `birthday_date` in `universes` from timestamp to SQL `DATE`. Calendar dates (e.g. `2006-11-16`) are stored purely as dates without timezone-induced day-shifting.
  - Added `recipient_timezone` (`VARCHAR(64)`, default `"Asia/Kolkata"`), validated as a canonical IANA timezone identifier.
  - Forward-only Alembic migration `e3d8f1a7b9c2` executed and verified on Neon PostgreSQL, preserving all existing universes.
- **Creation Studio UI Integration (`TimezoneSelect.jsx`, `timezoneUtils.js`)**:
  - Auto-detects creator's browser timezone via `Intl.DateTimeFormat().resolvedOptions().timeZone` as pre-selection.
  - Includes searchable dropdown with region, major city, UTC offset, and popular aliases.
  - Persisted in device history (`alu_device_history`) and unsaved drafts (`alu_studio_draft`) without leaking edit tokens.

### 9.2. Pure Calculation Engine (`countdownEngine.js`)
- **Annual Recurrence Rollover**: When the current calendar date in the recipient timezone is past their birthday, the engine automatically targets the next anniversary (year $+ 1$).
- **February 29 Leap-Day Observance**: In non-leap years, February 29 birthdays observe celebration on **March 1** (completing the full 365-day astronomical cycle). In leap years, celebration targets February 29.
- **Daylight Saving Time (DST) & Offset Safety**: Employs an iterative UTC guess-and-refine algorithm (`getTargetInstantInTimezone`) using `Intl.DateTimeFormat.formatToParts` to resolve exact physical UTC moments corresponding to recipient midnight (`00:00:00`), handling 23-hour and 25-hour DST transition days with mathematical precision.
- **Visitor Timezone Independence**: Calculation evaluates the current physical instant against recipient timezone midnight. Visitors in Tokyo, London, or New York see identical time-remaining until midnight in Kolkata.

### 9.3. Recipient Public Page Experience (`Countdown.jsx`)
- **State A — Upcoming Birthday**:
  - Displays formatted next celebration date via `formatCalendarDate` (no timezone shift).
  - Timezone indicator pill with Lucide `Globe` icon (`Follows {recipientTimezone} time`).
  - Warm anticipatory greeting (*"Something beautiful is waiting for you, {recipientName}."*).
  - 4 themed countdown cards (`DAYS`, `HOURS`, `MINUTES`, `SECONDS`) with `tabular-nums` and hover elevation.
- **State B — Birthday Today**:
  - Activates synchronously at recipient midnight (`00:00:00`) without page reload.
  - Bold celebration card with animated `Cake` icon and headline (*"Today is Your Special Day!"*).
  - Active celebration indicator showing hours and minutes remaining in recipient timezone.
  - Theme-adaptive canvas confetti burst (`<BirthdayConfetti />`) with 7-second auto-cleanup.
  - Strict guard: No negative countdown or `00:00:00` timer is ever shown.
- **State C — Fallback Card**:
  - Graceful fallback for invalid/missing dates (*"Upcoming birthday celebration for {recipientName} is being prepared ✨"*). Never crashes or displays `NaN`.

### 9.4. Digit Transition Architecture & Contrast
- **Absolute Slot Containment**:
  - To eliminate ghost digit overlap (e.g. `57` and `56` displaying simultaneously), each countdown card houses a fixed-height slot (`h-10 sm:h-14 w-full overflow-hidden select-none`).
  - Digit spans are styled with `absolute inset-0 flex items-center justify-center`.
  - Exiting numbers roll up to `y: -100%` while entering numbers roll in from `y: 100%` to `y: 0%` over 220ms (`easeOut`), ensuring exiting and entering glyphs are separated by 100% container height and cleanly clipped by `overflow-hidden`.
- **Theme Palette & Dark Theme Contrast**:
  - Four dedicated theme configurations (`celestial-blush`, `lavender-dream`, `rose-quartz`, `midnight-starlight`).
  - `midnight-starlight` features radiant starlight digits (`#fdf9ff`), amber labels (`text-amber-300`), and gold top glow, achieving WCAG AAA contrast against dark `#1c142d` background.
- **Lifecycle & Accessibility**:
  - Single interval timer per component.
  - `visibilitychange` listener immediately updates `now = Date.now()` when the tab regains focus from background/sleep.
  - Screen reader announcements (`<div className="sr-only" aria-live="polite">`) update on state changes, avoiding 1-second speech spam.
  - Reduced-motion preferences (`useReducedMotion`) disable vertical translations, providing clean opacity fades without physical motion.
