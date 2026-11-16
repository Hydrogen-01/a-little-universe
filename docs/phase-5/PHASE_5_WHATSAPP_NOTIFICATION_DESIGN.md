# A Little Universe — Phase 5 WhatsApp Notification Design
## Meta Business Cloud API, Message Templates, Scheduling & Webhook Reconciliation

---

## 1. Provider Evaluation: Direct Meta Cloud API vs Twilio

To determine the most robust, cost-effective, and compliant notification infrastructure, the platform evaluated the two leading enterprise WhatsApp messaging channels:

| Evaluation Dimension | Meta WhatsApp Business Cloud API (Official Direct) | Twilio Messaging API for WhatsApp | Architectural Recommendation |
| :--- | :--- | :--- | :--- |
| **Directness & Latency** | Direct HTTP connection to Meta Graph API endpoints (`graph.facebook.com/v21.0/`). Sub-second delivery. | Intermediary proxy layer. Additional network hop between application and Meta. | **Meta Direct**: Lowest latency, zero intermediary points of failure. |
| **Pricing & Margin Markup** | Direct Meta conversation pricing (Utility template in India: $\sim ₹0.12 - ₹0.35$ per conversation). | Twilio charges Meta fee **plus** a \$0.005 per message carrier markup. | **Meta Direct**: Up to 60% cheaper at scale; zero markup on raw Meta rates. |
| **Template Flexibility** | Native template management via Meta Business Manager and Graph API. Supports one-tap authentication and dynamic URL buttons. | Templates must be dual-registered and approved through Twilio Console and Meta. | **Meta Direct**: Single source of truth for template approval and testing. |
| **Webhook Delivery** | Native delivery receipts (`sent`, `delivered`, `read`) with HMAC-SHA256 signature verification. | Standard Twilio webhook format, requiring custom payload translation. | **Meta Direct**: Native status tracking with granular error codes. |
| **Implementation Complexity** | Requires Meta Business verification and System User Access Token management. | Simpler initial onboarding via Twilio Sandbox. | **Twilio** for early prototype sandbox; **Meta Direct** for production release. |

**Architectural Decision**:
The platform implements an abstract `NotificationProvider` layer. The production provider is **Meta WhatsApp Business Cloud API**, with an optional **Twilio Sandbox fallback** for local offline developer testing.

---

## 2. Meta Business Cloud API & Setup Prerequisites

To send business-initiated birthday notifications outside the 24-hour customer service window, the platform must satisfy Meta's official onboarding prerequisites:

```mermaid
flowchart TD
    Step1["1. Meta Business Manager<br/>(business.facebook.com)"] --> Step2["2. Business Verification<br/>(Submit business registration & legal documents)"]
    Step2 --> Step3["3. WhatsApp Business Account (WABA)<br/>Create WABA inside Business Manager"]
    Step3 --> Step4["4. Provision Dedicated Phone Number<br/>Register phone number (clean, not registered on personal WA)"]
    Step4 --> Step5["5. System User & Permanent Token<br/>Create Admin System User with 'whatsapp_business_messaging' scope"]
    Step5 --> Step6["6. Pre-Approve Message Templates<br/>Submit Utility & Authentication templates for Meta review"]
    Step6 --> Step7["7. Configure Webhook Subscriptions<br/>Subscribe to 'messages' field with HTTPS endpoint & verify token"]
```

### Required Production Secrets & Configuration:
- `WHATSAPP_CLOUD_API_VERSION`: `"v21.0"`
- `WHATSAPP_PHONE_NUMBER_ID`: Numerical ID assigned to the dedicated business sender number.
- `WHATSAPP_BUSINESS_ACCOUNT_ID` (WABA ID): Numerical ID of the WhatsApp Business Account.
- `WHATSAPP_SYSTEM_USER_ACCESS_TOKEN`: Permanent 60-day or non-expiring System User Token.
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: Cryptographically random secret string for webhook handshake.
- `WHATSAPP_APP_SECRET`: Meta App Secret used to verify `X-Hub-Signature-256` HMAC signatures.

---

## 3. The 24-Hour Customer Service Window & Template Architecture

### 3.1. Official Meta Rules
1. **The 24-Hour Service Window**:
   - Opens only when a WhatsApp user initiates a message to the business phone number.
   - Inside this window, the business can send free-form session messages without templates.
