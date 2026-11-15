# A Little Universe — Development Roadmap

This document outlines the multi-phase engineering and product roadmap for **A Little Universe**, created by **Sudip Saha**.

---

## Roadmap Overview

```mermaid
flowchart LR
    P1["Phase 1: Foundation & Homepage (Done)"] --> P2["Phase 2: Studio & Database (Done)"]
    P2 --> P21["Phase 2.1: Security Audit & Hardening (Done)"]
    P21 --> P3["Phase 3: Supabase Storage & Media"]
    P3 --> P4["Phase 4: Dynamic Surprises & Audio"]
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

### Phase 3: Supabase Storage & Media Constellation (Next)
- [ ] Connect Supabase Storage bucket (`universe-media`).
- [ ] Implement presigned upload URLs or FastAPI multipart upload handler with size and MIME validation.
- [ ] Create interactive memory timeline / photo gallery component in the recipient view.
- [ ] Implement deletion and ordering controls for the creator in `/create#edit=:token`.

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
