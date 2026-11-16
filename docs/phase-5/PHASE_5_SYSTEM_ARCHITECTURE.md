# A Little Universe — Phase 5 System Architecture
## Collaborative Birthday Platform, Modular Subsystems & Notification Engine

---

## 1. Architectural Overview & System Topology

A Little Universe evolves into a multi-tiered, event-resilient, modular platform that pairs a lightweight React 19 single-page client with an asynchronous FastAPI application, a serverless Neon PostgreSQL primary database, Cloudinary media storage, and a decoupled asynchronous background worker orchestrator powered by **Redis + ARQ**.

### Overall System Architecture Diagram

```mermaid
flowchart TD
    subgraph Clients["Client Layer"]
        PublicVisitor["Public Recipient / Visitor<br/>(React 19 SPA on Vercel)"]
        CreatorAdmin["Experience Creator<br/>(Creation Studio / Moderation)"]
        Contributor["Community Well-Wisher<br/>(Wish Composer)"]
    end

    subgraph EdgeTier["Edge & Ingress"]
        CDN["Vercel Global Edge Network"]
        CORS["FastAPI CORS & Rate Limiter Guard"]
    end

    subgraph BackendAPI["Backend Core API (FastAPI on Render)"]
        UniverseRouter["/api/v1/universes<br/>(Universe Core)"]
        WishesRouter["/api/v1/universes/{slug}/wishes<br/>(Collaborative Wishes)"]
        ModerationRouter["/api/v1/universes/{slug}/creator/wishes<br/>(Creator Moderation)"]
        NotificationRouter["/api/v1/universes/{slug}/notifications<br/>(Settings & Scheduling)"]
        WebhookRouter["/api/v1/webhooks/whatsapp<br/>(Status Callback Reconciliation)"]
        
        AuthGuard["X-Edit-Token Header Guard"]
        CryptoService["AES-256-GCM Phone Encryption & Blind Index"]
        CacheService["In-Memory SimpleTTLCache (60s)"]
    end

    subgraph DataTier["Durable Persistence (Neon PostgreSQL)"]
        UniversesDB[("universes & credentials")]
        WishesDB[("birthday_wishes & wish_media")]
        ContactsDB[("contributor_contacts & notification_consents")]
        JobsDB[("notification_jobs & delivery_logs")]
    end

    subgraph StorageCloud["Asset Cloud (Cloudinary)"]
        CreatorAssets["/universes/{id}/media/<br/>(11 Photos)"]
        SoundtrackAsset["/universes/{id}/audio/<br/>(Soundtrack MP3)"]
        WishAssets["/universes/{id}/wishes/{wish_id}/media/<br/>(Contributor Photos & Voice Notes)"]
    end

    subgraph WorkerTier["Async Processing (ARQ Worker)"]
        RedisQueue[("Managed Redis Broker<br/>(Upstash / Render Redis)")]
        ARQWorker["ARQ Background Worker<br/>(Python 3.11 Async Engine)"]
        JobScheduler["Dual-Write Scheduler & DB Poller"]
    end

    subgraph ExternalProviders["External Communication Providers"]
        WhatsAppAPI["Meta WhatsApp Business Cloud API<br/>(Graph API v21.0)"]
        OTPProvider["Verification Provider<br/>(WhatsApp Cloud API Auth / SMS)"]
    end

    %% Client Interactions
    PublicVisitor -->|HTTPS / GET /birthday/:slug| CDN
    CreatorAdmin -->|HTTPS / X-Edit-Token| CDN
    Contributor -->|HTTPS / POST wishes| CDN
    CDN --> CORS
    CORS --> BackendAPI

    %% Backend Router mappings
    UniverseRouter --> AuthGuard
    ModerationRouter --> AuthGuard
    NotificationRouter --> AuthGuard
    
    %% Backend to Data
    BackendAPI --> DataTier
    BackendAPI --> CacheService
    BackendAPI --> CryptoService
    
    %% Direct Signed Uploads
    Contributor -.->|Direct Signed Upload| WishAssets
    CreatorAdmin -.->|Direct Signed Upload| CreatorAssets
    CreatorAdmin -.->|Direct Signed Upload| SoundtrackAsset

    %% Scheduling and Workers
    BackendAPI -->|1. Enqueue & Sync Job| RedisQueue
    BackendAPI -->|2. Persist Scheduled State| JobsDB
    RedisQueue --> ARQWorker
    JobScheduler -->|Reconcile Due Jobs| JobsDB
    JobScheduler -->|Push Overdue| RedisQueue
    ARQWorker -->|Execute Template Message| WhatsAppAPI
    ARQWorker -->|Update Status / Audit Logs| JobsDB
    WhatsAppAPI -.->|Status Webhooks: sent, delivered, read| WebhookRouter
    WebhookRouter -->|Reconcile Delivery State| JobsDB
```

