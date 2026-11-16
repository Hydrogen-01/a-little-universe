# A Little Universe — Phase 5 Product Requirements Document (PRD)
## Collaborative Birthday Wishes, Anonymous Contributions & Automated WhatsApp Delivery
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. Executive Summary & Product Vision

### 1.1. Product Vision
**A Little Universe** was founded by **Sudip Saha** with a singular, poetic mission: *"Every person deserves their own little universe."* 

In Phases 1 through 4.3, the platform mastered the intimate 1-on-1 experience: an author crafts a bespoke digital sanctuary for a loved one featuring live timezone-aware countdowns, tactile wax-sealed love letters, curated ambient soundtracks, and celestial memory galleries.

**Phase 5 transforms A Little Universe from a private digital gift into a global, collective constellation of love.** The platform evolves into a **collaborative birthday celebration platform**, empowering friends, family members, colleagues, and distant well-wishers worldwide to contribute heartfelt messages, voice notes, audio recordings, and photographs to a single shared universe.

Furthermore, Phase 5 bridges the digital universe to real life through **automated, recipient-timezone-synchronized WhatsApp delivery**. On the exact stroke of midnight in the recipient's home timezone, a personalized celebration alert delivers the bespoke universe directly to the celebrant's phone.

### 1.2. Core Product Principle
> **"One birthday universe. Many contributors. One memorable celebration."**

---

## 2. Approved Product Decisions (Baseline Standards)

The following core architectural and product decisions have been reviewed and approved. They serve as fixed constraints for all Phase 5 designs:

| # | Product Decision | Approved Policy | Architectural Impact |
| :--- | :--- | :--- | :--- |
| **D-1** | **Mandatory Contributor Phone** | Every contributor must provide a valid international phone number prior to wish publication. | Collected separately from public display name; strictly encrypted at rest via AES-256-GCM; HMAC blind indexed; never exposed in public APIs; used for abuse prevention, moderation, and identity ownership. |
| **D-2** | **Privacy Separation: Three Tiers of Identity** | The platform enforces strict structural separation between Public Display Identity, Private Contributor Contact Info, and Platform-Only Verification Identity. | Anonymous submissions omit display names from public payloads; database separates public wish content from encrypted contact records; creator views respect contributor anonymity. |
| **D-3** | **Isolated Recipient WhatsApp Contact** | The recipient's WhatsApp number is provided privately by the universe creator, never derived from contributors. | Stored in dedicated recipient contact configuration; encrypted at rest; validated against international format standards; never leaked to public endpoints or linked to contributors. |
| **D-4** | **Third-Party Consent Assertion & Recipient Opt-Out** | Automated delivery requires unambiguous creator affirmation of recipient consent, coupled with mandatory recipient opt-out mechanisms. | Creator checkbox is recorded as third-party assertion of consent; inbound webhooks monitor `STOP` / `UNSUBSCRIBE` keywords to instantly cancel jobs and mark recipient opted out. |
| **D-5** | **Recipient-Timezone Midnight Delivery** | WhatsApp notification is scheduled strictly for `00:00:00` on the birthday in the recipient's configured IANA timezone. | Evaluated via pure timezone arithmetic engine (`countdownEngine.js` rules); honors Feb 29 $\to$ Mar 1 non-leap year policy and DST shifts. |
| **D-6** | **Strict Media Isolation Invariant** | Contributor wish photos/audio must never collide with or pollute the creator's 11-photo gallery or custom soundtrack. | Explicit database modeling (`wish_media` vs `universe_media`), distinct Cloudinary folder hierarchies (`universes/{slug}/wishes/{wish_id}/media/`), and strict query type filtering. |
| **D-7** | **Zero-Account Philosophy Preserved** | Neither creators nor contributors are forced to register traditional email/password accounts. | Creator authentication relies on cryptographically secure fragment-encoded edit tokens (`#edit=...`); contributor draft ownership uses cryptographically random UUIDv4 submission tokens (`draft_token`). |

---

## 3. Contributor Identity Tiers & Privacy Model

To eliminate any ambiguity regarding privacy, data access, and anonymity, the system formally establishes **three distinct tiers of identity**:

```mermaid
flowchart TD
    subgraph Tier1["1. Public Display Identity"]
        T1_Name["display_name: 'Rohan Sharma' OR 'A Kind Soul' (Celestial Pseudonym)"]
        T1_Access["Visible to: Public Visitors, Creator, Recipient"]
    end

    subgraph Tier2["2. Private Contributor Contact Information"]
        T2_Phone["phone_number_encrypted (AES-256-GCM)<br/>phone_number_hash (HMAC-SHA256 Blind Index)"]
        T2_Access["Visible to: Platform Backend (in-memory only), System Admin (Audit)"]
    end

    subgraph Tier3["3. Platform-Only Verification Identity"]
        T3_Security["verification_code_hash (Keyed HMAC-SHA256)<br/>verification_salt (16-byte random salt)<br/>IP Hash & Verification Counters"]
        T3_Access["Visible to: Security Verification Subsystem Only"]
    end
```

