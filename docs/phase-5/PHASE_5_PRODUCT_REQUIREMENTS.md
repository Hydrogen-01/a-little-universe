# A Little Universe — Phase 5 Product Requirements Document (PRD)
## Collaborative Birthday Wishes, Anonymous Contributions & Automated WhatsApp Delivery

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
| **D-1** | **Mandatory Contributor Phone** | Every contributor must provide a valid international phone number prior to wish publication. | Collected separately from public display name; strictly encrypted at rest; never exposed in public APIs; used for abuse prevention, moderation, and identity ownership. |
| **D-2** | **Privacy Separation: Public vs Private Identity** | Contributors explicitly choose between a **Named submission** or an **Anonymous submission**. | True structural privacy: anonymous submissions omit display names from public payloads; database separates public wish content from encrypted contact records. |
| **D-3** | **Isolated Recipient WhatsApp Contact** | The recipient's WhatsApp number is provided privately by the universe creator, never derived from contributors. | Stored in dedicated recipient contact configuration; encrypted at rest; validated against international format standards; never leaked to public endpoints. |
| **D-4** | **Affirmative Recipient Consent** | Automated delivery requires unambiguous, affirmative creator confirmation of recipient consent. | Separate states: `number_provided`, `number_verified`, `consent_recorded`, `notification_enabled`. Deliveries are blocked if consent is missing or revoked. |
| **D-5** | **Recipient-Timezone Midnight Delivery** | WhatsApp notification is scheduled strictly for `00:00:00` on the birthday in the recipient's configured IANA timezone. | Evaluated via pure timezone arithmetic engine (`countdownEngine.js` rules); honors Feb 29 $\to$ Mar 1 non-leap year policy and DST shifts. |
| **D-6** | **Strict Media Isolation Invariant** | Contributor wish photos/audio must never collide with or pollute the creator's 11-photo gallery or custom soundtrack. | Explicit database modeling (`wish_media` vs `universe_media`), distinct Cloudinary folder hierarchies, and strict query type filtering. |
| **D-7** | **Zero-Account Philosophy Preserved** | Neither creators nor contributors are forced to register traditional email/password accounts. | Creator authentication relies on cryptographically secure fragment-encoded edit tokens (`#edit=...`); contributor ownership uses short-lived scoped submission tokens. |

---

## 3. User Personas & Stakeholder Roles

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

### 3.1. Birthday Creator (Experience Owner)
- **Profile**: A partner, parent, child, or close friend organizing the celebration.
- **Goals**: Create an unforgettable birthday milestone; invite loved ones to contribute; review and curate submitted messages; schedule automatic WhatsApp delivery to surprise the recipient.
- **Pain Points**: Fear of inappropriate or unvetted content appearing on the birthday page; anxiety over whether the surprise link will deliver on time.

### 3.2. Birthday Celebrant (Recipient)
- **Profile**: The person being celebrated.
- **Goals**: Feel deeply loved and remembered; read warm messages from friends across different stages of life; listen to audio notes; view memorable pictures.
- **Pain Points**: Receiving notifications at inappropriate hours (e.g., 3:00 AM due to server timezone mismatch); cluttered or hard-to-read pages on mobile devices.

### 3.3. Contributor (Well-Wisher)
- **Profile**: A friend, distant relative, or coworker invited to leave a message.
- **Goals**: Express love, gratitude, or funny memories easily without registering an account; optionally share personal photos or voice recordings; choose whether their name is displayed or kept anonymous.
- **Pain Points**: Tedious registration forms; fear of spam or unsolicited messages resulting from sharing their phone number; fear of anonymous confessions being accidentally deanonymized.

### 3.4. Platform Administrator / Safety Officer
- **Profile**: System operators responsible for platform integrity.
- **Goals**: Prevent spam, commercial abuse, harassment, and illegal media; protect PII in accordance with international privacy laws (India DPDP Act 2023, GDPR); ensure 99.9% notification delivery reliability.

---

## 4. End-to-End User Journeys

