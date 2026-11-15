# A Little Universe — Development Roadmap

This document outlines the multi-phase engineering and product roadmap for **A Little Universe**, created by **Sudip Saha**.

---

## Roadmap Overview

```mermaid
flowchart LR
    P1["Phase 1: Foundation & Homepage (Done)"] --> P2["Phase 2: Studio & Database (Done)"]
    P2 --> P21["Phase 2.1: Security Audit & Hardening (Done)"]
    P21 --> P31["Phase 3.1: Neon PostgreSQL Migration (Done)"]
    P31 --> P31A["Phase 3.1A: Migration & Test Audit (Done)"]
    P31A --> P32["Phase 3.2: Cloudinary Media Constellation (Next)"]
    P32 --> P4["Phase 4: Dynamic Surprises & Audio"]
    P4 --> P5["Phase 5: Cloud Deployment & QA"]
```

---

### Phase 1: Product Foundation, Branding & Public Homepage (Completed ✅)
- [x] Establish product principles, architecture, and documentation.
- [x] Define brand identity: "A Little Universe", tagline *"Every person deserves their own little universe."*, and attribution *"Created by Sudip Saha"*.
- [x] Build premium romantic public homepage with:
  - Navigation with brand logo and quick links.
  - Full hero section with high-impact serif typography.
  - Primary CTA navigating to `/create`.
  - Interactive preview of birthday experiences (abstract, no real personal photos).
  - "How It Works" 3-step walkthrough.
  - Feature highlights (no account required, permanent link, secret edit key, romantic interactive features).
  - Creator attribution and romantic footer.
  - Backend status indicator preserving FastAPI connectivity (`/api/v1/health`).
- [x] Setup client-side routing (`/` and `/create` studio placeholder).

---

### Phase 2: Creation Studio & Database Foundation (Completed ✅)
- [x] Design standardized database entities (`universes`, `universe_edit_credentials`, `universe_media`) with UUID primary keys and indexes.
- [x] Configure SQLAlchemy 2.0 async engine and Alembic migrations (`create_universes_and_credentials_tables`).
- [x] Implement cryptographically secure token generation (`secrets.token_urlsafe(32)`) and SHA-256 token hashing.
- [x] Implement versioned FastAPI REST endpoints (`POST`, `GET`, `PUT`, `DELETE`, `regenerate-token`).
- [x] Transform `/create` into a functional 5-step creation wizard.
- [x] Build `/birthday/:slug` responsive recipient-facing birthday page.

---

### Phase 2.1: Security Hardening & Database Audit (Completed ✅)
- [x] **URL Fragment Security**: Switched editing link generation to client-side fragments (`/create#edit=TOKEN&slug=SLUG`) to prevent access log leakage.
- [x] **History Scrubbing**: Added immediate `window.history.replaceState` removal of fragment upon mount.
- [x] **Header-Only Authorization**: Removed query parameter fallback from FastAPI `extract_token`. Tokens must be transmitted via `X-Edit-Token` or `Authorization: Bearer`.
- [x] **Constant-Time Verification**: Replaced direct comparison with `hmac.compare_digest` in `verify_edit_token`.
- [x] **Input Validation & Sanitization**: Added Pydantic field validators for `recipient_name` (no whitespace-only, no `<>` HTML/XSS chars), `theme` (whitelist validation against `VALID_THEMES`), and `birthday_date` (year range checks).
- [x] **Database Audit**: Distinguish clearly between local SQLite development (`aiosqlite`) and production Supabase PostgreSQL (`asyncpg`). Added `check_database_health()` and resilient connection pooling.
- [x] **Security Test Suite**: Expanded `tests/test_universes.py` to cover lifecycle, token revocation, header-only enforcement, input validation, and unauthorized deletion rejection.

---