---

## 2. Modular Subsystem Boundaries

To maintain clean separation of concerns and ensure that future extensions (e.g., video montage, gift registries, email alerts) can be introduced without redesigning the platform, the backend is organized into bounded modules:

```
backend/app/
├── core/                       # Core configuration, database engine, base models
│   ├── config.py               # Central environment settings & secrets
│   ├── database.py             # SQLAlchemy AsyncEngine & AsyncSessionLocal
│   └── security.py             # AES-256-GCM encryption & HMAC blind-indexing
├── modules/
│   ├── universe/               # Existing Core Birthday Experience
│   │   ├── models.py           # Universe, UniverseEditCredential
│   │   ├── schemas.py          # UniverseCreate, UniverseUpdate, UniversePublicResponse
│   │   ├── router.py           # Core endpoints
│   │   └── crud.py             # Universe database operations
│   ├── media/                  # Media Asset Management
│   │   ├── models.py           # UniverseMedia, UniverseSoundtrack
│   │   ├── schemas.py          # Media signatures, verification payloads
│   │   ├── router.py           # Creator photo/audio endpoints
│   │   └── service.py          # Cloudinary SDK wrapper & signed upload generator
│   ├── wishes/                 # Collaborative Birthday Wishes Subsystem (New)
│   │   ├── models.py           # BirthdayWish, WishMedia, WishReaction (future)
│   │   ├── schemas.py          # WishCreate, WishPublicResponse, WishMediaVerify
│   │   ├── router.py           # Public submission & viewing endpoints
│   │   ├── moderation_router.py# Creator review, approval & deletion endpoints
│   │   └── crud.py             # Wish database queries & status lifecycle
│   ├── contacts/               # Contributor & Recipient Contact Privacy Subsystem (New)
│   │   ├── models.py           # ContributorContact, RecipientContactSettings, NotificationConsent
│   │   ├── schemas.py          # Phone verification request, OTP verify, Consent update
│   │   ├── router.py           # Phone verification & consent routes
│   │   └── service.py          # OTP generation, rate-limiting, and encryption
│   └── notifications/          # Automated Notification & Scheduling Subsystem (New)
│       ├── models.py           # NotificationJob, NotificationDeliveryLog
│       ├── schemas.py          # NotificationSettings, SchedulePreview, DeliveryStatus
│       ├── router.py           # Notification configuration & webhook receiver
│       ├── scheduler.py        # Recipient timezone arithmetic & job syncer
│       └── service.py          # Dispatch orchestrator & idempotency guard
├── providers/                  # External Service Provider Abstractions (New)
│   ├── base.py                 # Abstract NotificationProvider & VerificationProvider
│   ├── whatsapp_meta.py        # Meta WhatsApp Business Cloud API implementation
│   ├── twilio_fallback.py      # Optional Twilio messaging provider
│   └── mock_provider.py        # Local testing & offline sandbox provider
└── workers/                    # Background Worker Subsystem (New)
    ├── settings.py             # ARQ Redis connection & concurrency settings
    ├── tasks.py                # Async task definitions (send_birthday_notification)
    └── cron.py                 # Recurring recovery reconciliation jobs
```