### 3.1. Identity Access Control Matrix

| Identity Attribute | Public Wall Visitors | Birthday Creator (Named Wish) | Birthday Creator (Anonymous Wish) | Recipient | Platform Admin / System |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Display Name** | Visible (`display_name`) | Visible | Celestial Pseudonym (e.g., "A Kind Soul") | Visible | Visible |
| **Wish Message & Media** | Visible | Visible (in Moderation Hub) | Visible (in Moderation Hub) | Visible | Visible |
| **Masked Phone Number** | **Hidden (404/Omitted)** | Visible (e.g. `+91 ••••• ••210`) * | **Hidden (100% Redacted)** * | **Hidden** | Encrypted / Blind Index |
| **Full Phone Number** | **Hidden** | **Hidden** | **Hidden** | **Hidden** | AES-256-GCM Encrypted |
| **OTP & Verification Data** | **Hidden** | **Hidden** | **Hidden** | **Hidden** | Keyed HMAC (Zero Plaintext) |

*\* Note: Masked phone visibility for named contributors and complete redaction for anonymous contributors are documented as the platform's privacy-preserving recommendations and are marked as awaiting creator approval (see Section 8).*

---

## 4. User Personas & Stakeholder Roles

```mermaid
flowchart TD
    Creator["Birthday Creator<br/>(Author / Experience Owner)"]
    Recipient["Birthday Celebrant<br/>(Recipient)"]
    Contributor["Well-Wisher<br/>(Friend / Family / Colleague)"]
    Admin["Platform Administrator<br/>(Safety & Moderation)"]

    Creator -->|Builds Experience & Moderates| Universe["Birthday Universe Page"]
    Contributor -->|Submits Text, Voice, Photos| Universe
    Universe -->|Delivers Automated Midnight Link| Recipient
    Admin -->|Monitors Abuse & System Health| Platform["A Little Universe Engine"]
```

### 4.1. Birthday Creator (Experience Owner)
- **Profile**: A partner, parent, child, or close friend organizing the celebration.
- **Goals**: Create an unforgettable birthday milestone; invite loved ones to contribute; review and curate submitted messages; schedule automatic WhatsApp delivery to surprise the recipient.
- **Pain Points**: Fear of inappropriate or unvetted content appearing on the birthday page; anxiety over whether the surprise link will deliver on time.

### 4.2. Birthday Celebrant (Recipient)
- **Profile**: The person being celebrated.
- **Goals**: Feel deeply loved and remembered; read warm messages from friends across different stages of life; listen to audio notes; view memorable pictures.
- **Pain Points**: Receiving notifications at inappropriate hours (e.g., 3:00 AM due to server timezone mismatch); receiving spam or unconsented messages.

### 4.3. Contributor (Well-Wisher)
- **Profile**: A friend, distant relative, or coworker invited to leave a message.
- **Goals**: Express love, gratitude, or funny memories easily without registering an account; optionally share personal photos or voice recordings; choose whether their name is displayed or kept anonymous.
- **Pain Points**: Tedious registration forms; fear of spam or unsolicited marketing resulting from sharing their phone number; fear of anonymous confessions being accidentally deanonymized.

### 4.4. Platform Administrator / Safety Officer
- **Profile**: System operators responsible for platform integrity.
- **Goals**: Prevent spam, commercial abuse, harassment, and illegal media; protect PII in accordance with international privacy laws (India DPDP Act 2023); ensure high notification delivery reliability.

---

## 5. End-to-End User Journeys

### Journey 1: Named Contributor Submits a Voice & Photo Wish
1. **Discovery**: Contributor visits `https://alittleuniverse.com/birthday/kuheli-birthday-02c7` via a shared invite link.
2. **Engagement**: Scrolls past the live countdown and love letter to the **"A Universe of Wishes"** section.
3. **Composer Initiation**: Clicks *"Add Your Wish"*, opening the responsive Wish Composer drawer/modal.
4. **Drafting Content**:
   - Types a heartfelt birthday message.
   - Attaches up to 3 memorable photographs.
   - Records an audio voice note (duration capped based on approved policy) using the in-browser microphone.
