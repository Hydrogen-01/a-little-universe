# A Little Universe — Phase 5 WhatsApp Notification Design
## Meta Business Cloud API, Message Templates, Scheduling & Webhook Reconciliation
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. Provider Evaluation: Direct Meta Cloud API vs Twilio

For delivering birthday surprise notifications on WhatsApp, two primary integration paths exist:

| Architectural Dimension | Direct Meta WhatsApp Cloud API (v21.0) | Twilio Programmable Messaging (WhatsApp) |
| :--- | :--- | :--- |
| **Directness & Latency** | Direct HTTP integration with Meta Graph API servers. Zero middleware overhead. | Proxied through Twilio infrastructure; additional hop. |
| **Operational Cost** | Pure Meta wholesale rates: charges per 24-hour conversation window. | Meta conversation rate + Twilio markup ($\sim \$0.005$ per message). |
| **Authentication Templates** | Native support for OTP buttons (Copy Code, 1-Tap Autofill). | Supports templates but configuration is routed through Twilio console. |
| **Developer Onboarding** | Requires Meta Business Manager verification and System User access token. | Fast developer sandbox setup; simplified phone number provisioning. |
| **Architectural Decision** | **Primary Production Provider**: Zero markup, native Graph API v21.0 features. | **Development Fallback**: Ideal for local staging and sandboxed integration tests. |

---

## 2. Meta Business Cloud API & Setup Prerequisites

To send business-initiated birthday notifications outside the 24-hour customer service window, the platform must satisfy Meta's official onboarding prerequisites (Graph API v21.0):

```mermaid
flowchart TD
    Step1["1. Meta Business Manager<br/>(business.facebook.com)"] --> Step2["2. Business Verification<br/>(Submit business registration & legal documents)"]
    Step2 --> Step3["3. WhatsApp Business Account (WABA)<br/>Create WABA inside Business Manager"]
    Step3 --> Step4["4. Provision Dedicated Phone Number<br/>Register phone number (clean, not registered on personal WA)"]
    Step4 --> Step5["5. System User & Permanent Token<br/>Create Admin System User with 'whatsapp_business_messaging' scope"]
    Step5 --> Step6["6. Pre-Approve Message Templates<br/>Submit Utility & Authentication templates for Meta review"]
    Step6 --> Step7["7. Configure Webhook Subscriptions<br/>Subscribe to 'messages' field with HTTPS endpoint & verify token"]
```

### Official Meta Developer References:
- **Meta Cloud API Documentation**: `https://developers.facebook.com/docs/whatsapp/cloud-api` *(Accessed: November 2026)*
- **Meta Conversation-Based Pricing**: `https://developers.facebook.com/docs/whatsapp/pricing` *(Accessed: November 2026)*
- **Meta Message Templates API**: `https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates` *(Accessed: November 2026)*

---

## 3. The 24-Hour Customer Service Window & Template Architecture

### 3.1. Official Meta Rules
1. **Business-Initiated Messages**: Outside the 24-hour customer service window, businesses **cannot** send free-form text messages. All outbound messages **must** use a pre-approved Meta Message Template.
2. **Template Categories**:
   - **Utility Templates**: Confirm, update, or deliver a requested transaction/event (e.g. scheduled birthday celebration delivery).
   - **Authentication Templates**: Deliver one-time passcodes (OTPs) for phone number verification.
   - **Marketing Templates**: Promotional messages (strictly unused by A Little Universe).
3. **Customer-Initiated 24-Hour Window**: If the recipient replies to a message, a free-form 24-hour customer service window opens.

### 3.2. Proposed Meta Message Templates

#### Template 1: Recipient Birthday Celebration Notification
- **Template Name**: `birthday_celebration_invitation`
- **Category**: `UTILITY`
- **Language**: English (`en_US`)
- **Body Text**:
  > *"Happy Birthday, {{1}}! ✨ A personalized universe of love, memories, and wishes has been handcrafted for you by {{2}} and your closest friends. Tap below to step inside: {{3}}"*