---

## 3. Core Interaction Sequences & Data Flows

### 3.1. Birthday Wish Submission Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Contributor as Well-Wisher
    participant Client as Frontend (SPA)
    participant API as FastAPI Backend
    participant Cloudinary as Cloudinary Cloud
    participant DB as Neon PostgreSQL
    actor Creator as Birthday Creator

    Contributor->>Client: Fills message, selects identity (Named/Anonymous), enters phone
    Client->>API: POST /universes/{slug}/wishes (Draft payload)
    API->>DB: Check universe exists & accepts submissions
    API->>DB: Insert ContributorContact (AES-encrypted phone, HMAC hash)
    API->>DB: Insert BirthdayWish (status: pending_verification)
    API-->>Client: Returns wish_id & otp_challenge_token

    opt Has Attachments (Photos / Voice Note)
        Contributor->>Client: Attaches photo / records audio
        Client->>API: POST /universes/{slug}/wishes/{wish_id}/media/signature
        API->>API: Validate MIME type, size limits & ownership
        API-->>Client: Returns Cloudinary signed upload parameters
        Client->>Cloudinary: POST direct multipart upload
        Cloudinary-->>Client: Returns public_id, secure_url, format, bytes
        Client->>API: POST /universes/{slug}/wishes/{wish_id}/media/verify
        API->>Cloudinary: Server-to-server verification check
        API->>DB: Insert WishMedia record linked to wish_id
        API-->>Client: Attachment verified
    end

    Contributor->>Client: Inputs 6-digit OTP received via SMS/WhatsApp
    Client->>API: POST /universes/{slug}/wishes/{wish_id}/verify-phone
    API->>API: Verify OTP against salted hash / Redis TTL
    API->>DB: Update ContributorContact (status: verified)
    
    alt Creator Policy = Manual Approval (Default)
        API->>DB: Update BirthdayWish (status: pending_approval)
        API-->>Client: Confirmed (Waiting for creator review)
        Creator->>API: GET /creator/wishes (Inspects pending wishes)
        Creator->>API: PATCH /creator/wishes/{wish_id} (action: approve)
        API->>DB: Update BirthdayWish (status: published, published_at: NOW)
    else Creator Policy = Auto-Publish Verified
        API->>DB: Update BirthdayWish (status: published, published_at: NOW)
        API-->>Client: Confirmed (Wish published live!)
    end

    Note over Client,DB: Wish is now visible on public wishes wall!
```

---

### 3.2. Named vs Anonymous Publication Privacy Flow

```mermaid
flowchart TD
    Submit["Contributor submits wish"] --> IdentityChoice{"Identity Selection"}
    
    IdentityChoice -->|Named Submission| NamedBranch["display_name = 'Rohan Sharma'<br/>is_anonymous = false"]
    IdentityChoice -->|Anonymous Submission| AnonBranch["display_name = NULL<br/>is_anonymous = true"]

    NamedBranch --> StorePrivate["Private Contact Storage:<br/>contributor_contacts.phone_number_encrypted = AES_256(phone)<br/>contributor_contacts.phone_number_hash = HMAC_SHA256(phone)"]
    AnonBranch --> StorePrivate

    StorePrivate --> ModerationPhase["Creator Moderation View<br/>(Requires X-Edit-Token)"]
    
    ModerationPhase --> PublicWall["Public API Endpoint<br/>GET /universes/{slug}/wishes"]

    PublicWall --> Serializer["Pydantic Output Serializer<br/>(WishPublicResponse)"]

    Serializer --> CheckAnon{"is_anonymous?"}
    CheckAnon -->|false| RenderNamed["Output JSON:<br/>display_name: 'Rohan Sharma'<br/>is_anonymous: false<br/>avatar: Initials 'RS'"]
    CheckAnon -->|true| RenderAnon["Output JSON:<br/>display_name: 'A Dear Friend'<br/>is_anonymous: true<br/>avatar: Celestial Stardust Icon"]

    RenderNamed --> ZeroLeakage["ZERO PII LEAKAGE GUARANTEE:<br/>phone_number, contact_id, raw_identity fields are completely omitted from Pydantic schema.<br/>Impossible to inspect from browser DevTools."]
    RenderAnon --> ZeroLeakage