### Phase 3.1: Neon PostgreSQL Integration & Migration (Completed ✅)
- [x] Connect dedicated Neon PostgreSQL database (`a-little-universe`, ID: `floral-resonance-40573021`, Branch: `production`).
- [x] Configure SQLAlchemy 2.0 async with `asyncpg` driver and SSL mode normalization (`ssl=require`).
- [x] Implement Neon-optimized serverless connection pooling (`pool_pre_ping=True`, `pool_recycle=300`, `pool_size=5`, `max_overflow=10`).
- [x] Execute idempotent Alembic migration (`8f2d0a8563e6_create_universes_and_credentials_tables`) on Neon PostgreSQL schema.
- [x] Verify live database health endpoint reporting `{"status": "healthy", "database": "connected", "dialect": "postgresql"}`.
- [x] Verify complete live CRUD lifecycle on Neon: creation, slug retrieval, token regeneration, 403 authorization rejections, cascade deletion, and 404 verification.
- [x] Implement zero secret leakage guarantee via masked URL formatting in logs (`Settings.get_masked_database_url()`).
- [x] Preserve full local SQLite test compatibility (`DATABASE_URL=sqlite+aiosqlite:///./universes.db pytest backend/tests`).
- [x] Create dedicated PostgreSQL integration test file `backend/tests/test_postgres_integration.py`.

---

### Phase 3.1A: Migration Integrity & PostgreSQL Test Isolation Audit (Completed ✅)
- [x] **Alembic Migration Integrity**: Inspected complete migration history and verified `8f2d0a8563e6` as the permanent, immutable initial baseline.
- [x] **Schema Verification**: Confirmed actual Neon PostgreSQL database schema matches SQLAlchemy models (`universes`, `universe_edit_credentials`, `universe_media`, `alembic_version`) across all PKs, FKs, CASCADE constraints, and indexes.
- [x] **Migration Immutability Policy**: Formalized forward-only migration policy; existing migrations are immutable and all future evolutions must be new sequential revisions.
- [x] **Test Isolation & Data Safety**: Verified tests use unique random suffixes (`secrets.token_hex(4)`), guaranteed `try...finally` teardown cleanup, and capability-based deletion via individual `X-Edit-Token`.
- [x] **Zero User Data Interference**: Confirmed real user data (`kuheli-birthday-f257`) is completely untouched and protected from test operations.
- [x] **Multi-Dialect Compatibility**: Verified `backend/alembic/env.py` and test suites execute cleanly on both Neon PostgreSQL and local SQLite.

---

### Phase 3.2: Cloudinary Media Constellation (Next)
- [ ] Connect Cloudinary account via environment variables (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).
- [ ] Implement backend upload signature generation (`POST /api/v1/universes/{slug}/media/signature`) requiring `X-Edit-Token`.
- [ ] Support photo uploads (JPEG, PNG, WebP) and background audio tracks (MP3, M4A, OGG).
- [ ] Organize assets in Cloudinary folder hierarchy: `universes/{universe_id}/media/`.
- [ ] Build interactive memory gallery and timeline component in recipient view (`/birthday/:slug`).
- [ ] Add creator media management (upload, captioning, ordering, delete) in `/create#edit=:token`.
- [ ] Implement cascade deletion of Cloudinary assets upon universe deletion.

---

### Phase 4: Dynamic Surprises, Audio Tracks & Polish
- [ ] Add customizable wax seal styles and letter unfolding physics.
- [ ] Integrate background audio ambient track selection (chimes, acoustic guitar, soft piano).
- [ ] Live countdown zero-hour celebration mode (midnight fireworks / confetti burst).
- [ ] Interactive wishes / love notes guestbook (optional creator toggle).

---

### Phase 5: Cloud Deployment, Monitoring & SEO
- [ ] Deploy frontend to Vercel with custom domain and OpenGraph previews.
- [ ] Deploy backend to Render with Uvicorn production worker pool.
- [ ] Configure Supabase production connection pooling (PgBouncer).
- [ ] End-to-end security audit and rate-limiting on creation endpoints.
- [ ] Final visual regression and cross-device QA testing.
