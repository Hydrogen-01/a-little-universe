# A Little Universe — Phase 5 Security & Privacy Architecture
## Threat Modeling, Cryptographic Controls & DPDP Act 2023 Compliance

---

## 1. Comprehensive Threat Model & Defense-in-Depth Matrix

The introduction of collaborative public wish submissions and automated external messaging significantly expands the platform's attack surface. The matrix below outlines identified threat vectors and their architectural mitigations:

| Threat Vector | Severity | Vulnerability Description | Mitigation Strategy | Implementation Phase |
| :--- | :--- | :--- | :--- | :--- |
| **1. Public Endpoint Spam & Flooding** | High | Bots or malicious actors flooding `/wishes` with thousands of junk entries to exhaust DB storage or deface the page. | • Per-IP sliding-window rate limiting (slowapi / Redis).<br/>• Cloudflare Turnstile bot detection on composer submission.<br/>• Duplicate payload rejection within 120s.<br/>• Default `manual_approval` moderation gate. | Phase 5.1 |
| **2. Fake Phone Numbers & Ghost Submissions** | High | Spammers submitting arbitrary fake mobile numbers to bypass identity verification. | • Mandatory international E.164 phone validation via `phonenumbers` library.<br/>• Mandatory OTP verification before wishes unlock for creator review.<br/>• Burner number / VoIP blocklist checks. | Phase 5.1 & 5.4 |
| **3. OTP Toll Fraud & SMS Bombing** | Critical | Attackers using the OTP endpoint to drain platform messaging credits or harass victims with verification SMS. | • Max 1 OTP dispatch per 60 seconds per phone number.<br/>• Max 5 OTP requests per 24 hours per IP address.<br/>• 3-attempt brute-force lockout per OTP token.<br/>• Preference for WhatsApp OTP over costly international SMS. | Phase 5.4 |
| **4. Malicious File Uploads & Executable Injection** | Critical | Attackers uploading web shells, `.php`, `.sh`, or malicious SVG files disguised as JPEG images. | • Server-side signed upload signatures locked to explicit Cloudinary formats.<br/>• Strict MIME-type whitelist: `image/jpeg`, `image/png`, `image/webp`, `audio/mpeg`.<br/>• SVGs strictly prohibited.<br/>• Cloudinary Admin API server-to-server asset verification prior to DB linking. | Phase 5.2 |
| **5. Oversized Media & Storage Exhaustion** | Medium | Users uploading 100 MB files to consume Cloudinary bandwidth and quotas. | • Client-side Canvas downscaling prior to upload.<br/>• Cloudinary signature enforces strict byte limits: Photos max 10 MB, Audio max 15 MB.<br/>• Max 3 photos and 1 audio per wish. | Phase 5.2 |
| **6. MIME Spoofing & Header Tampering** | Medium | Changing file extension from `.exe` to `.jpg` to bypass client checks. | • Cloudinary automatically performs deep byte magic-number inspection upon ingress and rejects disguised binaries.<br/>• Backend verifies `resource_type` and `format` match expectations. | Phase 5.2 |
| **7. Cloudinary Public ID Tampering** | High | Attacker specifying another universe's folder in upload params to overwrite existing photos. | • Backend strictly controls and signs `folder` and `public_id`.<br/>• Scoped paths: `universes/{id}/wishes/{wish_id}/media/`.<br/>• Cloudinary secret is never shared with client. | Phase 5.2 |
| **8. Cross-Universe Media Contamination** | Critical | Contributor photo inadvertently linking into creator's 11-photo gallery or soundtrack. | • Distinct database tables: `wish_media` vs `universe_media`.<br/>• Endpoint isolation: `/media` endpoints reject wish IDs; `/wishes/media` endpoints reject universe photo IDs. | Phase 5.2 |
| **9. Anonymous Identity Disclosure** | Critical | Accidental exposure of an anonymous contributor's real name or phone number in API responses or HTML sources. | • Database separates `display_name = NULL` from contact table.<br/>• Dedicated Pydantic response models (`WishPublicResponse`) that completely exclude phone number and contact foreign key fields.<br/>• Zero-PII serialization tests. | Phase 5.1 |
| **10. Phone Number Scraping & Harvesting** | Critical | Competitors or spammers scraping contact numbers from public pages to build spam lists. | • Contributor phone numbers are **never returned** by any public endpoint under any circumstances.<br/>• Creator moderation endpoints display only masked digits (`+91 ***** 12345`) for named contributors, and strictly hide numbers for anonymous contributors. | Phase 5.1 & 5.3 |
| **11. WhatsApp Notification Spam & Harassment** | Critical | Malicious creators inputting stranger's numbers to send unsolicited midnight birthday links. | • Mandatory affirmative consent checkbox with legal audit record (`notification_consents`).<br/>• Recipient opt-out mechanism (`STOP` keyword handler via webhook).<br/>• Pre-approved Meta Utility template language strictly enforced. | Phase 5.4 & 5.6 |
| **12. Duplicate Notifications on Worker Restarts** | High | Background worker crashing and re-sending birthday WhatsApp messages multiple times. | • UUID `idempotency_key` per annual birthday cycle.<br/>• Database row-level locking (`SELECT FOR UPDATE`) on job execution.<br/>• Atomic transition from `scheduled` to `processing`. | Phase 5.6 |
| **13. Webhook Spoofing & Replay Attacks** | High | Attackers faking WhatsApp delivery receipts to manipulate audit logs. | • Mandatory `X-Hub-Signature-256` HMAC validation against raw request body using `WHATSAPP_APP_SECRET`.<br/>• Timestamp freshness check within 300 seconds to prevent replay. | Phase 5.6 |
| **14. Stored XSS in Messages & Display Names** | High | Injecting `<script>alert(1)</script>` or malicious iframe payloads in birthday wishes. | • Automatic Pydantic validator stripping all HTML tags.<br/>• React JSX automatic contextual escaping on public wall.<br/>• Content-Security-Policy (CSP) headers restricting script execution. | Phase 5.1 |
| **15. SQL Injection across Cursors & Filters** | High | Tampering with pagination cursors to execute SQL injection on PostgreSQL. | • Strict SQLAlchemy 2.0 parameterized queries.<br/>• Base64 cursors parse strictly into ISO-8601 timestamp and UUIDv4 types; non-conforming inputs abort with HTTP 400. | Phase 5.1 |
| **16. Insecure Direct Object References (IDOR)** | Medium | Contributor attempting to delete or edit someone else's wish. | • Scoped submission tokens (`X-Submission-Token`) bound strictly to `wish_id`.<br/>• Creator moderation actions require `X-Edit-Token` matching `universe.id`. | Phase 5.1 & 5.3 |

