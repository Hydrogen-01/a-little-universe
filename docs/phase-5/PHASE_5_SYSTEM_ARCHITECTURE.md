# A Little Universe — Phase 5 System Architecture
## Collaborative Birthday Platform, Modular Subsystems & Audio Narration Engine
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## 1. Architectural Overview & System Topology

Phase 5 establishes a refined, performant, and cost-controlled architecture designed for immediate production readiness:

1. **Clean Monolithic Backend (FastAPI + SQLAlchemy Async)**: The backend runs on a single stateless service (Render), connected to Neon PostgreSQL and Cloudinary CDN.
2. **Simplified Infrastructure Topology (Zero Background Queues)**:
   - All asynchronous job scheduling, WhatsApp webhooks, and Redis/ARQ workers are **cancelled for this release**.
   - All operations execute synchronously via fast, non-blocking asynchronous Python endpoints.
3. **Decoupled Frontend (React 18 + Vite)**: Deployed on Vercel's global edge network.
4. **Permanent Media Isolation**: Creator media (`universe_media`) and community wish media (`wish_media`) are strictly separated at the schema and storage levels.
5. **Unified Audio Experience Controller**: Coordinates background music (BGM), personal voiceover, AI narration fallback, and global mute/unmute states with dynamic volume ducking.

### System Topology Diagram

```mermaid
flowchart TB
    subgraph ClientLayer["Frontend Client Layer (React 18 + Vite on Vercel)"]
        CelebrantView["Birthday Celebrant<br/>(Reads Letter, Listens to Narration, Views Wishes)"]
        ContributorView["Well-Wisher Client<br/>(Drafts Wishes, Attaches Photos & Voice Note)"]
        CreatorView["Creation Studio<br/>(Moderates Wishes, Records Voiceover, Manages Keys)"]
    end

    subgraph AudioEngine["Frontend Audio Controller & Ducking Engine"]
        AudioController["AudioExperienceController<br/>(Coordinates BGM, Narration & Mute States)"]
        BGMPlayer["Soundtrack Player<br/>(Normal Volume 70% ↔ Ducked 20%)"]
        LetterNarrator["Letter Narration Player<br/>(Plays Personal Voiceover or AI Audio)"]
        MuteToggle["Unified Mute Control<br/>(Silences/Restores All Streams)"]
        
        AudioController --> BGMPlayer
        AudioController --> LetterNarrator
        AudioController --> MuteToggle
    end

    subgraph EdgeLayer["Backend API Gateway (FastAPI on Render)"]
        FastAPIServer["FastAPI Application (Port 8000)"]
        SecurityBoundary["Security & Rate Limiter<br/>(Bleach Sanitizer, SlowAPI, Auth Headers)"]
    end

    subgraph ServiceSubsystems["Modular Application Subsystems"]
        WishesService["Anonymous Wishes Subsystem<br/>(Drafts, Wall, Moderation)"]
        RecoveryService["Recovery & Deletion Subsystem<br/>(Edit Key, Recovery Key, Cloudinary Cascade)"]
        TTSService["AI Narration Service<br/>(Google Cloud TTS Provider + Caching)"]
        MediaService["Media Signature Service<br/>(Cloudinary Signed Direct Uploads)"]
    end

    subgraph StorageLayer["Durable Cloud Persistence"]
        NeonDB[("Neon PostgreSQL<br/>(Serverless Database)")]
        CloudinaryCDN[("Cloudinary Media CDN<br/>(Curated & Wish Buckets)")]
    end

    subgraph ExternalServices["External AI Provider"]
        GoogleTTS["Google Cloud Text-to-Speech<br/>(en-IN Neural2 / Journey Voices)"]
    end

    CelebrantView --> AudioEngine
    CelebrantView --> EdgeLayer
    ContributorView --> EdgeLayer
    CreatorView --> EdgeLayer

    EdgeLayer --> SecurityBoundary
    SecurityBoundary --> ServiceSubsystems

    WishesService --> NeonDB
    RecoveryService --> NeonDB
    RecoveryService --> CloudinaryCDN
    TTSService --> GoogleTTS
    TTSService --> CloudinaryCDN
    MediaService --> CloudinaryCDN
```