```

---

### 3.3. Contributor Phone Verification & OTP Rate-Limiting Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unverified: Contributor inputs phone number
    
    Unverified --> OTPSent: Request OTP via SMS/WhatsApp
    note right of OTPSent
        - OTP generated (6-digit cryptographically random)
        - Salted hash stored in Redis/DB with 5m TTL
        - Rate limit: Max 1 OTP / 60 seconds per phone
        - Rate limit: Max 5 OTPs / 24 hours per IP
    end note

    OTPSent --> Verified: User inputs correct code within 5 minutes
    
    OTPSent --> AttemptFailed: User inputs incorrect code
    AttemptFailed --> OTPSent: Attempts < 3
    AttemptFailed --> LockedOut: Attempts >= 3
    
    OTPSent --> Expired: Time > 5 minutes
    Expired --> OTPSent: User clicks 'Resend OTP' (subject to cooldown)

    LockedOut --> [*]: Cooldown lock for 60 minutes
    Verified --> [*]: Contact verified; Wish unlocked for moderation
```

---

### 3.4. Recipient Consent & WhatsApp Configuration Flow

```mermaid
sequenceDiagram
    autonumber
    actor Creator as Birthday Creator
    participant Studio as Creation Studio (Frontend)
    participant API as FastAPI Backend
    participant DB as Neon PostgreSQL

    Creator->>Studio: Navigates to 'Automated Delivery' settings
    Creator->>Studio: Enters recipient country code (+91) & mobile number (9812345670)
    Creator->>Studio: Views affirmative legal disclaimer
    Creator->>Studio: Checks mandatory consent box ("I confirm Kuheli has consented...")
    Creator->>Studio: Clicks 'Save Notification Settings'

    Studio->>API: PUT /universes/{slug}/notification-settings (X-Edit-Token)
    API->>API: Validate E.164 phone format & country code
    API->>API: Encrypt phone number using AES-256-GCM
    API->>API: Compute blind HMAC-SHA256 index hash
    
    API->>DB: Upsert RecipientNotificationSettings (encrypted_phone, is_enabled: true)
    API->>DB: Insert NotificationConsent record:
    Note over API,DB: consent_status: active<br/>consent_source: creator_studio<br/>consent_text_version: v1.0<br/>ip_hash: SHA256(client_ip)<br/>consented_at: UTC NOW

    API->>API: Invoke Scheduler Engine
    API->>API: Calculate recipient next birthday instant (00:00:00 local timezone)
    API->>DB: Upsert NotificationJob (status: scheduled, scheduled_at_utc, idempotency_key)
    API-->>Studio: Returns confirmed delivery schedule preview

    opt Creator Later Revokes Consent
        Creator->>Studio: Unchecks WhatsApp delivery toggle
        Studio->>API: PUT /universes/{slug}/notification-settings (is_enabled: false)
        API->>DB: Update NotificationConsent (consent_status: revoked, revoked_at: NOW)
        API->>DB: Update NotificationJob (status: cancelled)
        API-->>Studio: Confirmation: Automated delivery cancelled
    end
```

---

