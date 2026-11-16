# A Little Universe — Phase 5 WhatsApp Notification Design
## Meta Business Cloud API, Message Templates, Scheduling & Webhook Reconciliation
### [STATUS: OFFICIALLY CANCELLED FOR CURRENT RELEASE — PRESERVED FOR HISTORICAL REFERENCE ONLY]

> [!WARNING]
> **ARCHITECTURAL OVERRIDE (Phase 5.0.2)**:  
> As directed in the Master Project Instruction, all automated WhatsApp messaging, Meta Cloud API integration, SMS provider fallback, recipient phone collection, OTP verification, notification scheduling, Redis/ARQ worker infrastructure, and webhook reconciliation have been **OFFICIALLY CANCELLED** for the current production release.  
> 
> This document is preserved strictly as an architectural record for potential future exploration. **No code, database migrations, or infrastructure from this document will be implemented in the current production release.**

---

## 1. Summary of Cancelled Scope

The following architectural components are cancelled from the active roadmap:

| Cancelled Component | Historical Purpose | Reason for Cancellation |
| :--- | :--- | :--- |
| **Meta WhatsApp Cloud API (v21.0)** | Automated midnight birthday greeting dispatch. | Eliminates provider onboarding friction, Meta Business Verification delays, and recurring messaging costs. |
| **WhatsApp Authentication & Utility Templates** | OTP delivery & midnight invitation message. | Contributor phone verification removed to preserve zero-friction user participation. |
| **Redis + ARQ Background Worker** | Scheduled cron polling and midnight dispatch. | Eliminates unnecessary background worker infrastructure and server memory overhead. |
| **Inbound Webhook Status Reconciliation** | Webhook listener for message status & STOP opt-out. | No external notifications; webhook infrastructure is not required. |

---

## 2. Historical Architecture Reference (Archived)

*The remainder of this document contains the Phase 5.0 architectural design as evaluated prior to cancellation.*

### 2.1. Provider Evaluation: Direct Meta Cloud API vs Twilio
For delivering birthday surprise notifications on WhatsApp, two primary integration paths were evaluated:
- **Direct Meta WhatsApp Cloud API (v21.0)**: Direct HTTP integration with Meta Graph API servers. Zero middleware overhead. Pure Meta wholesale rates.
- **Twilio Programmable Messaging (WhatsApp)**: Proxied through Twilio infrastructure; additional hop. Meta rate + Twilio markup.

### 2.2. The 24-Hour Customer Service Window & Template Architecture
1. **Business-Initiated Messages**: Outside the 24-hour customer service window, all outbound messages required a pre-approved Meta Message Template.
2. **Evaluated Templates**:
   - `birthday_celebration_invitation` (UTILITY category): Delivered universe link at midnight.
   - `contributor_verification_code` (AUTHENTICATION category): Delivered OTP with Copy Code button.

### 2.3. Scheduling Engine & Recipient Timezone Synchronization
Notification scheduling was designed to calculate `Target UTC = calculateNextBirthdayMidnight(birthday_date, recipient_timezone)` and enqueue a row in `notification_jobs`.

### 2.4. Idempotency & Webhook Reconciliation
Addressed the dual-write boundary gap where workers could crash after Meta accepts a message, introducing the `ambiguous_timeout` state and status webhook reconciliation.

---
*End of Archived WhatsApp Notification Design Document*