---

## 2. Active Modular Subsystem Boundaries

| Subsystem | Directory Location | Core Responsibility | External Dependencies |
| :--- | :--- | :--- | :--- |
| **Anonymous Wishes Subsystem** | `backend/app/wishes/` | Public wishes wall, contributor draft management via `draft_token`, creator moderation queue, submission toggle. | Neon PostgreSQL |
| **Wish Media Subsystem** | `backend/app/wish_media/` | Cloudinary signed upload authorization, metadata validation, duration/size enforcement, orphan asset cleanup. | Cloudinary SDK |
| **Recovery & Deletion Subsystem** | `backend/app/recovery/` | Secret Edit Key verification, Recovery Key generation and validation (`recovery_key_hash`), transactional DB and Cloudinary cascade deletion. | Neon PostgreSQL, Cloudinary API |
| **Letter Narration Subsystem** | `backend/app/services/tts_service.py` | Personal voiceover attachment, AI narration generation via Google Cloud TTS, content-hashed audio caching. | Google Cloud TTS SDK, Cloudinary SDK |

---

## 3. Core Interaction Sequences & Data Flows

### 3.1. Anonymous & Named Wish Submission Flow

```mermaid
sequenceDiagram
    autonumber
    actor Contributor as Well-Wisher
    participant Browser as Contributor Client
    participant API as FastAPI Backend
    participant DB as Neon PostgreSQL
    participant Cloudinary as Cloudinary CDN

    Contributor->>Browser: Types message, selects Named or Anonymous
    opt Optional Photo / Voice Note
        Browser->>API: POST /api/v1/universes/{slug}/wishes/{id}/media/signature
        API-->>Browser: Signed Cloudinary upload params
        Browser->>Cloudinary: Direct multipart upload
        Browser->>API: POST /api/v1/universes/{slug}/wishes/{id}/media/verify
        API->>DB: INSERT INTO wish_media
    end
    Browser->>API: POST /api/v1/universes/{slug}/wishes (Draft/Submit)
    API->>API: Bleach sanitize input (HTML stripped, 2-1000 chars)
    API->>DB: INSERT INTO birthday_wishes (status='pending_approval')
    API-->>Browser: HTTP 201 Created (wish_id, draft_token)
    Note over Contributor,Browser: Wish enters moderation queue. Will not appear on public wall until approved.
```

### 3.2. Secret Edit Key Recovery & Universe Deletion Flow

```mermaid
sequenceDiagram
    autonumber
    actor Creator as Universe Creator
    participant UI as Creation Studio / Recovery Modal
    participant API as FastAPI Backend
    participant DB as Neon PostgreSQL
    participant Cloudinary as Cloudinary CDN

    alt Case 1: Creator Has Valid Secret Edit Key
        Creator->>UI: Enters Danger Zone -> Click "Delete Universe"
        UI->>API: DELETE /api/v1/universes/{slug} (Header: X-Edit-Token)
        API->>API: Verify token_hash in database
    else Case 2: Creator Lost Secret Edit Key (Uses Recovery Key)
        Creator->>UI: Opens "Lost Key Recovery" -> Inputs Slug + Recovery Key
        UI->>API: POST /api/v1/universes/{slug}/recover-delete (Body: recovery_key)
        API->>API: Verify SHA256(recovery_key) against recovery_key_hash
    end

    Note over API,DB: Authentication Succeeded. Begin Cascade Purge.
    API->>Cloudinary: Delete folder universes/{slug}/ (Curated media + soundtrack)
    API->>Cloudinary: Delete folder universes/{slug}/wishes/ (Wish photos + voice notes)
    API->>DB: DELETE FROM universes WHERE slug=:slug (Cascade deletes all relational rows)
    API-->>UI: HTTP 200 OK (Universe permanently deleted)
    UI-->>Creator: Confirmation displayed. Public slug now returns HTTP 404.
```

### 3.3. Interactive Letter Audio Narration & BGM Ducking Flow