### 3.5. Birthday Notification Scheduling & Delivery Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Scheduler as System Clock / Cron
    participant Redis as Redis Broker (ARQ)
    participant Worker as ARQ Background Worker
    participant DB as Neon PostgreSQL
    participant Meta as Meta WhatsApp Cloud API
    actor Celebrant as Birthday Celebrant

    Note over Scheduler,DB: Time ticks into recipient local midnight (e.g. 00:00:00 IST)
    Scheduler->>DB: Query due jobs: status = 'scheduled' AND scheduled_at_utc <= NOW()
    DB-->>Scheduler: Returns due NotificationJob (id: job_123, idempotency_key: uuid_abc)
    Scheduler->>Redis: Enqueue task: send_birthday_notification(job_id=job_123)
    
    Redis->>Worker: Worker picks up job_123
    Worker->>DB: BEGIN TRANSACTION
    Worker->>DB: SELECT FOR UPDATE on job_123
    Worker->>DB: Verify status is still 'scheduled' and consent is 'active'
    Worker->>DB: Update status = 'processing', locked_at = NOW()
    Worker->>DB: COMMIT TRANSACTION

    Worker->>DB: Decrypt recipient phone number via AES-256-GCM
    Worker->>Worker: Assemble pre-approved template 'birthday_celebration_invitation' parameters
    
    Worker->>Meta: POST https://graph.facebook.com/v21.0/{WABA_ID}/messages
    Note over Worker,Meta: Payload contains:<br/>template: birthday_celebration_invitation<br/>recipient: +919812345670<br/>params: [RecipientName, CreatorName, PublicURL]

    alt Meta Returns HTTP 200 (Accepted)
        Meta-->>Worker: HTTP 200: { messages: [{ id: "wamid.HBgL..." }] }
        Worker->>DB: Update NotificationJob (status: 'sent', attempt_count: 1)
        Worker->>DB: Insert NotificationDeliveryLog (status: 'sent', provider_message_id: 'wamid.HBgL...')
        Celebrant->>Celebrant: Phone chimes with birthday greeting!
    else Meta Returns Temporary Error (HTTP 5xx, Rate Limit)
        Meta-->>Worker: HTTP 500 / 429
        Worker->>DB: Update NotificationJob (status: 'scheduled', attempt_count: 1, next_retry_at: NOW + 1m)
        Worker->>DB: Insert NotificationDeliveryLog (status: 'failed_retryable', error: ...)
    else Meta Returns Permanent Error (HTTP 400 Invalid Number / Opted Out)
        Meta-->>Worker: HTTP 400: User not on WhatsApp / Blocked
        Worker->>DB: Update NotificationJob (status: 'failed', failure_reason: 'unreachable_number')
        Worker->>DB: Insert NotificationDeliveryLog (status: 'failed_permanent')
    end

    opt Webhook Delivery Status Reconciliation
        Meta->>Worker: POST /api/v1/webhooks/whatsapp (status: 'delivered' or 'read')
        Worker->>DB: Update NotificationDeliveryLog & NotificationJob (status: 'delivered')
    end
```

---

### 3.6. Media Upload, Verification & Cleanup Lifecycle

```mermaid
flowchart TD
    subgraph ClientStage["1. Client Ingress"]
        SelectFile["User selects Photo / Audio in Wish Composer"] --> ClientValidate["Client-Side Pre-validation:<br/>• File type (JPEG, PNG, WebP, MP3)<br/>• File size (<= 10MB photo, <= 15MB audio)<br/>• Max 3 photos, 1 audio note"]
    end

    subgraph SignatureStage["2. Cryptographic Authorization"]
        ClientValidate --> RequestSig["POST /wishes/{id}/media/signature<br/>(Requires X-Submission-Token)"]
        RequestSig --> ValidateServer["Server Validation & Folder Assignment:<br/>Folder: universes/{id}/wishes/{wish_id}/media/<br/>Generate public_id with timestamp<br/>Sign params with CLOUDINARY_API_SECRET"]
        ValidateServer --> ReturnSig["Return signature, timestamp, apiKey, public_id"]
    end

    subgraph UploadStage["3. Direct Cloudinary Stream"]
        ReturnSig --> CloudinaryUpload["Direct Client HTTPS POST to Cloudinary<br/>api.cloudinary.com/v1_1/{cloud}/upload"]
        CloudinaryUpload --> UploadResult{"Upload Succeeded?"}
        UploadResult -->|No| RetryClient["Client displays error & retry option"]
        UploadResult -->|Yes| ClientVerifyReq["Client receives Cloudinary payload<br/>POST /wishes/{id}/media/verify"]
    end

    subgraph VerificationStage["4. Authoritative Server Verification"]
        ClientVerifyReq --> ServerVerify["FastAPI calls Cloudinary Admin API server-to-server:<br/>• Confirms asset exists in target folder<br/>• Verifies bytes, format, dimensions, duration<br/>• Prevents forged client metadata"]
        ServerVerify --> VerifyCheck{"Matches Whitelist?"}
        VerifyCheck -->|No| CloudinaryPurge["Delete invalid asset from Cloudinary<br/>Return HTTP 400 Bad Request"]
        VerifyCheck -->|Yes| InsertDB["Insert into wish_media table<br/>Link to wish_id with display_order<br/>Status: verified"]
    end

    subgraph CleanupStage["5. Deletion & Orphan Janitor Lifecycle"]
        WishDeleted["Wish Deleted or Rejected by Creator"] --> CascadeDB["CASCADE: wish_media row deleted"]
        CascadeDB --> AsyncPurge["Async worker calls Cloudinary uploader.destroy()<br/>Purges asset from CDN"]
        
        OrphanScan["Periodic Cron: cleanup_orphaned_media.py"] --> ScanCloud["Scan Cloudinary wish media folders"]
        ScanCloud --> CompareDB["Compare against Neon wish_media table"]
        CompareDB -->|Asset missing in DB > 24 hours| ScrubOrphan["Purge unverified abandoned upload"]
    end