---

## 2. Cryptographic Architecture & Contact PII Protection

### 2.1. Dual-Key Encryption & Blind Indexing System

```mermaid
flowchart TD
    RawPhone["Raw Contributor Phone<br/>(e.g., '+919876543210')"]

    subgraph EncryptionEngine["Application Cryptographic Layer"]
        AES["AES-256-GCM Encryption<br/>Key: FIELD_ENCRYPTION_KEY<br/>Generates unique 12-byte IV per record"]
        HMAC["HMAC-SHA256 Blind Index<br/>Key: PHONE_BLIND_INDEX_KEY<br/>Deterministic 64-character hex hash"]
    end

    subgraph DatabaseTier["Neon PostgreSQL (contributor_contacts)"]
        EncCol[("phone_number_encrypted<br/>Base64(IV + Ciphertext + Tag)")]
        HashCol[("phone_number_hash<br/>Indexed Column for Exact Lookups")]
    end

    RawPhone --> AES --> EncCol
    RawPhone --> HMAC --> HashCol

    Query["Lookup by Phone (Rate Limits / Abuse Checks)"] --> HMAC
    HMAC --> Search["SELECT * FROM contributor_contacts<br/>WHERE phone_number_hash = :hash"]
    Search --> HashCol
```

#### Why Standard SHA-256 is Inadequate:
Phone numbers have an extremely constrained keyspace ($\sim 10$ digits per country code). An attacker with an unauthorized database dump can pre-compute rainbow tables for all 1 billion Indian phone numbers in under 30 minutes on a commodity GPU.

#### The Architecture Solution:
1. **`phone_number_encrypted` (AES-256-GCM)**:
   - Uses authenticated encryption with associated data (AEAD).
   - Generates a random 96-bit Initialization Vector (IV) for every write.
   - Even if the identical phone number is stored twice, the ciphertexts are completely distinct.
2. **`phone_number_hash` (Keyed HMAC-SHA256)**:
   - Uses a secret blind index key (`PHONE_BLIND_INDEX_KEY`) known only to the backend application server.
   - Without the secret key, pre-computed rainbow tables are completely useless.
   - Permits fast, indexed equality queries (`WHERE phone_number_hash = :h`) to enforce rate limits and duplicate prevention.

### 2.2. Zero PII Logging & Secret Masking
- Application loggers (`logger.info`, `logger.error`) must **never** write unmasked phone numbers, OTP codes, or secret tokens.
- Automatic log masking utility:
  ```python
  def mask_phone_for_logs(phone: str) -> str:
      if len(phone) < 6:
          return "***"
      return f"{phone[:3]}*****{phone[-2:]}"
  ```

