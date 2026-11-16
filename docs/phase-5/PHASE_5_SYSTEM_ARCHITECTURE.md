# A Little Universe — Phase 5 System Architecture
## Collaborative Birthday Platform, Modular Subsystems & Notification Engine
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. Architectural Overview & System Topology

Phase 5 introduces collaborative social capabilities and scheduled automated notifications while strictly preserving the performance, reliability, zero-account philosophy, and intimate aesthetic of **A Little Universe**.

The platform transitions from a single-author presentation into a **distributed, multi-party asynchronous collaboration platform**:
1. **Public Web Experience**: Remains fast, responsive, and lightweight. Public wall requests receive sanitized wish payloads with zero PII exposure.
2. **Contributor Subsystem**: Operates without user accounts, utilizing cryptographically random UUIDv4 submission tokens (`draft_token`) for draft management, combined with rate-limited OTP phone verification.
3. **Creator Moderation Subsystem**: Embedded securely within the existing Creation Studio, authenticated via the existing fragment-encoded edit token (`#edit=...`).
4. **Notification Engine**: Decoupled from HTTP request threads. Uses a durable **PostgreSQL-backed state machine** combined with **Redis + ARQ asynchronous job dispatch** to execute recipient-timezone-synchronized WhatsApp delivery at midnight.

### Overall System Architecture Diagram

```mermaid
flowchart TB
    subgraph ClientLayer["Frontend & Client Layer (React 18 + Vite)"]
        CelebrantBrowser["Birthday Celebrant<br/>(Reads Wall & Listens to Wishes)"]
        ContributorBrowser["Contributor Client<br/>(Wish Composer + Voice Recorder)"]
        CreatorBrowser["Creator Studio<br/>(Creation Studio + Moderation Hub)"]
    end

    subgraph EdgeLayer["Edge / API Gateway & Security Boundary"]
        FastAPI["FastAPI Backend (Uvicorn / ASGI)<br/>Port 8000"]
        RateLimiter["SlowAPI Rate Limiter<br/>(OTP, Drafts, Public Wall)"]
        Sanitizer["Bleach XSS Sanitizer & Input Validator"]
        AuthFilter["Token & Signature Verifier<br/>(Creator Token / Draft Token / Meta HMAC)"]
    end

    subgraph ServiceSubsystems["Modular Application Subsystems"]
        WishesSubsystem["Wishes Service<br/>(Drafts, Wall, Reactions)"]
        VerificationSubsystem["Verification Service<br/>(Keyed HMAC OTP, Lockout)"]
        MediaSubsystem["Wish Media Service<br/>(Signed Uploads, Cloudinary Quota)"]
        ModerationSubsystem["Creator Moderation Service<br/>(Approve, Reject, Redact)"]
        NotificationSubsystem["Notification Scheduler & Reconciler<br/>(Timezone Engine, Dual-Write Sync)"]
    end

    subgraph AsyncExecutionLayer["Asynchronous Worker & Broker Layer"]
        RedisBroker["Redis 7 (In-Memory Queue)<br/>(ARQ Task Broker & Rate Limits)"]
        ARQWorker["ARQ Background Worker<br/>(Midnight Scheduler & Meta Dispatch)"]
    end

    subgraph StorageLayer["Durable Storage & Persistence Layer"]
        NeonDB[("Neon PostgreSQL<br/>(Durable Source of Truth)")]
        CloudinaryStorage[("Cloudinary Asset Cloud<br/>(Partitioned Media Buckets)")]
    end

    subgraph ExternalProviders["External Communication Providers"]
        MetaWhatsAppAPI["Meta WhatsApp Business Cloud API<br/>(Graph API v21.0)"]
        SMSProvider["SMS Gateway (Fast2SMS / MSG91)<br/>(OTP Fallback Channel)"]
    end

    ContributorBrowser -->|Submit Draft & Verify OTP| FastAPI
    CreatorBrowser -->|Moderate Wishes & Setup Delivery| FastAPI
    CelebrantBrowser -->|Read Public Wall| FastAPI

    FastAPI --> RateLimiter
    RateLimiter --> Sanitizer
    Sanitizer --> AuthFilter
    AuthFilter --> ServiceSubsystems

    ServiceSubsystems --> NeonDB
    MediaSubsystem -->|Generate Signatures| CloudinaryStorage
    ContributorBrowser -.->|Direct Upload via Signature| CloudinaryStorage

    NotificationSubsystem -->|Durable State Enqueue| NeonDB
    NotificationSubsystem -->|Dispatch Job ID| RedisBroker
    RedisBroker --> ARQWorker
    ARQWorker -->|Claim Lock (SELECT FOR UPDATE)| NeonDB
    ARQWorker -->|Send Utility Template| MetaWhatsAppAPI
    VerificationSubsystem -->|Send OTP Code| SMSProvider
    VerificationSubsystem -.->|Alt: Auth Template| MetaWhatsAppAPI

    MetaWhatsAppAPI -.->|Status Webhooks & STOP Keyword| FastAPI
```

