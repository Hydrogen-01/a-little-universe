# A Little Universe — Architecture Document

## 1. System Overview

A Little Universe is built as a decoupled, full-stack web application designed for high emotional resonance, low operational friction, and high availability.

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite + Tailwind CSS)"]
        HomePage["Public Homepage (/)"]
        Studio["Creation Studio (/create)"]
        RecipientView["Public Recipient Universe (/birthday/:slug)"]
        EditorView["Secret Edit View (/create?edit=:token&slug=:slug)"]
    end

    subgraph CDN["Edge & Hosting (Vercel)"]
        StaticAssets["Static SPA Assets & Routes"]
    end

    subgraph BackendAPI["Backend API (FastAPI + Python)"]
        RouterHealth["Health & System Routes (/api/v1/health)"]
        RouterUniverse["Universe Experience Endpoints (/api/v1/universes)"]
        AuthMiddleware["Secret Token Guard (X-Edit-Token)"]
    end

    subgraph DataTier["Data & Cloud Storage (Supabase)"]
        Postgres["Supabase PostgreSQL (SQLAlchemy 2.0 async + Alembic)"]
        ObjectStore["Supabase Storage (universe-media bucket)"]
    end

    Client --> CDN
    Client --> BackendAPI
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
- **Migrations**: Alembic
- **Database Drivers**: `asyncpg` (PostgreSQL / Supabase) and `aiosqlite` (Local development)
- **ASGI Server**: Uvicorn

### Infrastructure & Cloud
- **Database**: Supabase PostgreSQL (Managed Relational DB)
- **Object Storage**: Supabase Storage (Persistent Image/Audio Buckets)
- **Frontend Hosting**: Vercel
- **Backend Hosting**: Render
- **Version Control**: GitHub

---

## 3. Core Architectural Patterns

### 3.1. Token-Based Capability Authorization (No Accounts Required)
To ensure zero-friction creation without requiring registration or user accounts:
- When a universe is created, two identifiers are generated:
  1. `public_slug`: Cryptographically safe, human-friendly URL slug (e.g. `maya-lin-birthday-a8f1`) for viewing.
  2. `secret_edit_token`: 256-bit cryptographically secure token (`secrets.token_urlsafe(32)`) returned **only once** to the creator.
- Modifying (`PUT`) or deleting (`DELETE`) a universe requires presenting `secret_edit_token` via the `X-Edit-Token` HTTP header (or `Authorization: Bearer <token>`).
- The secret token is hashed with SHA-256 at rest in `universe_edit_credentials`.
- Tokens can be regenerated/revoked via `POST /api/v1/universes/{slug}/regenerate-token`.

### 3.2. Data Model Design (Implemented in Phase 2)

```mermaid
erDiagram
    universes ||--o{ universe_edit_credentials : has
    universes ||--o{ universe_media : contains

    universes {
        uuid id PK
        string public_slug UK "Indexed"
        string recipient_name
        timestamp birthday_date
        text personal_message
        string sender_name
        string theme
        string status "published | draft | archived"
        timestamp created_at
        timestamp updated_at
    }

    universe_edit_credentials {
        uuid id PK
        uuid universe_id FK "Cascade Delete"
        string token_hash "SHA-256, Indexed"
        timestamp created_at
        timestamp revoked_at "Nullable"
    }

    universe_media {
        uuid id PK
        uuid universe_id FK "Cascade Delete"
        string media_type "photo | audio"
        string storage_path
        string caption
        int display_order
        timestamp created_at
    }
```

---

## 4. API Endpoints

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Root server status | No |
| `GET` | `/api/v1/health` | Service health check | No |
| `POST` | `/api/v1/universes` | Create birthday universe, generate slug & edit token | No |
| `GET` | `/api/v1/universes/{slug}` | Fetch published universe (public view) | No |
| `PUT` | `/api/v1/universes/{slug}` | Update universe content & theme | **Yes (`X-Edit-Token`)** |
| `DELETE` | `/api/v1/universes/{slug}` | Permanently delete universe and credentials | **Yes (`X-Edit-Token`)** |
| `POST` | `/api/v1/universes/{slug}/regenerate-token` | Revoke current token and generate new one | **Yes (`X-Edit-Token`)** |

---

## 5. Frontend Route Architecture

| Route | Component | Purpose | Phase |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Public platform landing page, branding, showcase, how-it-works | Phase 1 |
| `/create` | `CreationStudioPage` | 5-step wizard to customize, preview, and publish/edit a universe | **Phase 2** |
| `/birthday/:slug` | `BirthdayUniversePage` | Recipient-facing live birthday universe experience | **Phase 2** |

---

## 6. Security Guarantees

1. **Information Isolation**: Tokens are hashed with SHA-256. Public API responses strictly exclude `edit_token` and `token_hash`.
2. **Access Control**: Unauthorized mutations are rejected with HTTP 401 (Missing Token) and HTTP 403 (Invalid or Revoked Token).
3. **Audit Trail**: Revoked tokens retain `revoked_at` timestamps for security audits.
4. **CORS Safeguards**: Whitelisted origins restrict cross-site execution.