### Journey 1: Named Contributor Submits a Voice & Photo Wish
1. **Discovery**: Contributor visits `https://alittleuniverse.com/birthday/kuheli-birthday-02c7` via a shared invite link.
2. **Engagement**: Scrolls past the live countdown and love letter to the new **"A Universe of Wishes"** section.
3. **Composer Initiation**: Clicks *"Add Your Wish"*, opening the responsive Wish Composer drawer/modal.
4. **Drafting Content**:
   - Types a 350-character birthday message.
   - Attaches 2 memorable trip photographs.
   - Records a 30-second live audio voice note using the in-browser microphone.
5. **Identity & Phone Verification**:
   - Enters display name: *"Rohan Sharma (College Roommate)"*.
   - Selects *"Show my name publicly"*.
   - Inputs phone number: `+91 98765 43210`.
   - Clicks *"Verify & Send"*. Receives an instant verification code (OTP).
   - Enters the 6-digit OTP. The submission transitions to `pending_approval`.
6. **Confirmation**: Composer displays confirmation: *"Your wish has been securely submitted and sent to the creator for approval ✨"*. Contributor receives a temporary management link to edit their submission for 30 minutes.

### Journey 2: Anonymous Contributor Leaves a Heartfelt Memory
1. **Composer Initiation**: An old school friend opens the composer on the public page.
2. **Drafting Content**: Writes an emotional message recounting a kind gesture from 10 years ago.
3. **Anonymity Selection**:
   - Toggles *"Keep my contribution anonymous"*.
   - The Display Name field is disabled and replaced with *"A Dear Friend"*.
   - Inputs their mobile number for verification and anti-spam verification.
4. **Submission**: Verifies phone number. The API records the encrypted phone hash and sets `is_anonymous = true`.
5. **Publication**: When approved, the public page renders the message under *"A Kind Soul"* with celestial stardust styling. The public API payload contains zero references to the contributor's real name or phone number.

### Journey 3: Creator Moderates and Curates Wishes
1. **Access**: Creator visits their secret editing link (`/create#edit=TOKEN&slug=kuheli-birthday-02c7`) or logs into the Creator Dashboard.
2. **Notification Alert**: An indicator badge shows *"3 Pending Wishes Waiting for Review"*.
3. **Moderation Hub**:
   - Reviews Rohan's message, previews the 2 uploaded photos, and plays the audio note.
   - Clicks *"Approve & Publish"*. The wish status updates to `published`.
   - Reviews an anonymous wish, confirms it is heartfelt, and approves it.
   - Identifies an unintended or promotional spam message, clicks *"Reject"*, permanently discarding the submission.
4. **Live Verification**: Creator visits the public page; the newly approved wishes appear immediately on the **Universe of Wishes** wall.

### Journey 4: Creator Configures Recipient WhatsApp Delivery
1. **Settings Navigation**: In the Creation Studio, creator navigates to the *"Automated Delivery"* tab.
2. **Recipient Contact Configuration**:
   - Enters recipient country code (`+91`) and mobile number (`98123 45670`).
   - Confirms the recipient timezone is `Asia/Kolkata`.
3. **Affirmative Consent Recording**:
   - Checks mandatory affirmative consent box: *"I confirm that Kuheli has agreed to receive a birthday greeting via WhatsApp from A Little Universe on her birthday."*
   - System records consent timestamp, creator IP hash, consent text version (`v1.0`), and transitions status to `consent_recorded`.
4. **Scheduling**:
   - System calculates next birthday instant: `2027-11-16 00:00:00 IST` (`2027-11-15 18:30:00 UTC`).
   - A durable `notification_jobs` record is inserted with `status = scheduled`.
   - UI displays confirmation: *"Scheduled for delivery on November 16, 2027 at exactly 12:00 AM IST."*