---

## 2. Modular Subsystem Boundaries

To prevent architectural bloat and keep the existing core codebase maintainable, Phase 5 enforces **strict logical subsystem boundaries**:

| Subsystem | Directory Location | Core Responsibility | External Dependencies |
| :--- | :--- | :--- | :--- |
| **Wishes Subsystem** | `backend/app/wishes/` | Wish lifecycle management (drafts, publication, public wall queries, pagination). | Neon PostgreSQL |
| **Verification Subsystem** | `backend/app/verification/` | Contributor phone number encryption, HMAC blind indexing, keyed HMAC OTP generation, attempt counters, and lockout. | Redis, SMS / Meta Provider, Encryption Secret |
| **Wish Media Subsystem** | `backend/app/wish_media/` | Cloudinary signed upload authorization, metadata validation, duration/size enforcement, orphan cleanup. | Cloudinary SDK |
| **Moderation Subsystem** | `backend/app/moderation/` | Creator approval queue, wish status updates, content flagging, anonymous phone redaction. | Neon PostgreSQL |
| **Notification Subsystem** | `backend/app/notifications/` | Recipient timezone calculation, durable job creation, ARQ task orchestration, webhook reconciliation, duplicate suppression. | Neon PostgreSQL, Redis, Meta Cloud API |

---

## 3. Core Interaction Sequences & Data Flows

### 3.1. Birthday Wish Submission & Draft Management Flow
Contributors interact with the platform without user accounts. Ownership is maintained via a scoped UUIDv4 `draft_token`.

```mermaid
sequenceDiagram
    autonumber
    actor Contributor as Well-Wisher
    participant Browser as Contributor Client
    participant API as FastAPI Backend
    participant DB as Neon PostgreSQL

    Contributor->>Browser: Enters wish message & display name
    Browser->>API: POST /api/v1/universes/{slug}/wishes (draft)
    API->>API: Validate input (2-1000 chars, bleach XSS sanitize)
    API->>API: Generate cryptographically random draft_token (UUIDv4)
    API->>DB: INSERT INTO birthday_wishes (status='draft', draft_token_hash)
    API-->>Browser: HTTP 201 Created (wish_id, draft_token in response body)
    Note over Browser: Client retains draft_token in memory/localStorage for session
```

### 3.2. Contributor Phone Verification & Keyed HMAC OTP Lifecycle
To protect against brute-force attacks across the small $10^6$ search space of 6-digit codes, the system utilizes a **per-record 16-byte random salt** and a **Keyed HMAC-SHA256 (`HMAC-SHA256(otp + salt, OTP_SECRET_KEY)`)**.

```mermaid
sequenceDiagram
    autonumber
    actor Contributor as Well-Wisher
    participant Browser as Contributor Client
    participant API as FastAPI Backend
    participant Redis as Redis Cache
    participant DB as Neon PostgreSQL
    participant Provider as SMS / WhatsApp Provider

    Contributor->>Browser: Submits phone number (+91 98765 43210)
    Browser->>API: POST /api/v1/universes/{slug}/wishes/{id}/request-otp<br/>(Header: X-Wish-Draft-Token)
    API->>Redis: Check rate limits (Max 1/60s per phone, 5/24h per IP)
    alt Rate limit exceeded
        API-->>Browser: HTTP 429 Too Many Requests
    else Allowed
        API->>API: Generate 6-digit OTP via secrets.SystemRandom()
        API->>API: Generate 16-byte random salt
        API->>API: Compute Keyed HMAC: HMAC-SHA256(otp + salt, OTP_SECRET_KEY)
        API->>DB: Encrypt phone (AES-256-GCM) & Blind Index (HMAC-SHA256)
        API->>DB: Store verification_code_hash, salt, expires_at (NOW() + 5m), attempts = 0
        API->>Provider: Dispatch OTP (Zero OTP values logged)
        API-->>Browser: HTTP 200 OK (OTP sent, expires in 300s)
    end

    Contributor->>Browser: Enters 6-digit OTP
    Browser->>API: POST /api/v1/universes/{slug}/wishes/{id}/verify-otp (code="592814")
    API->>DB: Fetch verification record for wish_id
    alt verification_attempts >= 3
        API-->>Browser: HTTP 403 Forbidden (Locked out for 60 minutes)
    else Code Expired (NOW() > expires_at)
        API-->>Browser: HTTP 400 Bad Request (Code expired)
    else Validate Keyed HMAC
        API->>API: Compute HMAC-SHA256(input_code + record_salt, OTP_SECRET_KEY)
        alt Hash Mismatch
            API->>DB: Increment verification_attempts by 1
            API-->>Browser: HTTP 400 Bad Request (Invalid code, N attempts left)
        else Hash Matches
            API->>DB: Set verification_status = 'verified', verified_at = NOW()
            API->>DB: Invalidate OTP: verification_code_hash = NULL, salt = NULL, expires_at = NULL
            API->>DB: Transition wish status: 'pending_approval' (or 'published' if auto-moderated)
            API-->>Browser: HTTP 200 OK (Wish successfully submitted for moderation)
        end
    end
```

