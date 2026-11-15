# A Little Universe — Development Roadmap

This document outlines the multi-phase engineering and product roadmap for **A Little Universe**, created by **Sudip Saha**.

---

## Roadmap Overview

```mermaid
flowchart LR
    P1["Phase 1: Foundation & Homepage (Done)"] --> P2["Phase 2: Studio & Database (Done)"]
    P2 --> P3["Phase 3: Supabase Storage & Media"]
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
- [x] Implement versioned FastAPI REST endpoints:
  - `POST /api/v1/universes`: Create universe, generate public slug and secret editing token.
  - `GET /api/v1/universes/{slug}`: Return published public experience data (never exposes tokens).
  - `PUT /api/v1/universes/{slug}`: Update universe data after validating `X-Edit-Token`.
  - `DELETE /api/v1/universes/{slug}`: Delete universe and cascade credentials after validating `X-Edit-Token`.
  - `POST /api/v1/universes/{slug}/regenerate-token`: Revoke old token and issue fresh credentials.
- [x] Transform `/create` into a functional 5-step creation wizard:
  - Step 1: Recipient Information (Name & Birthday Date).
  - Step 2: Personal Message (Letter & Sender Signature).
  - Step 3: Visual Theme Selection (Celestial Blush, Lavender Dream, Rose Quartz, Midnight Starlight).
  - Step 4: Personalized Real-Time Preview.
  - Step 5: Publish screen with Public URL and Secret Editing Link copy buttons.
- [x] Build `/birthday/:slug` responsive recipient-facing birthday page:
  - Dynamic real-time countdown clock (days, hours, minutes, seconds).
  - Interactive "Open Your Surprise Letter" modal.
  - Selected visual theme applied dynamically.
  - Synthesized ambient chime audio player.
  - Graceful 404 / unpublished fallback.
- [x] Write and pass automated test suite (`tests/test_universes.py`) for API and security validation.

---

### Phase 3: Supabase Storage & Media Constellation (Next)
- [ ] Connect Supabase Storage bucket (`universe-media`).
- [ ] Implement presigned upload URLs or FastAPI multipart upload handler with size and MIME validation.
- [ ] Create interactive memory timeline / photo gallery component in the recipient view.
- [ ] Implement deletion and ordering controls for the creator in `/create?edit=:token`.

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