---

## 4. Provider Abstraction Layer

To ensure that notification and verification services are not tightly coupled to any single vendor, the platform defines strict abstract interfaces. WhatsApp and SMS providers implement these interfaces as swappable plugins:

```python
# Conceptual Architecture Interface (docs/phase-5/)
from abc import ABC, abstractmethod
from typing import Dict, Any, Optional

class NotificationProvider(ABC):
    """Abstract interface for external recipient notification dispatchers."""

    @abstractmethod
    async def send_template(
        self,
        recipient_phone_e164: str,
        template_name: str,
        template_parameters: Dict[str, Any],
        idempotency_key: str,
    ) -> Dict[str, Any]:
        """Dispatch a pre-approved message template to the recipient.
        
        Returns a dict containing provider_message_id, status, and raw response.
        Raises ProviderTemporaryError or ProviderPermanentError.
        """
        raise NotImplementedError

    @abstractmethod
    async def parse_webhook_status(
        self, payload: Dict[str, Any], signature: str
    ) -> Optional[Dict[str, Any]]:
        """Verify webhook signature and extract standardized delivery updates."""
        raise NotImplementedError


class VerificationProvider(ABC):
    """Abstract interface for contributor phone number OTP verification."""

    @abstractmethod
    async def dispatch_otp(
        self,
        phone_e164: str,
        otp_code: str,
        channel: str = "whatsapp",  # 'whatsapp' or 'sms'
    ) -> Dict[str, Any]:
        """Dispatch a one-time verification passcode to the contributor."""
        raise NotImplementedError
```

---

## 5. Background Worker Architecture (Redis + ARQ)

### 5.1. Why ARQ over Celery or Ephemeral Schedulers
| Dimension | Ephemeral / In-Memory (APScheduler) | Celery + RabbitMQ | **ARQ + Redis (Recommended)** |
| :--- | :--- | :--- | :--- |
| **Asyncio Native** | Yes | No (relies on prefork/threads) | **Yes (100% native Python `asyncio`)** |
| **Operational Weight** | Zero infrastructure (unreliable on restart) | Very Heavy (Erlang, complex broker) | **Minimal (single managed Redis instance)** |
| **Crash Durability** | Zero (lost on deploy/restart) | High | **High (backed by PostgreSQL dual-write)** |
| **FastAPI Synergy** | Poor multi-instance sync | Complex connection pooling | **Seamless (shares SQLAlchemy async engine)** |
| **Cloud Hosting Cost** | \$0 | \$30-\$60/mo | **\$0 (Upstash free tier) or \$7/mo (Render Redis)** |

