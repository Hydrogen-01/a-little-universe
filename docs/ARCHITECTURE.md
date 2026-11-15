# A Little Universe — Architecture Document

## 1. System Overview

A Little Universe is built as a decoupled, full-stack web application designed for high emotional resonance, low operational friction, and high availability.

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite + Tailwind CSS)"]
        HomePage["Public Homepage (/)"]
        Studio["Creation Studio (/create)"]
        RecipientView["Public Recipient Universe (/birthday/:slug)"]
        EditorView["Secret Edit View (/create#edit=:token&slug=:slug)"]
    end

    subgraph CDN["Edge & Hosting (Vercel)"]
        StaticAssets["Static SPA Assets & Routes"]
    end

    subgraph BackendAPI["Backend API (FastAPI + Python)"]
        RouterHealth["Health & System Routes (/api/v1/health)"]
        RouterUniverse["Universe Experience Endpoints (/api/v1/universes)"]
        AuthMiddleware["Secret Token Header Guard (X-Edit-Token)"]
    end

    subgraph DataTier["Data & Cloud Storage"]
        DevDB["Development DB: Local SQLite async (aiosqlite)"]
        ProdDB["Production DB: Supabase PostgreSQL (asyncpg)"]
        ObjectStore["Supabase Storage (universe-media bucket)"]
    end

    Client --> CDN
    Client --> BackendAPI
    BackendAPI --> DevDB
    BackendAPI -.-> ProdDB
    BackendAPI --> DataTier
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
  - `asyncpg` (Production Supabase PostgreSQL)
- **Cryptography**: Python standard library `secrets`, `hashlib` (SHA-256), `hmac` (constant-time verification)
- **ASGI Server**: Uvicorn

### Infrastructure & Cloud
- **Production Database**: Supabase PostgreSQL (Managed Relational DB via `SUPABASE_DB_URL` / `DATABASE_URL`)
- **Object Storage**: Supabase Storage (Persistent Image/Audio Buckets)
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
- **Production (Supabase PostgreSQL)**:
  - Configured via environment variable `DATABASE_URL` or `SUPABASE_DB_URL`.
  - Automatically normalized to `postgresql+asyncpg://...` by `Settings.async_database_url`.
  - Configured with resilient connection pooling (`pool_pre_ping=True`, `pool_recycle=300`, `pool_size=10`, `max_overflow=20`) to eliminate dropped connections in cloud environments.
- **Audit Verification Status**:
  - Local SQLite environment: **Verified and operational**.
  - Supabase PostgreSQL: **Awaiting production credentials provisioned in Phase 5 deployment**. Code and migration drivers (`asyncpg`) are fully verified.

### 4.2. Relational Schema

```mermaid
erDiagram
    universes ||--o{ universe_edit_credentials : has
    universes ||--o{ universe_media : contains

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
        string media_type "photo | audio"
        string storage_path
        string caption
        int display_order
        timestamp created_at
    }
```

---

## 5. API Endpoints

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Root server status | No |
| `GET` | `/api/v1/health` | Service & DB connectivity health check | No |
| `POST` | `/api/v1/universes` | Create birthday universe, generate slug & fragment edit link | No |
| `GET` | `/api/v1/universes/{slug}` | Fetch published universe (public recipient view) | No |
| `PUT` | `/api/v1/universes/{slug}` | Update universe content & theme | **Yes (`X-Edit-Token`)** |
| `DELETE` | `/api/v1/universes/{slug}` | Permanently delete universe and credentials | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/regenerate-token` | Revoke current token and generate new fragment link | **Yes (`X-Edit-Token`)** |

---

## 6. Frontend Route Architecture

| Route | Component | Purpose | Security Behavior |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Public platform landing page, branding, showcase | No credentials handled |
| `/create` | `CreationStudioPage` | 5-step wizard to create or edit a universe | Parses `#edit=...`, scrubs history immediately |
| `/birthday/:slug` | `BirthdayUniversePage` | Recipient-facing live birthday universe experience | Public view; tokens never requested or exposed |
