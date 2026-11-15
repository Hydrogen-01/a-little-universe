# A Little Universe ✨

> *"Every person deserves their own little universe."*  
> **Created by Sudip Saha**

[![Status: Phase 3.2B Complete](https://img.shields.io/badge/Status-Phase%203.2B%20Complete-emerald.svg)](docs/DEVELOPMENT_ROADMAP.md)
[![License: Private](https://img.shields.io/badge/License-Proprietary-purple.svg)]()

---

## 🌸 About A Little Universe

**A Little Universe** is a public birthday experience creation platform that allows anyone to design, customize, and share a bespoke birthday website for someone they love. 

Designed with an aesthetic of **dreamy romantic minimalism**, the platform combines blush pink, lavender, and warm cream palettes with celestial stardust animations, real-time birthday countdowns, interactive love letter reveals, and ambient audio melodies.

---

## 💎 Finalized Product Principles

1. **Permanent Unique Public URL**: Every created birthday universe receives a distinct public address (e.g., `/b/:slug`) that remains accessible forever.
2. **Zero-Friction (No Account Required)**: Creators can craft an experience instantly without sign-up forms, passwords, or OAuth barriers.
3. **Secret Editing Link**: Creators receive a private, unguessable link with token authorization (`/edit/:secretToken`) to manage and update their universe anytime.
4. **Permanent Media Preservation**: Uploaded memories remain securely stored in cloud storage until deleted by the creator.
5. **No Pre-filled Data**: Every new universe starts clean and blank, ready for authentic, heartfelt personal memories.
6. **Platform Attribution**: Every experience proudly honors its author and creator: **"Created by Sudip Saha"**.

---

## 🛠 Technology Stack

### Frontend
- **React 19** with **Vite**
- **Tailwind CSS v4** with custom romantic theme tokens
- **Framer Motion** for entrance and interactive animations
- **Lucide React** for clean iconography
- **React Router v7** for seamless client-side routing
- **Google Fonts**: *Cormorant Garamond*, *Alex Brush*, *Plus Jakarta Sans*

### Backend
- **FastAPI** (Python 3.11+)
- **SQLAlchemy 2.0** Async ORM & **Alembic** migrations
- **Pydantic v2** validation & Pydantic Settings
- **asyncpg** PostgreSQL driver with SSL mode normalization
- **aiosqlite** SQLite driver for local offline testing
- **cloudinary** Official Python SDK for signed uploads and asset verification

### Cloud & Infrastructure
- **Database**: Neon Serverless PostgreSQL (`a-little-universe`, connection pooling)
- **Media Storage**: Cloudinary (Direct client signed uploads, server-side asset verification)
- **Deployment**: Vercel (Frontend) & Render (Backend)

---

## 📂 Project Structure

```text
├── docs/
│   ├── PROJECT_CONTEXT.md       # High-level vision, principles, and audience
│   ├── ARCHITECTURE.md          # System architecture, schemas, and security
│   └── DEVELOPMENT_ROADMAP.md   # Phased implementation plan (Phases 1-5)
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI entry point & CORS configuration
│   │   └── ...                  # API routes, models, and dependencies
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/          # Reusable UI components
│   │   ├── pages/               # Page views (Home, Studio, etc.)
│   │   ├── config/              # Application branding & defaults
│   │   ├── App.jsx              # Router layout
│   │   └── index.css            # Romantic theme styles & glassmorphism
│   ├── package.json
│   └── vite.config.js
└── README.md
```

---

## 🚀 Running Locally

### 1. Frontend (Vite)
```bash
cd frontend
npm install
npm run dev
# Running on http://localhost:5173
```

### 2. Backend (FastAPI)
```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000
# Running on http://localhost:8000
# Health check: http://localhost:8000/api/v1/health
# Docs: http://localhost:8000/docs
```

### 3. Running Automated Tests
```bash
cd backend
source .venv/bin/activate

# Run local offline test suite against SQLite:
DATABASE_URL=sqlite+aiosqlite:///./universes.db pytest tests

# Run full integration test suite against Neon PostgreSQL:
pytest tests
```

---

## 📖 Documentation

- [Project Context & Core Decisions](docs/PROJECT_CONTEXT.md)
- [System Architecture & Security Model](docs/ARCHITECTURE.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)

---

## 💖 Credits

Conceived, architected, and built with love by **Sudip Saha**.
