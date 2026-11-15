# A Little Universe — Development Roadmap

This document outlines the multi-phase engineering and product roadmap for **A Little Universe**, created by **Sudip Saha**.

---

## Roadmap Phases

```mermaid
flowchart LR
    P1["Phase 1: Foundation & Homepage"] --> P2["Phase 2: Creation Studio & Data Tier"]
    P2 --> P3["Phase 3: Supabase Storage & Media"]
    P3 --> P4["Phase 4: Public View & Surprises"]
    P4 --> P5["Phase 5: Cloud Deployment & Polish"]
```

---

### Phase 1: Product Foundation, Branding & Public Homepage (Current)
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
- [x] Verify mobile responsiveness, visual polish, and zero console errors.

---

### Phase 2: Creation Studio, Backend Schema & Token System
- [ ] Implement multi-step interactive Creation Studio (`/create`):
  - Step 1: Recipient details & birthday target date.
  - Step 2: Romantic theme customization (palette, headline, hero letter).
  - Step 3: Secret edit key generation & preview confirmation.
- [ ] Design and apply Alembic migrations on Supabase PostgreSQL for `universes` and `surprise_configs` tables.
- [ ] Implement FastAPI endpoints:
  - `POST /api/v1/universes` (create experience, generate `public_slug` and `secret_edit_token`).
  - `GET /api/v1/universes/:slug` (public read-only experience data).
  - `PUT /api/v1/universes/:slug` (authorized update via `X-Edit-Token`).
- [ ] Build `/b/:slug` public universe viewer component.

---

### Phase 3: Media Uploads & Memory Gallery
- [ ] Connect Supabase Storage bucket (`universe-media`).
- [ ] Implement presigned upload URLs or FastAPI multipart upload handler with size and MIME validation.
- [ ] Create interactive memory timeline / photo gallery component in the recipient view.
- [ ] Implement deletion and ordering controls for the creator in `/edit/:token`.

---

### Phase 4: Dynamic Surprises, Ambient Audio & Polished Reveals
- [ ] Add customizable love letter envelope opening animation.
- [ ] Integrate background audio ambient track selection (chimes, acoustic guitar, soft piano).
- [ ] Live countdown zero-hour celebration mode (midnight fireworks / confetti burst).
- [ ] Interactive wishes / love notes guestbook (optional creator toggle).

---

### Phase 5: Production Deployment, Monitoring & SEO
- [ ] Deploy frontend to Vercel with custom domain and OpenGraph previews.
- [ ] Deploy backend to Render with Uvicorn production worker pool.
- [ ] Configure Supabase production connection pooling (PgBouncer).
- [ ] End-to-end security audit and rate-limiting on creation endpoints.
- [ ] Final visual regression and cross-device QA testing.