5. **Identity & Phone Verification**:
   - Enters display name: *"Rohan Sharma (College Roommate)"*.
   - Selects *"Show my name publicly"*.
   - Inputs phone number: `+91 98765 43210`.
   - Clicks *"Verify & Send"*. Receives an instant verification code (OTP).
   - Enters the 6-digit OTP. The submission transitions to `pending_approval`.
6. **Confirmation**: Composer displays confirmation: *"Your wish has been securely submitted and sent to the creator for approval ✨"*. Contributor receives a temporary management token (`draft_token`) to edit or retract their submission prior to final publication.

### Journey 2: Anonymous Contributor Leaves a Heartfelt Memory
1. **Composer Initiation**: An old school friend opens the composer on the public page.
2. **Drafting Content**: Writes an emotional message recounting a kind gesture from 10 years ago.
3. **Anonymity Selection**:
   - Toggles *"Keep my contribution anonymous"*.
   - The Display Name field is disabled and replaced with *"A Dear Friend"*.
   - Inputs mobile number for verification and anti-spam protection.
4. **Submission**: Verifies phone number. The API records the encrypted phone hash and sets `is_anonymous = true`.
5. **Publication**: When approved, the public page renders the message under *"A Kind Soul"* with celestial stardust styling. The public API payload contains zero references to the contributor's real name or phone number. In the Creator Moderation Hub, the contributor's phone number is 100% redacted to prevent deanonymization via social circle deduction.

### Journey 3: Creator Moderates and Curates Wishes
1. **Access**: Creator visits their secret editing link (`/create#edit=TOKEN&slug=kuheli-birthday-02c7`).
2. **Notification Alert**: An indicator badge shows *"3 Pending Wishes Waiting for Review"*.
3. **Moderation Hub**:
   - Reviews Rohan's message, previews the uploaded photos, and plays the audio note.
   - Clicks *"Approve & Publish"*. The wish status updates to `published`.
   - Reviews an anonymous wish, confirms it is heartfelt, and approves it.
   - Identifies an unintended or promotional spam message, clicks *"Reject"*, permanently discarding the submission.
4. **Live Verification**: Creator visits the public page; the newly approved wishes appear immediately on the **Universe of Wishes** wall.

### Journey 4: Creator Configures Recipient WhatsApp Delivery
1. **Settings Navigation**: In the Creation Studio, creator navigates to the *"Automated Delivery"* tab.
2. **Recipient Contact Configuration**:
   - Enters recipient country code (`+91`) and mobile number (`98123 45670`).
   - Confirms the recipient timezone is `Asia/Kolkata`.
3. **Affirmative Third-Party Consent Assertion**:
   - Checks mandatory affirmative consent box: *"I confirm that Kuheli is at least 18 years of age (or I am her legal parent/guardian) and has agreed to receive a birthday greeting via WhatsApp from A Little Universe on her birthday."*
   - System records consent timestamp, creator IP hash, consent text version (`v1.0`), and transitions status to `consent_recorded`.
4. **Scheduling**:
   - System calculates next birthday instant: `2027-11-16 00:00:00 IST` (`2027-11-15 18:30:00 UTC`).
   - A durable `notification_jobs` record is inserted with `status = scheduled`.
   - UI displays confirmation: *"Scheduled for delivery on November 16, 2027 at exactly 12:00 AM IST."*

### Journey 5: Recipient Receives Automated Midnight Greeting & Opt-Out Handling
1. **Trigger**: At `2027-11-15 18:30:00 UTC` (midnight in Kolkata), the background worker claims the job.
2. **Dispatch**: Dispatches approved WhatsApp Utility template `birthday_celebration_invitation` via Meta Cloud API.
3. **Recipient Experience**:
   - Celebrant's phone chimes at 12:00 AM with a branded WhatsApp message from *A Little Universe*:
     > *"Happy Birthday, Kuheli! ✨ A personalized universe of love, memories, and wishes has been handcrafted for you by Sudip Saha and your closest friends. Tap below to step inside: https://alittleuniverse.com/birthday/kuheli-birthday-02c7"*
4. **Opt-Out Control**: If the recipient does not wish to receive further messages, replying with `STOP` or `UNSUBSCRIBE` triggers the platform's automated webhook handler, setting `opt_out = true` and cancelling any future scheduled messages.

---

## 6. Non-Functional Requirements (NFR)

### 6.1. Performance & Latency
- **NFR-PERF-01**: Public wishes wall initial load latency must be $< 400$ ms at p95 for universes with up to 500 wishes.
- **NFR-PERF-02**: Signed media upload authorization (`POST /media/signature`) must return $< 150$ ms.
- **NFR-PERF-03**: Background notification worker polling overhead must consume $< 5\%$ CPU during idle periods.