2. **Business-Initiated Messaging (The Birthday Use Case)**:
   - When sending an automated midnight birthday notification, the recipient has **not** initiated a conversation within the preceding 24 hours.
   - Meta strictly prohibits sending free-form messages outside the 24-hour window.
   - **All birthday notifications must strictly use pre-approved Message Templates.**
3. **Template Category Selection**:
   - Meta enforces three distinct categories: **Marketing**, **Utility**, and **Authentication**.
   - **Utility Category**: Used for customer-consented, transactional updates and event notifications. Lower conversation fee and faster approval.
   - **Authentication Category**: Exclusively used for OTP code verification (with auto-fill copy buttons).

### 3.2. Proposed Meta Message Templates

#### Template 1: Recipient Birthday Celebration Notification
- **Template Name**: `birthday_celebration_invitation`
- **Category**: `UTILITY`
- **Language**: `en` (English)
- **Header**: Text: `"A Special Universe For You ✨"`
- **Body Text**:
  > *"Happy Birthday, {{1}}! 🎂\n\nA bespoke birthday universe filled with memories, a personal love letter, and heartfelt wishes from your loved ones has been handcrafted for you by {{2}}.\n\nTap the button below to step inside your universe:"*
- **Button Component**:
  - Type: `URL`
  - Text: `"Open Your Universe ✨"`
  - Target URL: `https://alittleuniverse.com/birthday/{{3}}`
- **Template Parameters**:
  - `{{1}}`: Recipient Name (e.g., `"Kuheli"`)
  - `{{2}}`: Creator Name (e.g., `"Sudip"`)
  - `{{3}}`: Public Slug (e.g., `"kuheli-birthday-02c7"`)

#### Template 2: Contributor Phone Verification OTP
- **Template Name**: `contributor_verification_code`
- **Category**: `AUTHENTICATION`
- **Language**: `en`
- **Body Text**:
  > *"{{1}} is your A Little Universe verification code. For your security, never share this code with anyone."*
- **Button Component**:
  - Type: `COPY_CODE`
  - Text: `"Copy Code"`
- **Template Parameters**:
  - `{{1}}`: 6-digit numeric OTP code (e.g., `"481920"`)

---

## 4. Scheduling Engine & Recipient Timezone Synchronization

### 4.1. Recipient Midnight Math
The scheduling calculation is purely mathematical and visitor-independent, sharing the exact rules verified in `frontend/src/utils/countdownEngine.js`:

```mermaid
flowchart TD
    Config["Creator sets recipient birthday: '2006-11-16'<br/>Recipient timezone: 'Asia/Kolkata'"] --> CalcTarget["Scheduler calculates target local instant:<br/>Year: 2027<br/>Month: 11<br/>Day: 16<br/>Hour: 00, Minute: 00, Second: 00"]
    
    CalcTarget --> UTCConversion["Iterative UTC Conversion Engine:<br/>Resolves exact physical UTC instant for recipient midnight<br/>Target UTC: 2027-11-15 18:30:00 UTC"]
    
    UTCConversion --> DBStore["Insert NotificationJob:<br/>scheduled_at_utc = '2027-11-15 18:30:00+00'<br/>status = 'scheduled'<br/>idempotency_key = UUIDv4"]

    DBStore --> LeapCheck{"Feb 29 Birthday in Non-Leap Year?"}
    LeapCheck -->|Yes| March1["Adjust local target date to March 1"]
    LeapCheck -->|No| DirectDate["Use natural calendar date"]
```

### 4.2. Handling Re-Schedules and Edits
If the creator updates either `birthday_date` or `recipient_timezone` in the Creation Studio:
1. The backend triggers `reschedule_notification_job(universe_id)`.
2. Any unexecuted job with `status = 'scheduled'` is marked as `cancelled`.
3. A fresh job is calculated and inserted with updated UTC delivery timestamps.

---

## 5. Idempotency, Retries & Worker Resilience

### 5.1. At-Most-Once Delivery Guarantee
A birthday notification must **never** be dispatched twice to the same recipient. The architecture enforces three levels of deduplication:

1. **Database Row Lock (`SELECT FOR UPDATE`)**:
   When an ARQ worker picks up a due job, it begins a database transaction and locks the row.
   ```sql
   SELECT * FROM notification_jobs 
   WHERE id = :job_id AND status = 'scheduled' 
   FOR UPDATE;
   ```
   If a competing worker attempts to claim the same job, it receives zero rows.