### Journey 5: Recipient Receives Automated Midnight Greeting
1. **Trigger**: At `2027-11-15 18:30:00 UTC` (midnight in Kolkata), the background worker picks up the due job.
2. **Dispatch**: Dispatches approved WhatsApp Utility template `birthday_celebration_invitation` via Meta Cloud API.
3. **Recipient Experience**:
   - Celebrant's phone chimes at 12:00 AM with a branded WhatsApp message from *A Little Universe*:
     > *"Happy Birthday, Kuheli! ✨ A personalized universe of love, memories, and wishes has been handcrafted for you by Sudip Saha and your closest friends. Tap below to step inside: https://alittleuniverse.com/birthday/kuheli-birthday-02c7"*
4. **Exploration**: Recipient taps the link, enters their universe, reads the personal love letter, listens to the ambient soundtrack, and scrolls through the community wishes wall.

---

## 5. Functional Requirements (FR)

### Module A: Public Wishes Wall (`FR-WSH`)
- **FR-WSH-01**: The public birthday page (`/birthday/:slug`) must feature a dedicated section titled *"A Universe of Wishes"* placed below the Hero and Countdown sections.
- **FR-WSH-02**: Only wishes with `publication_status = 'published'` and `verification_status = 'verified'` shall be returned by public endpoints and rendered on the wall.
- **FR-WSH-03**: The wall must support paginated or cursor-based infinite loading (default: 12 wishes per batch) to ensure sub-500ms initial page load times.
- **FR-WSH-04**: Each wish card must display:
  - Text message (with line breaks preserved and HTML/XSS sanitized).
  - Display identity: Contributor display name (if named) or romantic celestial pseudonym (e.g., *"A Dear Friend"*, *"A Well-Wisher"*) if anonymous.
  - Formatted publication timestamp in recipient local timezone.
  - Attached photograph thumbnails (with tap-to-expand lightbox preview).
  - Audio playback bar (if audio recording or upload is attached).
- **FR-WSH-05**: The wall must seamlessly inherit the visual tokens of the active universe theme (`celestial-blush`, `lavender-dream`, `rose-quartz`, `midnight-starlight`).
- **FR-WSH-06**: If no wishes have been published yet, an elegant empty state must render: *"Be the first to add a star to {recipientName}'s constellation of wishes ✨"*.

### Module B: Wish Composer & Submission (`FR-CMP`)
- **FR-CMP-01**: A floating or inline CTA (*"Add Your Wish"*) must launch the Wish Composer.
- **FR-CMP-02**: The composer must require:
  - Text message (minimum 2 characters, maximum 1,000 characters).
  - Contributor phone number (E.164 international format validation).
  - Identity disclosure toggle (`named` vs `anonymous`).
- **FR-CMP-03**: If `named` is selected, `display_name` is required (maximum 60 characters, sanitized). If `anonymous` is selected, `display_name` is cleared and disabled.
- **FR-CMP-04**: The composer must optionally allow:
  - Up to 3 photograph attachments (JPEG, PNG, WebP; max 10 MB per file).
  - Up to 1 audio attachment (either recorded live via MediaRecorder API or uploaded MP3/M4A/WAV; max 15 MB, max 3 minutes duration).
- **FR-CMP-05**: Client-side media compression and preview must be provided prior to upload.
- **FR-CMP-06**: Direct client-to-Cloudinary signed uploads must be utilized, preventing media payloads from traversing and overloading the FastAPI application server.
- **FR-CMP-07**: Duplicate submission prevention: Submitting the identical message from the same phone hash within 120 seconds must be rejected with HTTP 429.

### Module C: Contributor Phone Verification (`FR-VRF`)
- **FR-VRF-01**: Contributor phone numbers must undergo verification prior to wish moderation or publication.
- **FR-VRF-02**: Verification tokens (OTPs) must be 6 digits, cryptographically random, valid for 5 minutes, and rate-limited to 3 failed attempts before invalidation.
- **FR-VRF-03**: Plaintext OTP values must **never** be persisted in the database; only salted cryptographic hashes (or secure Redis TTL keys) shall be stored.
- **FR-VRF-04**: Successful verification updates the contact record to `verification_status = 'verified'` and sets `verified_at` timestamp.

