# A Little Universe — Architecture Document

## 1. System Overview

A Little Universe is built as a modern decoupled full-stack web application designed for high performance, emotional aesthetic engagement, high availability, and low operational overhead.

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite + Tailwind CSS)"]
        HomePage["Public Homepage (/)"]
        Studio["Creation Studio (/create)"]
        PublicExp["Public Universe View (/b/:slug)"]
        EditorView["Secret Edit View (/edit/:token)"]
    end

    subgraph CDN["Edge & Hosting (Vercel)"]
        StaticAssets["Static SPA Assets & Routes"]
    end

    subgraph BackendAPI["Backend API (FastAPI + Python)"]
        RouterHealth["Health & System Routes (/api/v1/health)"]
        RouterUniverse["Universe Experience Endpoints"]
        RouterMedia["Media Upload & Presigned URLs"]
        AuthMiddleware["Secret Token Guard Middleware"]
    end

    subgraph DataTier["Data & Cloud Storage (Supabase)"]
        Postgres["Supabase PostgreSQL (SQLAlchemy 2.0 + Alembic)"]
        ObjectStore["Supabase Storage (Buckets for Media)"]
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
- **HTTP Client**: Axios & Fetch API
- **Fonts**: Cormorant Garamond, Alex Brush, Plus Jakarta Sans

### Backend
- **Framework**: FastAPI (Python 3.11+)
- **Validation**: Pydantic v2
- **ORM**: SQLAlchemy 2.0
- **Migrations**: Alembic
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
  1. `public_slug`: Cryptographically secure, human-friendly URL slug (e.g. `u/starlight-4821` or UUIDv4 prefix) for viewing.
  2. `secret_edit_token`: 256-bit cryptographically secure token (URL-safe string) embedded in the creator's private editing link (`/edit/:secret_edit_token`).
- Reading a public universe requires only `public_slug`.
- Modifying or deleting a universe requires presenting `secret_edit_token` in the request header (`X-Edit-Token`) or path.
- The secret token is hashed (SHA-256) at rest in the database to prevent privilege escalation via database dump inspection.

### 3.2. Data Model Design (Planned for Phase 2)

```mermaid
erDiagram
    UNIVERSES ||--o{ MEMORY_ITEMS : contains
    UNIVERSES ||--o| SURPRISE_CONFIG : has
    UNIVERSES ||--o{ LOVE_NOTES : holds

    UNIVERSES {
        uuid id PK
        string public_slug UK
        string secret_token_hash UK
        string recipient_name
        timestamp birthday_date
        string title
        text hero_subtitle
        boolean is_published
        timestamp created_at
        timestamp updated_at
    }

    MEMORY_ITEMS {
        uuid id PK
        uuid universe_id FK
        string media_url
        string caption
        date memory_date
        int display_order
    }

    SURPRISE_CONFIG {
        uuid id PK
        uuid universe_id FK
        string heading
        text letter_body
        string signature
        string music_track_url
        boolean enable_confetti
    }

    LOVE_NOTES {
        uuid id PK
        uuid universe_id FK
        text message
        string sender_alias
        timestamp created_at
    }
```

---

## 4. Frontend Route Architecture

| Route | Component | Purpose | Phase |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Public product landing page, feature showcase, interactive experience preview, branding | **Phase 1** |
| `/create` | `CreationStudio` | Interactive creation studio wizard to configure a new universe | Phase 1 (Placeholder) / Phase 2 (Active) |
| `/b/:slug` | `PublicUniverseView` | Recipient-facing live birthday universe experience | Phase 2 |
| `/edit/:token` | `UniverseEditor` | Creator-facing editing studio with secret key authorization | Phase 2 |

---

## 5. Security & Privacy Guarantees

1. **Isolation**: A creator can only modify the universe belonging to their verified `secret_edit_token`.
2. **Media Retention**: Uploaded media is persisted in Supabase Storage and only deleted when requested by the token holder.
3. **No Personal Data Leakage**: The public homepage displays clean, universal mock examples with no real user data.
4. **CORS & Network Security**: FastAPI backend enforces strict origin whitelisting in production and open development origins for local iteration.