- **Sample Parameters**:
  - `{{1}}`: Recipient Name (e.g., `Kuheli`)
  - `{{2}}`: Creator Name (e.g., `Sudip Saha`)
  - `{{3}}`: Universe URL (e.g., `https://alittleuniverse.com/birthday/kuheli-birthday-02c7`)
- **Interactive Button**: Quick Reply or URL button: *"Explore Your Universe"*

#### Template 2: Contributor Phone Verification OTP
- **Template Name**: `contributor_verification_code`
- **Category**: `AUTHENTICATION`
- **Language**: English (`en_US`)
- **Body Text**:
  > *"{{1}} is your verification code for A Little Universe. For your security, do not share this code with anyone. Valid for 5 minutes."*
- **Component**: Button type `OTP` with `copy_code` action.

---

## 4. Scheduling Engine & Recipient Timezone Synchronization

### 4.1. Recipient Midnight Math
The notification must dispatch at exactly `00:00:00` on the birthday in the recipient's configured IANA timezone:
1. When the creator configures notifications, the backend calls the pure timezone calculation engine:
   $$\text{Target UTC} = \text{calculateNextBirthdayMidnight}(\text{birthday\_date}, \text{recipient\_timezone})$$
2. For example, if recipient timezone is `Asia/Kolkata` (UTC+5:30) and birthday is November 16:
   $$\text{Local Midnight: } 2027\text{-}11\text{-}16\ 00:00:00\ \text{IST} \implies \text{UTC Instant: } 2027\text{-}11\text{-}15\ 18:30:00\ \text{UTC}$$
3. The row is inserted into `notification_jobs` with `scheduled_at_utc = '2027-11-15 18:30:00Z'`.

---

## 5. Defensively Monitored At-Most-Once Delivery Architecture

### 5.1. The Dual-Write Boundary Gap & Idempotency Limitations
A critical discovery in our Meta API audit is that **Meta's `POST /{phone_number_id}/messages` does not accept client-provided idempotency keys**.

This creates an unavoidable distributed systems challenge:
If an ARQ worker calls Meta API, Meta accepts the message and sends it to WhatsApp, but the worker crashes (host restart, OOM killer, network cut) before PostgreSQL can record the response, the job remains in `processing`.

If a recovery mechanism blindly retried all `processing` jobs, the celebrant would receive a **duplicate WhatsApp message**.

### 5.2. Duplicate Suppression & Webhook Reconciliation Pattern

To eliminate duplicate dispatches, the platform establishes **Defensively Monitored At-Most-Once Delivery with Duplicate Suppression and Webhook Reconciliation**:

```mermaid
sequenceDiagram
    autonumber
    participant Worker as ARQ Background Worker
    participant DB as Neon PostgreSQL
    participant Meta as Meta Graph API v21.0
    participant Webhook as Webhook Receiver API
    actor Recipient as Birthday Celebrant

    Worker->>DB: Claim job (SELECT FOR UPDATE WHERE status='scheduled')
    Worker->>DB: UPDATE status='processing', locked_at=NOW(), worker_id='worker-1'
    Worker->>Meta: POST /v21.0/{phone_number_id}/messages (Template)

    alt Normal Success Flow
        Meta-->>Worker: HTTP 200 OK (wamid.HBgM...)
        Worker->>DB: UPDATE status='sent', provider_message_id=wamid, completed_at=NOW()
    else Worker Crash After Meta Accepts Message
        Note over Worker: Worker crashes before updating DB!
        Note over DB: Job remains stuck in 'processing' status
        Meta->>Recipient: Delivers WhatsApp Message
        Meta->>Webhook: POST /webhooks/whatsapp (status='delivered', wamid, recipient)
        Webhook->>DB: Query job for recipient within execution window
        Webhook->>DB: Reconcile orphaned job: UPDATE status='delivered', provider_message_id=wamid
        Note over DB: Orphaned job safely reconciled without duplicate dispatch!
    else Ambiguous Timeout Supervisor
        Note over DB: Supervisor runs every 60s for locked_at < NOW() - 5m
        DB->>DB: UPDATE status='ambiguous_timeout' (Do NOT re-dispatch!)
        Note over DB: Awaits webhook delivery receipt for 30 minutes before alerting admin
    end
```