### 5.2. Durable Dual-Write State Synchronization Pattern
ARQ uses Redis as an in-memory job queue for instant dispatch. Because Redis memory can be flushed during restarts or cloud maintenance, **Neon PostgreSQL is the permanent authoritative source of truth**:
1. When a notification is scheduled, a row is committed in Neon PostgreSQL (`notification_jobs`).
2. The job ID is pushed to Redis with an execution timestamp.
3. Every 5 minutes, an ARQ cron task (`reconcile_overdue_jobs`) queries Neon PostgreSQL for any jobs where `status = 'scheduled'` and `scheduled_at_utc <= NOW() + 10m` that are missing from Redis, re-enqueuing them safely.
4. If Redis completely disappears, zero jobs are lost; the worker simply reads directly from PostgreSQL.

---

## 6. Deployment Topology & Infrastructure Map

```mermaid
flowchart LR
    subgraph FrontendHosting["Frontend (Vercel)"]
        VercelSPA["React 19 Production SPA<br/>Edge CDN / HTTPS<br/>Custom Domain: alittleuniverse.com"]
    end

    subgraph BackendHosting["Backend Core (Render Web Service)"]
        FastAPIApp["FastAPI Uvicorn Async Cluster<br/>Auto-scaling / Zero-downtime deploys<br/>API URL: api.alittleuniverse.com"]
    end

    subgraph WorkerHosting["Worker Service (Render Background Worker)"]
        ARQDaemon["ARQ Asyncio Worker Daemon<br/>Processes due queues & cron jobs"]
    end

    subgraph ManagedData["Managed Cloud Infrastructure"]
        NeonPostgres[("Neon Serverless PostgreSQL<br/>Pooled asyncpg connection<br/>Location: AWS us-east-2")]
        UpstashRedis[("Managed Redis (Upstash / Render)<br/>TLS encryption / Persistence")]
        CloudinaryCDN[("Cloudinary Asset Cloud<br/>Media CDN & Transformations")]
    end

    subgraph ExternalAPIs["Meta Developer Platform"]
        MetaGraphAPI["WhatsApp Cloud API v21.0<br/>Webhook Subscriptions"]
    end

    VercelSPA -->|REST API Requests| FastAPIApp
    FastAPIApp -->|Async Pool| NeonPostgres
    FastAPIApp -->|Signed Upload Sigs| CloudinaryCDN
    FastAPIApp -->|Enqueue Jobs| UpstashRedis

    ARQDaemon -->|Job Coordination| UpstashRedis
    ARQDaemon -->|State & Audit Writes| NeonPostgres
    ARQDaemon -->|HTTPS Graph API| MetaGraphAPI
    MetaGraphAPI -->|Status Webhooks| FastAPIApp
```

---

## 7. Extensibility Architecture & Future Modularity

The Phase 5 architecture is intentionally engineered to accommodate future product expansions without structural refactoring:

1. **Video Wishes Support (Phase 5.x Extension)**:
   - `wish_media` table already includes `resource_type` and `duration` columns.
   - Enabling video requires simply whitelisting `video/mp4` and `video/webm` in `services/cloudinary_service.py` and provisioning Cloudinary video player components on the frontend.
2. **Wish Reactions & Guestbook Comments**:
   - Designed with isolated foreign key relationships (`wish_reactions.wish_id -> birthday_wishes.id`).
   - Adding emoji reactions requires zero schema alterations to `birthday_wishes`.
3. **Multi-Channel Notification Dispatchers**:
   - The abstract `NotificationProvider` allows seamless addition of `EmailProvider` (SendGrid / Postmark) or `SMSProvider` (Twilio) by implementing `send_template`.
4. **Feature Toggles per Universe**:
   - Universal feature flags stored in `universes` or settings table:
     - `wishes_enabled: bool` (Master toggle)
     - `anonymous_wishes_allowed: bool` (Creator choice)
     - `photo_wishes_allowed: bool`
     - `audio_wishes_allowed: bool`
     - `manual_moderation_required: bool` (Default true)
     - `whatsapp_delivery_enabled: bool`