### 3.3. Recipient Consent & WhatsApp Configuration Flow
The creator provides the celebrant's phone number and affirms third-party consent. Contributor phone numbers are **strictly isolated** and never used for recipient delivery.

```mermaid
sequenceDiagram
    autonumber
    actor Creator as Birthday Creator
    participant Studio as Creation Studio UI
    participant API as FastAPI Backend
    participant DB as Neon PostgreSQL

    Creator->>Studio: Enters Recipient Phone (+91 98123 45670)
    Creator->>Studio: Checks mandatory affirmative consent box
    Note over Studio: Notice: "I affirm that recipient has consented to receive<br/>this birthday celebration message from A Little Universe."
    Studio->>API: POST /api/v1/universes/{slug}/notification-settings<br/>(Header: X-Edit-Token)
    API->>API: Validate phone format (E.164) & timezone (IANA)
    API->>DB: Encrypt phone with AES-256-GCM
    API->>DB: Store recipient_notification_settings
    API->>DB: INSERT INTO notification_consents (creator_ip_hash, consent_version, affirmed_at)
    API->>API: Calculate next birthday midnight instant via countdownEngine rules
    API->>DB: INSERT INTO notification_jobs (status='scheduled', scheduled_at_utc)
    API-->>Studio: HTTP 200 OK (Scheduled for YYYY-MM-DD 00:00:00 Recipient Timezone)
```

---

## 4. Defensively Monitored At-Most-Once Delivery Architecture

### 4.1. The Dual-Write Provider Boundary Gap
A fundamental reality of third-party messaging APIs (including Meta WhatsApp Cloud API) is that **`POST /{phone_number_id}/messages` does not accept client-provided idempotency keys**.

This introduces an unavoidable distributed systems boundary gap:
```
[Worker] ---- 1. POST Message ----> [Meta API] (Accepted, dispatched to WhatsApp network)
   |                                      |
   X  <--- 2. Worker Crashes (OOM/Kill) --|  (Response lost or worker dies before DB commit)
   |
[PostgreSQL DB] (Job remains in 'processing' status!)
```
If a recovery supervisor simply re-enqueues jobs stuck in `processing`, Meta will dispatch a **second, duplicate birthday message** to the recipient.

### 4.2. Delivery State Machine & Webhook Reconciliation Strategy
To achieve true delivery reliability without duplicate spam, the architecture implements **Defensively Monitored At-Most-Once Delivery with Duplicate Suppression and Webhook Reconciliation**:

```mermaid
stateDiagram-v2
    [*] --> Scheduled: Created by Creator / Scheduler
    Scheduled --> Processing: Worker claims row with SELECT FOR UPDATE (locked_at = NOW())
    
    Processing --> Sent: Meta returns HTTP 200 (wamid recorded)
    Processing --> AmbiguousTimeout: Worker crash / Network timeout > 5 minutes
    
    AmbiguousTimeout --> ReconciledSent: Meta Webhook arrives with status='sent' / 'delivered' matching recipient
    AmbiguousTimeout --> Failed: Reconciler verifies no delivery occurred after 30 mins
    
    Sent --> Delivered: Inbound Meta Webhook: status='delivered'
    Sent --> Read: Inbound Meta Webhook: status='read'
    Sent --> DeliveryFailed: Inbound Meta Webhook: status='failed'
    
    Processing --> TransientRetry: HTTP 429 / 503 from Meta (Exponential backoff 1m, 5m, 15m)
    TransientRetry --> Processing: Retry attempt < 3
    TransientRetry --> Failed: Retry attempt >= 3
    
    Processing --> Failed: HTTP 400 (Invalid template) / 401 (Auth error) (Zero retries)
    Scheduled --> Cancelled: Creator revokes consent / Recipient sends STOP
```