### 5.3. Retry Matrix for Provider Errors

| HTTP Status / Condition | Provider Classification | System Handling Strategy | Maximum Attempts |
| :--- | :--- | :--- | :--- |
| **HTTP 400 (Bad Request)** | Invalid template, malformed number, template param mismatch | **Permanent Failure**: Mark job as `failed` immediately. Zero retries. | 1 |
| **HTTP 401 / 403** | Expired access token, permission scope revoked | **Permanent Failure**: Mark job as `failed`, trigger admin critical alert. | 1 |
| **HTTP 429 (Too Many Requests)** | Rate limiting on Meta phone number tier | **Transient**: Exponential backoff (1 min, 5 mins, 15 mins). | 3 |
| **HTTP 500 / 502 / 503 / 504** | Meta service disruption or gateway timeout | **Ambiguous**: Record error, check webhook delivery logs before retry. | 3 |
| **Lock Timeout (> 5 mins)** | Worker crash or hung thread | **Ambiguous Timeout**: Set `status = 'ambiguous_timeout'`; await webhook reconciliation. | 1 |

---

## 6. Meta Webhook Delivery Tracking & Inbound Event Processing

Meta webhooks provide real-time updates and are essential for delivery reconciliation and privacy opt-out:

### 6.1. Webhook Signature Verification (`X-Hub-Signature-256`)
Every inbound webhook POST from Meta includes an HMAC-SHA256 signature in the `X-Hub-Signature-256` header. The receiver validates this signature against the raw request body using `META_APP_SECRET`. Unsigned or mismatched requests are rejected with HTTP 401.

### 6.2. Recipient Opt-Out Protocol (`STOP` / `UNSUBSCRIBE`)
Under privacy best practices and DPDP Act compliance:
1. When a recipient replies to a WhatsApp notification with `STOP`, `UNSUBSCRIBE`, or `CANCEL`:
2. The inbound message webhook identifies the recipient phone number.
3. The platform computes `HMAC-SHA256(phone, BLIND_INDEX_KEY)` and locates the matching `recipient_notification_settings` row.
4. Updates `opt_out = true`, `opt_out_at = NOW()`, and cancels any pending notification jobs.

---

## 7. Cost & Infrastructure Financial Model (Estimates)

> [!NOTE]
> All pricing figures below are **estimates** based on Meta's published conversation-based rate cards (November 2026). Actual costs fluctuate based on Meta pricing revisions, currency exchange rates, and monthly volume tiers.

### 7.1. Meta Conversation-Based Pricing Breakdown (2026 Baseline Estimates)
Meta charges per 24-hour conversation window initiated by a business template:

| Template Category | Market: India (INR Estimate) | Market: North America (USD Estimate) | Market: Europe (EUR Estimate) |
| :--- | :--- | :--- | :--- |
| **Utility Template** (`birthday_celebration_invitation`) | $\sim ₹0.11 - ₹0.15$ | $\sim \$0.015 - \$0.025$ | $\sim €0.020 - €0.035$ |
| **Authentication Template** (`contributor_verification_code`) | $\sim ₹0.11 - ₹0.15$ | $\sim \$0.014 - \$0.022$ | $\sim €0.018 - €0.030$ |
| **Service Conversation** (User-initiated reply) | Free (within 24 hours) | Free (within 24 hours) | Free (within 24 hours) |

### 7.2. Monthly Operational Projections (Estimated 1,000 Universes / Month)
- **1,000 Recipient Notifications**: $\sim 1,000 \times ₹0.15 = ₹150$ (\$1.80 USD).
- **10,000 Contributor OTPs (if WhatsApp Auth used)**: $\sim 10,000 \times ₹0.12 = ₹1,200$ (\$14.40 USD).
- **Total Estimated WhatsApp API Cost**: $\sim ₹1,350$ (\$16.20 USD) per month.

---
*End of Phase 5 WhatsApp Notification Design Document*