```mermaid
sequenceDiagram
    autonumber
    actor Celebrant as Birthday Celebrant
    participant UI as Interactive Love Letter UI
    participant AudioCtrl as AudioExperienceController
    participant BGM as Background Music Player
    participant API as FastAPI Backend
    participant TTS as Google Cloud TTS

    Note over BGM: BGM playing at normal volume (70%)
    Celebrant->>UI: Breaks wax seal and unfolds letter
    UI->>AudioCtrl: Request letter narration audio

    alt Personal Voiceover Configured
        AudioCtrl->>AudioCtrl: Load personal voiceover URL
    else AI Narration Fallback
        AudioCtrl->>API: GET /api/v1/universes/{slug}/letter-narration
        API->>API: Check if narration already cached in Cloudinary for SHA256(message)
        alt Cached Audio Exists
            API-->>AudioCtrl: Return cached audio URL
        else Audio Not Cached
            API->>TTS: Synthesize text using en-IN Neural2 voice
            TTS-->>API: Audio MP3 bytes
            API->>Cloudinary: Upload to universes/{slug}/ai_narration_{hash}.mp3
            API-->>AudioCtrl: Return new audio URL
        end
    end

    AudioCtrl->>BGM: Duck volume smoothly from 70% to 20%
    AudioCtrl->>UI: Start narration playback
    Note over BGM,UI: Narration plays clearly while BGM plays gently in the background

    opt User Clicks Mute Button
        Celebrant->>UI: Click Mute in letter header
        UI->>AudioCtrl: Toggle mute = true
        AudioCtrl->>BGM: Mute BGM
        AudioCtrl->>UI: Mute narration
    end

    Celebrant->>UI: Narration completes (or letter resealed)
    AudioCtrl->>BGM: Restore volume smoothly from 20% back to 70%
```

---

## 4. Media Lifecycle & Permanent Isolation Invariant

The platform enforces absolute isolation between the creator's curated media and community wish uploads:

```mermaid
flowchart LR
    subgraph CreatorCurated["Creator Curated Experience (Protected)"]
        DB_UnivMedia[("universe_media Table")]
        DB_Soundtrack[("universe_soundtracks Table")]
        Cloudinary_Curated["Cloudinary Path:<br/>universes/{slug}/media/<br/>universes/{slug}/audio/"]
    end

    subgraph CommunityWishes["Community Wish Media (Isolated)"]
        DB_WishMedia[("wish_media Table")]
        Cloudinary_Wish["Cloudinary Path:<br/>universes/{slug}/wishes/{wish_id}/media/"]
    end

    DB_UnivMedia -.->|Strictly Separated| DB_WishMedia
    Cloudinary_Curated -.->|Folder Partitioning| Cloudinary_Wish
```

- **Query Isolation**: Public gallery queries strictly filter on `universe_media` where `media_type = 'photo'`.
- **Soundtrack Isolation**: Background soundtrack configuration references `universe_soundtracks`. It cannot link to rows in `wish_media`.
- **Destruction Safety**: Deleting a community wish or wish media item calls `delete_cloudinary_resource` exclusively on public IDs prefixed with `universes/{slug}/wishes/`. It is physically impossible to delete the creator's photos or custom soundtrack.

---

## 5. Deployment Topology & Production Environment

```mermaid
flowchart LR
    subgraph InternetUsers["Public Internet"]
        Users["Celebrants, Creators & Well-Wishers"]
    end

    subgraph VercelEdge["Frontend Hosting (Vercel)"]
        VercelCDN["Vercel Global Edge Network<br/>(React 18 Single Page App)"]
    end

    subgraph RenderPlatform["Backend Hosting (Render)"]
        RenderService["FastAPI Uvicorn Web Service<br/>(Python 3.11 ASGI Engine)"]
    end

    subgraph ExternalPaaS["Managed Cloud PaaS"]
        NeonDB[("Neon Serverless PostgreSQL<br/>(Relational Store)")]
        CloudinaryCDN[("Cloudinary Asset CDN<br/>(Media & Cached TTS)")]
        GoogleCloudTTS["Google Cloud Platform<br/>(Cloud Text-to-Speech API)"]
    end

    Users --> VercelCDN
    VercelCDN -->|API Requests| RenderService
    RenderService --> NeonDB
    RenderService --> CloudinaryCDN
    RenderService --> GoogleCloudTTS
```

---
*End of Phase 5 Master System Architecture Document*