### 4.3. Dual-Write State Synchronization Pattern
1. **Durable Source of Truth**: Neon PostgreSQL durably stores all job states.
2. **Dispatch Layer**: Redis + ARQ manages ephemeral execution timers.
3. **Recovery Supervisor (`reconcile_overdue_jobs`)**:
   - Runs every 60 seconds.
   - Finds jobs stuck in `processing` where `locked_at < NOW() - INTERVAL '5 minutes'`.
   - Transitions status to `'ambiguous_timeout'`.
   - **Does NOT blindly re-send**. Inspects recent `notification_delivery_logs` and checks if a webhook receipt arrived with a matching recipient hash.
4. **Webhook Reconciler**:
   - When Meta delivers status webhooks (`sent`, `delivered`, `failed`), the webhook payload includes the provider message ID (`wamid`) and recipient number.
   - The webhook handler matches the incoming event to active jobs in `processing` or `ambiguous_timeout`, safely transitioning them to `sent` or `delivered`.

---

## 5. Media Lifecycle & Strict Isolation Invariant

### 5.1. Permanent Table & Directory Isolation
The platform guarantees absolute isolation between creator-curated media and community-contributed media:

```mermaid
flowchart TD
    subgraph CreatorMediaSubsystem["Creator Media (Phases 1 - 4.3)"]
        CM_Table[("Table: universe_media")]
        CM_Storage["Cloudinary Folder:<br/>universes/{slug}/media/"]
        CM_Rule["Invariant: Exactly 11 photos + 1 custom soundtrack.<br/>Public Wall never queries this table."]
    end

    subgraph ContributorWishMediaSubsystem["Contributor Wish Media (Phase 5)"]
        WM_Table[("Table: wish_media")]
        WM_Storage["Cloudinary Folder:<br/>universes/{slug}/wishes/{wish_id}/media/"]
        WM_Rule["Invariant: Max 3 photos + 1 voice note per wish.<br/>Stored with wish_id foreign key."]
    end
```

### 5.2. Media Lifecycle Management
1. **Signed Direct Client Upload**:
   - Client requests authorization via `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/signature`.
   - Server validates file type, MIME type, size limits (Photo: 5 MB, Audio: 2 MB), and draft ownership (`draft_token`).
   - Server returns signed Cloudinary upload params targeting folder `universes/{slug}/wishes/{wish_id}/media/`.
   - Client uploads directly to Cloudinary; API servers never buffer heavy binary streams.
2. **Verification & Attachment**:
   - Client calls `POST /api/v1/universes/{slug}/wishes/{wish_id}/media/verify` with Cloudinary `public_id`.
   - Server verifies signature with Cloudinary API, inspects file metadata, and inserts row into `wish_media`.
3. **Orphan Cleanup**:
   - If a draft wish is deleted or abandoned for > 48 hours, a background janitor calls Cloudinary Admin API to destroy orphaned assets under `universes/{slug}/wishes/{wish_id}/`.

---

## 6. Deployment Topology & Infrastructure Map

```mermaid
flowchart LR
    subgraph ClientDevices["Client Tier"]
        MobileUser["Mobile Web Browser"]
        DesktopUser["Desktop Web Browser"]
    end

    subgraph VercelEdge["Vercel Edge Network"]
        StaticAssets["React 18 SPA<br/>Vite Build Artifacts"]
    end

    subgraph BackendInfrastructure["Backend Tier (Render / Railway)"]
        API_Node["FastAPI ASGI Server<br/>(Stateless Web Service)"]
        Worker_Node["ARQ Background Worker<br/>(Async Consumer)"]
    end

    subgraph DataTier["Data Tier"]
        Redis_Instance["Upstash / Render Redis<br/>(In-Memory Queue)"]
        Neon_Postgres[("Neon Serverless PostgreSQL<br/>(Primary Relational Store)")]
    end

    subgraph ExternalSaaS["Third-Party SaaS"]
        Cloudinary_CDN["Cloudinary Media CDN"]
        Meta_Cloud["Meta Graph API v21.0"]
    end

    MobileUser --> VercelEdge
    DesktopUser --> VercelEdge
    VercelEdge -->|API Requests| API_Node

    API_Node --> Neon_Postgres
    API_Node --> Redis_Instance
    API_Node --> Cloudinary_CDN

    Redis_Instance --> Worker_Node
    Worker_Node --> Neon_Postgres
    Worker_Node --> Meta_Cloud
```

---
*End of Phase 5 System Architecture Document*