2. **Immutable Idempotency Key**:
   The `idempotency_key` is passed to the Meta API via query headers or external reference tracking.
3. **Immediate State Transition**:
   Before dispatching the HTTP request to Meta, the job status is committed as `'processing'`.

### 5.2. Retry & Exponential Backoff Matrix

```mermaid
stateDiagram-v2
    [*] --> Scheduled: Created by scheduler
    
    Scheduled --> Processing: Worker claims row (Row Lock)
    
    Processing --> Sent: Meta returns HTTP 200 (Accepted)
    
    Processing --> TemporaryFailure: Meta returns HTTP 5xx or 429
    TemporaryFailure --> Scheduled: attempt_count < 5 (Exponential Backoff)
    TemporaryFailure --> Failed: attempt_count >= 5 (Permanent Failure)

    Processing --> PermanentFailure: Meta returns HTTP 4xx (Invalid Number / Blocked)
    PermanentFailure --> Failed: Status = 'failed'

    Sent --> Delivered: Webhook status = 'delivered'
    Delivered --> Read: Webhook status = 'read'
    
    Scheduled --> Cancelled: Creator revokes consent or changes date
```

#### Backoff Schedule:
- **Attempt 1**: Target Delivery Instant ($T_0$).
- **Attempt 2**: $T_0 + 60\text{ seconds}$ (1 minute).
- **Attempt 3**: $T_0 + 300\text{ seconds}$ (5 minutes).
- **Attempt 4**: $T_0 + 900\text{ seconds}$ (15 minutes).
- **Attempt 5**: $T_0 + 3600\text{ seconds}$ (1 hour - final attempt).

---

## 6. Meta Webhook Delivery Tracking & Status Reconciliation

Meta Cloud API sends asynchronous webhook updates to confirm delivery and read status.

```mermaid
sequenceDiagram
    autonumber
    participant Meta as Meta WhatsApp Cloud API
    participant Ingress as FastAPI Webhook (/webhooks/whatsapp)
    participant DB as Neon PostgreSQL (delivery_logs)

    Meta->>Ingress: POST /api/v1/webhooks/whatsapp
    Note over Meta,Ingress: Headers: X-Hub-Signature-256 = sha256=...<br/>Body: statuses[0].status = "delivered"

    Ingress->>Ingress: Compute HMAC-SHA256(raw_body, WHATSAPP_APP_SECRET)
    Ingress->>Ingress: Verify signature matches header
    
    Ingress->>DB: Query notification_delivery_logs by provider_message_id
    Ingress->>DB: Update delivery_logs.delivered_at = NOW()
    Ingress->>DB: Update notification_jobs.status = "delivered"
    
    Ingress-->>Meta: HTTP 200 OK (Processed in < 500ms)
```

---

## 7. Cost & Infrastructure Financial Model

### 7.1. Meta Conversation-Based Pricing Breakdown (2026 Baseline)
Meta charges per 24-hour conversation window initiated by a business template:

| Template Category | Market: India (INR) | Market: North America (USD) | Market: Europe (EUR) |
| :--- | :--- | :--- | :--- |
| **Utility Template** (`birthday_celebration_invitation`) | $\sim ₹0.12 - ₹0.35$ | $\sim \$0.015 - \$0.025$ | $\sim €0.020 - €0.035$ |
| **Authentication Template** (`contributor_verification_code`) | $\sim ₹0.11 - ₹0.20$ | $\sim \$0.014 - \$0.022$ | $\sim €0.018 - €0.030$ |
| **Service Conversation** (User-initiated reply) | Free (within 24 hours) | Free (within 24 hours) | Free (within 24 hours) |

*Note: Exact per-market rates fluctuate periodically based on Meta's official country-specific rate card and currency conversion rates.*

### 7.2. Monthly Operational Projections (1,000 Universes / Month)
- **1,000 Recipient Notifications**: $\sim 1,000 \times ₹0.30 = ₹300$ (\$3.60 USD).
- **3,000 Contributor OTP Verifications**: $\sim 3,000 \times ₹0.15 = ₹450$ (\$5.40 USD).
- **Managed Redis (Upstash Free Tier / Render \$7/mo)**: \$0 to \$7.00 USD.
- **Estimated Total Messaging Overhead**: **$9.00 - $16.00 USD / month**.
- Highly economical and viable for a creator-centric platform.