### 6.2. Security & Data Protection
- **NFR-SEC-01**: All phone numbers (contributor and recipient) must be encrypted at rest using **AES-256-GCM** with an independently managed application secret.
- **NFR-SEC-02**: Blind index lookup hashes must use **HMAC-SHA256** with an isolated server key to allow duplicate detection without ever storing unencrypted numbers.
- **NFR-SEC-03**: OTP verification codes must be stored using a **per-record random salt and Keyed HMAC-SHA256 (`HMAC-SHA256(otp + salt, OTP_SECRET_KEY)`)**, never unsalted SHA-256 or plaintext.
- **NFR-SEC-04**: Public API payloads must undergo zero-leakage serialization: contributor phone numbers, recipient phone numbers, edit tokens, and OTP codes must have zero Pydantic field exposure.
- **NFR-SEC-05**: Zero OTP values, authorization secrets, or raw phone numbers may appear in application logs or monitoring streams.

### 6.3. Reliability & Delivery Correctness
- **NFR-REL-01 (Defensively Monitored At-Most-Once Delivery)**:
  Because external messaging providers (Meta Cloud API) do not support client-supplied idempotency tokens on message dispatches, the platform enforces **defensively monitored at-most-once delivery with duplicate suppression and webhook reconciliation**:
  - The job transitions from `scheduled` to `processing` under database row lock.
  - If a worker crashes after Meta accepts the message but before PostgreSQL state is updated to `sent`, the job transitions to `ambiguous_timeout` upon lock expiry (5 minutes).
  - The system will NOT blindly re-dispatch the message. Instead, incoming Meta status webhooks matching the recipient and timestamp reconcile the job to `sent` or `delivered`.
- **NFR-REL-02**: Transient provider errors (HTTP 429, 503) use exponential backoff retries (1m, 5m, 15m; max 3 attempts). Permanent errors (HTTP 400 invalid template, 401 unauthenticated) fail immediately without retry.
- **NFR-REL-03**: Redis broker failure must not cause data loss; all scheduled notification jobs must reside durably in Neon PostgreSQL.

### 6.4. Accessibility & Responsiveness
- **NFR-A11Y-01**: Wishes wall and composer must comply with WCAG 2.1 AA standards, featuring keyboard navigation, focus trapping in modal composer, and high-contrast text across all four themes.
- **NFR-A11Y-02**: Audio wish player must include accessible screen-reader labels, time scrubbers, and mute controls matching the standards established in Phase 4.2.
- **NFR-A11Y-03**: All layouts must be 100% responsive across mobile (<400px), tablet, and desktop viewports.

---

## 7. Open Product Decisions (Awaiting Creator Approval)

The following recommendations are formulated for architectural readiness and are explicitly labeled as **Awaiting Creator Approval** before code implementation in Phase 5.1:

| Decision Item | Recommended Policy | Alternative Option | Creator Status |
| :--- | :--- | :--- | :--- |
| **1. Contributor OTP Channel** | **SMS Gateway First (Fast2SMS/MSG91)** with WhatsApp Auth template fallback. SMS works universally without requiring contributor to have active WhatsApp session. | Direct WhatsApp Authentication Template only. Lower cost per verification but excludes users without WhatsApp. | **Awaiting Creator Approval** |
| **2. Voice Note Duration Cap** | **60 Seconds Cap**. Keeps file sizes under 2 MB, ensures fast audio loading on mobile, prevents bandwidth bloat, and encourages concise, emotional wishes. | **180 Seconds Cap (3 minutes)**. Allows musical performances and extended family stories but triples storage and moderation load. | **Awaiting Creator Approval** |
| **3. Moderation Default Policy** | **Manual Creator Moderation Default (`approved = false`)**. Every wish requires creator review in Studio before appearing publicly, ensuring maximum safety against spam or inappropriate content. | **Auto-Publish (`approved = true`)** with post-moderation and report flag. Faster gratification for contributors but risks offensive content appearing live. | **Awaiting Creator Approval** |
| **4. Anonymous Info to Creator** | **100% Redacted (No Phone Digits)**. Creators see the message and media but zero phone digits. Prevents creator from identifying anonymous contributors via social circle deduction (last 3 digits). | **Masked Phone (`+91 ••••• ••210`)**. Helps creator identify if a spammer submitted, but destroys real anonymity. | **Awaiting Creator Approval** |
| **5. Contributor Edit/Delete Rights** | **Draft-Only Edits via Scoped `draft_token`**. Contributor can edit/delete their draft before publication. Once approved and published by creator, wish is locked; edits require creator intervention. | **Perpetual Contributor Edit Window (24h)** via retained cookie/token. Greater contributor control but may alter content after creator has already approved it. | **Awaiting Creator Approval** |

---
*End of Phase 5 Product Requirements Document*