### Module D: Creator Moderation Engine (`FR-MOD`)
- **FR-MOD-01**: The Creation Studio and Dashboard must provide a dedicated *"Wishes Moderation"* tab accessible only via valid `X-Edit-Token`.
- **FR-MOD-02**: Creators must be able to view all wishes filtered by status (`pending_approval`, `published`, `rejected`, `hidden`).
- **FR-MOD-03**: Creators must be able to execute single-click state transitions:
  - `Approve`: Transitions `pending_approval` $\to$ `published`.
  - `Hide`: Transitions `published` $\to$ `hidden` (removes from public wall without deleting).
  - `Reject`: Transitions `pending_approval` $\to$ `rejected`.
  - `Delete`: Soft-deletes wish and cascades media cleanup.
- **FR-MOD-04**: Configuration toggle: Creators can configure universe wish policy:
  - `Manual Approval` (Default, recommended for safety): Wishes require creator approval.
  - `Auto-Publish Verified`: Verified wishes publish immediately; creator retains post-moderation ability to hide or delete.
  - `Submissions Closed`: Disables composer for new contributions while keeping existing wishes visible.
- **FR-MOD-05**: Creator moderation views must **never** reveal the phone numbers of anonymous contributors.

### Module E: Recipient WhatsApp Configuration & Consent (`FR-NOT`)
- **FR-NOT-01**: Creation Studio must provide a *"WhatsApp Birthday Delivery"* configuration section.
- **FR-NOT-02**: Requires recipient mobile number formatted with international dial code.
- **FR-NOT-03**: Requires creator affirmative consent checkbox with exact legal disclaimer text regarding recipient agreement.
- **FR-NOT-04**: System must capture audit metadata: `consent_status = 'active'`, `consent_source = 'creator_studio'`, `consent_text_version = 'v1.0'`, `consented_at = UTC NOW`, and client IP hash.
- **FR-NOT-05**: Creator must have ability to revoke consent or disable WhatsApp notification at any time prior to scheduled delivery.
- **FR-NOT-06**: Recipient contact information must be strictly isolated from public universe API responses.

### Module F: Scheduling & Delivery Engine (`FR-SCH`)
- **FR-SCH-01**: Upon notification enablement, system must calculate the exact target delivery instant: `00:00:00` on the recipient's next birthday in `recipient_timezone`.
- **FR-SCH-02**: Annual recurrence rules: If birthday has passed this year, schedule for next year. February 29 birthdays schedule for March 1 in non-leap years.
- **FR-SCH-03**: The scheduler must persist a durable job record in Neon PostgreSQL (`notification_jobs`) with an immutable UUID `idempotency_key`.
- **FR-SCH-04**: If the creator updates the birthday date or recipient timezone, existing unexecuted scheduled jobs must be automatically cancelled and rescheduled.
- **FR-SCH-05**: Background worker processes due jobs within a maximum 60-second polling/queue latency window of the target delivery instant.
- **FR-SCH-06**: Worker must execute delivery through Meta WhatsApp Business Cloud API using pre-approved template `birthday_celebration_invitation`.
- **FR-SCH-07**: Delivery logs (`notification_delivery_logs`) must record provider message ID, HTTP status, timestamp, and webhook status updates (`sent`, `delivered`, `read`, `failed`).

---

## 6. Non-Functional Requirements (NFR)

### 6.1. Performance & Latency
- **NFR-PERF-01**: Public wishes wall initial load latency must be $< 400$ ms at p95 for universes with up to 500 wishes.
- **NFR-PERF-02**: Signed media upload authorization (`POST /media/signature`) must return $< 150$ ms.
- **NFR-PERF-03**: Background notification worker polling overhead must consume $< 5\%$ CPU during idle periods.

### 6.2. Security & Data Protection
- **NFR-SEC-01**: All phone numbers (contributor and recipient) must be encrypted at rest using **AES-256-GCM** with an independently managed application secret.
- **NFR-SEC-02**: Blind index lookup hashes must use **HMAC-SHA256** with an isolated server key to allow duplicate detection without ever storing unencrypted numbers.
- **NFR-SEC-03**: Public API payloads must undergo zero-leakage serialization: contributor phone numbers, recipient phone numbers, edit tokens, and OTP codes must have zero Pydantic field exposure.
- **NFR-SEC-04**: All user-submitted text must be sanitized against Stored XSS and SQL injection.