---

## 3. Contributor Phone Verification Security (OTP Lifecycle)

```mermaid
flowchart TD
    Request["Contributor requests OTP"] --> RateCheck{"Rate Limits Passed?<br/>(1/60s phone, 5/24h IP)"}
    RateCheck -->|No| Reject429["HTTP 429 Too Many Requests"]
    RateCheck -->|Yes| GenCode["Generate 6-digit Code<br/>secrets.SystemRandom().randint(100000, 999999)"]
    
    GenCode --> SaltHash["Hash Code with Per-Record Salt<br/>SHA-256(code + salt)"]
    SaltHash --> SaveDB["Store verification_code_hash in DB/Redis<br/>TTL = 300 seconds (5 mins)<br/>attempts = 0"]
    
    SaveDB --> Send["Dispatch via WhatsApp Cloud API Authentication Template"]
    
    Send --> UserInput["Contributor inputs code"]
    UserInput --> CheckExpiry{"Time < 300s?"}
    CheckExpiry -->|No| Expired["HTTP 400: Code Expired"]
    CheckExpiry -->|Yes| CheckAttempts{"attempts < 3?"}
    CheckAttempts -->|No| Lockout["HTTP 400: Maximum attempts exceeded.<br/>Lockout for 60 minutes."]
    CheckAttempts -->|Yes| Validate{"Hash matches?"}
    
    Validate -->|No| Increment["Increment attempts counter<br/>Return HTTP 400 with attempts left"]
    Validate -->|Yes| Success["verification_status = 'verified'<br/>Clear code hash from memory<br/>Set verified_at = NOW()"]
```

---

## 4. India Digital Personal Data Protection (DPDP) Act 2023 Compliance Review

Because A Little Universe is operated from India and processes personal phone numbers of contributors and recipients, it operates as a **Data Fiduciary** under the **Digital Personal Data Protection Act, 2023 (DPDP Act)**.

### Compliance Checklist:

| Section & Requirement | Platform Architectural Implementation | Compliance Status |
| :--- | :--- | :--- |
| **Sec 5: Notice** | Contributor composer and Creation Studio display clear, accessible notices explaining why the phone number is collected and how it will be processed. | Confirmed Technical Standard |
| **Sec 6: Free & Informed Consent** | Affirmative, non-bundled consent checkbox required before WhatsApp delivery can be scheduled. Pre-ticked boxes are strictly prohibited. | Confirmed Technical Standard |
| **Sec 6(1): Purpose Limitation** | Contributor phone numbers collected for wish verification are **strictly quarantined** and never repurposed for marketing broadcasts or recipient delivery. | Confirmed Technical Standard |
| **Sec 6(1): Data Minimization** | Only phone numbers and optional names are collected. No device contacts, location data, or social profiles are accessed. | Confirmed Technical Standard |
| **Sec 8(7): Storage Limitation & Erasure** | Deleting a universe soft-deletes related records; a background janitor scrubs encrypted contacts and Cloudinary assets after 30 days. | Confirmed Technical Standard |
| **Sec 9: Processing Children's Data** | Birthday experiences created for minors under 18 require verifiable parental/guardian consent before public photo or audio sharing. | **Requires Professional Legal Review** |
| **Sec 12: Right to Withdraw Consent** | Creators can revoke WhatsApp delivery consent at any time prior to delivery via a single toggle in the studio. | Confirmed Technical Standard |
| **Sec 16: International Data Transfers** | Primary database resides on AWS `us-east-2` (Neon). India DPDP allows transfers unless explicitly restricted by Central Government negative list. | Confirmed Technical Standard |

---

## 5. Security Phasing Matrix (Phase 5.1 vs Future Milestones)

```mermaid
flowchart LR
    subgraph P51["Phase 5.1: Core Wishes Security"]
        S1["AES-256-GCM Phone Encryption"]
        S2["HMAC-SHA256 Blind Indexing"]
        S3["Zero-PII Public Serialization"]
        S4["XSS Text Sanitization"]
        S5["X-Edit-Token Header Guard"]
    end

    subgraph P52["Phase 5.2 & 5.4: Media & Verification"]
        S6["Cloudinary Signed Upload Sigs"]
        S7["MIME & Magic Number Verification"]
        S8["OTP Rate Limiting & Hashing"]
        S9["Turnstile Bot Protection"]
    end

    subgraph P55["Phase 5.5 & 5.6: Notification Security"]
        S10["WhatsApp Webhook HMAC Signature"]
        S11["Affirmative Consent Audit Logging"]
        S12["Durable Idempotency Locking"]
        S13["At-Most-Once Delivery Guarantee"]
    end

    P51 --> P52 --> P55
```