### 6.3. Reliability & Fault Tolerance
- **NFR-REL-01**: Notification scheduler must guarantee **at-most-once delivery** per annual birthday cycle through database-level idempotency locks. Under no circumstances should a celebrant receive duplicate messages due to worker restarts.
- **NFR-REL-02**: In the event of temporary WhatsApp provider outages (HTTP 5xx, rate limits), worker must execute exponential backoff retries (intervals: 1m, 5m, 15m, 30m, 1h; maximum 5 attempts).
- **NFR-REL-03**: Redis broker failure must not cause data loss; all scheduled notification jobs must reside durably in Neon PostgreSQL.

### 6.4. Accessibility & Responsiveness
- **NFR-A11Y-01**: Wishes wall and composer must comply with WCAG 2.1 AA standards, featuring keyboard navigation, focus trapping in modal composer, and high-contrast text across all four themes.
- **NFR-A11Y-02**: Audio wish player must include accessible screen-reader labels, time scrubbers, and mute controls matching the standards established in Phase 4.2.
- **NFR-A11Y-03**: All layouts must be 100% responsive across mobile (<400px), tablet, and desktop viewports.

---

## 7. Acceptance Criteria Matrix

| Requirement | Acceptance Test Criteria |
| :--- | :--- |
| **Named Submission** | Contributor fills name, phone, message $\to$ verifies phone $\to$ creator approves $\to$ wish appears on public wall with display name and timestamp. Contributor phone is absent in API JSON. |
| **Anonymous Submission** | Contributor selects anonymous $\to$ verifies phone $\to$ creator approves $\to$ wish appears on public wall under *"A Dear Friend"*. Network inspection confirms zero personal identity fields. |
| **Photo Attachment** | Contributor uploads 2 photos $\to$ Cloudinary stores files under `universes/{id}/wishes/{id}/media/` $\to$ images display in responsive lightbox grid. Creator's 11-photo gallery count remains 11. |
| **Voice Note Attachment** | Contributor records audio $\to$ uploaded with `resource_type="video"` $\to$ playable in custom audio pill. Main universe soundtrack is unaffected and does not autoplay. |
| **Moderation Gate** | Contributor submits wish $\to$ does NOT appear on public page $\to$ creator clicks *"Approve"* in Studio $\to$ wish immediately appears on public page. |
| **Consent Revocation** | Creator enables WhatsApp delivery with consent $\to$ unchecks consent toggle $\to$ scheduled job status immediately transitions to `cancelled`. No WhatsApp message is dispatched. |
| **Midnight Delivery** | System clock reaches recipient timezone midnight $\to$ worker claims job via atomic DB transaction $\to$ sends approved WhatsApp template $\to$ records delivery log with message ID. |
| **Duplicate Prevention** | Worker simulated crash during delivery $\to$ restart worker $\to$ idempotency key prevents re-sending duplicate message to recipient. |

---

## 8. Open Product Questions & Decision Gates

The following items are flagged for explicit creator sign-off prior to Phase 5.1 implementation:

1. **OTP Provider Selection**: Evaluation between direct WhatsApp OTP (via Meta Cloud API Authentication templates) vs SMS OTP (via Twilio/Msg91). *Trade-off: WhatsApp OTP has higher delivery success in India and lower per-message cost, but requires recipient to have an active WhatsApp account.*
2. **Audio Voice Note Duration Limit**: Proposed 180 seconds (3 minutes) vs 60 seconds (1 minute). *Recommendation: 180 seconds allows heartfelt singing and family greetings while keeping storage costs minimal.*
3. **Wish Reactions (Future Scope)**: Deferring emoji reactions (Heart, Sparkles, Tears of Joy) to Phase 5.3 to preserve clean delivery of the core wish submission workflow.
