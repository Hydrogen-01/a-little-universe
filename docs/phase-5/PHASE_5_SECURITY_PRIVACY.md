# A Little Universe — Phase 5 Security & Privacy Architecture
## Threat Modeling, Cryptographic Controls & DPDP Act 2023 Compliance
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. Comprehensive Threat Model & Defense-in-Depth Matrix

To protect user trust and ensure strict compliance with modern privacy regulations, Phase 5 addresses potential attack vectors across the entire collaboration lifecycle:

| Threat Vector | Severity | Attack Mechanism | Architectural Countermeasure |
| :--- | :--- | :--- | :--- |
| **Phone Number PII Leak** | **Critical** | Database breach or SQL injection exposing unencrypted contributor or recipient phone numbers. | **AES-256-GCM** encryption at rest; **HMAC-SHA256 blind indexing** for searchability; dedicated application secrets isolated from database. |
| **OTP Brute-Force & Enumeration** | **Critical** | Attacker iterates through 6-digit codes ($10^6$ combinations) to verify fraudulent submissions. | **Per-record 16-byte random salt** + **Keyed HMAC-SHA256** storage; strict 3-attempt limit triggering 60-minute lockout; 5-minute TTL; IP & phone rate limits. |
| **Offline Hash Cracking** | **High** | Attacker with read access to DB attempts rainbow table / dictionary attack on 6-digit OTP hashes. | **Keyed HMAC-SHA256 (`OTP_SECRET_KEY`)** prevents offline cracking even if DB is compromised, because the secret key resides outside the database. |
| **Anonymous Deanonymization** | **High** | Creator inspects masked phone digits or API payloads to deduce identity of anonymous contributors within a small social circle. | **100% Redaction**: Anonymous contributor phone numbers are completely omitted from creator and public API responses; zero partial digits rendered. |
| **Replay Attacks on OTP** | **Medium** | Re-using an intercepted or previously validated OTP code. | Immediate invalidation upon successful verification: `verification_code_hash = NULL`, `verification_salt = NULL`, `verification_expires_at = NULL`. |
| **Unconsented WhatsApp Spam** | **High** | Creator inputs a stranger's phone number without consent. | Mandatory affirmative third-party consent assertion; template states creator name and purpose; instant recipient opt-out via `STOP` webhook handler. |
| **Media Cross-Contamination** | **High** | Contributor audio/photo assets pollute creator's 11-photo gallery or soundtrack. | Strict table separation (`wish_media` vs `universe_media`); separate Cloudinary folders; hard-coded query isolation. |

---

## 2. Contributor Identity Tiers & Privacy Access Matrix

The system formally defines **three distinct tiers of identity**:

1. **Public Display Identity**: The public representation shown on the public wishes wall (`display_name` if named, romantic celestial pseudonym like *"A Kind Soul"* if anonymous).
2. **Private Contributor Contact Information**: The phone number collected for anti-abuse and ownership (`phone_number_encrypted` via AES-256-GCM, `phone_number_hash` via HMAC-SHA256 blind index).
3. **Platform-Only Verification Identity**: Cryptographic verification artifacts (`verification_code_hash`, `verification_salt`, attempt counters, IP hashes, and audit logs).

### Comprehensive Access Control Matrix:

| Identity Attribute | Public Wall Visitors | Birthday Creator (Named Wish) | Birthday Creator (Anonymous Wish) | Recipient | Platform Admin / System |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Display Name** | Visible (`display_name`) | Visible | Celestial Pseudonym (e.g. "A Dear Friend") | Visible | Visible |
| **Wish Message & Media** | Visible | Visible (in Moderation Hub) | Visible (in Moderation Hub) | Visible | Visible |
| **Masked Phone Number** | **Hidden (404/Omitted)** | Visible (e.g. `+91 ••••• ••210`) * | **Hidden (100% Redacted)** * | **Hidden** | Encrypted / Blind Index |
| **Full Phone Number** | **Hidden** | **Hidden** | **Hidden** | **Hidden** | AES-256-GCM Encrypted |
| **OTP & Verification Data** | **Hidden** | **Hidden** | **Hidden** | **Hidden** | Keyed HMAC (Zero Plaintext) |

*\* Note: Masked phone visibility for named contributors and 100% redaction for anonymous contributors represent the platform's privacy-preserving recommendations and are marked as awaiting creator approval.*

---

## 3. Cryptographic Architecture & Contact PII Protection

### 3.1. Dual-Key Encryption & Blind Indexing System

Phone numbers represent sensitive Personally Identifiable Information (PII). A Little Universe implements a **dual-key cryptographic architecture**:

```mermaid
flowchart TD
    InputPhone["E.164 Cleaned Phone<br/>'+919876543210'"] --> EncryptPath
    InputPhone --> HashPath

    subgraph EncryptPath["Path 1: Reversible Encryption at Rest"]
        GenIV["Generate Unique 96-bit IV (Nonce)"]
        AES["AES-256-GCM Cipher<br/>Key: PII_ENCRYPTION_KEY"]
        Ciphertext["phone_number_encrypted<br/>(Base64 IV + Ciphertext + Tag)"]
        GenIV --> AES
        AES --> Ciphertext
    end

    subgraph HashPath["Path 2: Irreversible Blind Index for Search"]
        HMAC["Keyed HMAC-SHA256<br/>Key: BLIND_INDEX_SECRET_KEY"]
        BlindIndex["phone_number_hash<br/>(64-char Hex Hash)"]
        HMAC --> BlindIndex
    end

    Ciphertext --> NeonDB[("Neon PostgreSQL Store")]
    BlindIndex --> NeonDB
```

#### Why Standard SHA-256 is Inadequate:
A standard unsalted `SHA-256(phone)` or unsalted `SHA-256(otp)` is vulnerable to offline rainbow table attacks because the total search space of phone numbers (and especially 6-digit OTPs: $10^6$) is trivial for modern compute. A keyed `HMAC-SHA256` prevents attackers with database access from computing matching hashes without the application's external secret key.

---

## 4. Contributor Phone Verification Security (Keyed HMAC OTP Lifecycle)

### 4.1. Cryptographic OTP Generation & Keyed Storage

1. **Secure Random Generation**:
   Codes are generated using the operating system's cryptographic random source:
   ```python
   import secrets
   otp_code = f"{secrets.SystemRandom().randint(100000, 999999):06d}"
   ```
2. **Per-Record Random Salt**:
   A 16-byte cryptographic salt is generated for each OTP request:
   ```python
   salt = secrets.token_hex(16)
   ```
3. **Keyed HMAC Storage**:
   The verification code is never stored in plaintext or unsalted hash. It is stored as a Keyed HMAC:
   $$\text{verification\_code\_hash} = \text{HMAC-SHA256}(\text{otp\_code} + \text{salt}, \text{OTP\_SECRET\_KEY})$$
   Even if the database is completely compromised, an attacker cannot crack the 6-digit code without `OTP_SECRET_KEY`.

### 4.2. OTP Verification State Machine & Throttling Rules

```mermaid
flowchart TD
    Request["Contributor Requests OTP"] --> RateLimitCheck{"Rate Limits Passed?<br/>(1/60s phone, 5/24h IP)"}
    RateLimitCheck -->|No| Reject429["HTTP 429 Too Many Requests"]
    RateLimitCheck -->|Yes| Gen["Generate 6-digit OTP & 16-byte Salt"]
    Gen --> Store["Store Keyed HMAC-SHA256 in DB<br/>TTL = 300s (5m), attempts = 0"]
    Store --> Dispatch["Dispatch via SMS / WhatsApp Provider<br/>(Zero OTP logged)"]

    Dispatch --> InputCode["Contributor submits code"]
    InputCode --> ExpiryCheck{"Time < 300s?"}
    ExpiryCheck -->|No| ExpiredErr["HTTP 400: Code expired"]
    ExpiryCheck -->|Yes| LockoutCheck{"attempts < 3?"}
    LockoutCheck -->|No| LockoutErr["HTTP 403: 60-minute lockout"]
    LockoutCheck -->|Yes| HMACCheck{"HMAC-SHA256 Matches?"}
    
    HMACCheck -->|No| IncAttempts["Increment attempts + 1<br/>Return HTTP 400 (N attempts left)"]
    HMACCheck -->|Yes| Success["verification_status = 'verified'<br/>Invalidate OTP: hash=NULL, salt=NULL<br/>Set verified_at = NOW()"]
```

### 4.3. Comparison of Verification Delivery Channels

| Evaluation Dimension | SMS Gateway (Fast2SMS / MSG91) | WhatsApp Cloud API Authentication Template |
| :--- | :--- | :--- |
| **Delivery Reliability** | High across all mobile handsets regardless of data/apps. | Requires recipient to have an active WhatsApp account and internet connection. |
| **User Experience** | Traditional SMS notification; manual code entry. | High-converting: supports 1-tap autofill and "Copy Code" button in WhatsApp. |
| **Cost Profile (India)** | Estimated $\sim ₹0.15 - ₹0.25$ per SMS. | Estimated $\sim ₹0.11 - ₹0.15$ per authentication conversation (subject to Meta rates). |
| **Setup Complexity** | Simple REST API key integration. | Requires Meta Business Verification and template pre-approval. |
| **Recommendation Status** | **Recommended as Primary Channel** (Universal reach). | **Recommended as Fallback / Secondary Channel**. *(Awaiting Creator Approval)* |

---

## 5. India Digital Personal Data Protection (DPDP) Act 2023 Compliance Review

Because A Little Universe is operated from India and processes personal phone numbers, it operates as a **Data Fiduciary** under the **Digital Personal Data Protection Act, 2023 (DPDP Act)**.

### Compliance Checklist:

| Section & Requirement | Platform Architectural Implementation | Compliance Status |
| :--- | :--- | :--- |
| **Sec 5: Notice** | Contributor composer and Creation Studio display clear, accessible notices explaining why the phone number is collected and how it will be processed. | Confirmed Technical Standard |
| **Sec 6: Free & Informed Consent** | Affirmative, non-bundled consent checkbox required before WhatsApp delivery can be scheduled. Pre-ticked boxes are strictly prohibited. | Confirmed Technical Standard |
| **Sec 6(1): Purpose Limitation** | Contributor phone numbers collected for wish verification are **strictly quarantined** and never repurposed for marketing broadcasts or recipient delivery. | Confirmed Technical Standard |
| **Sec 6(1): Data Minimization** | Only phone numbers and optional names are collected. No device contacts, location data, or social profiles are accessed. | Confirmed Technical Standard |
| **Sec 8(7): Storage Limitation & Erasure** | Deleting a universe soft-deletes related records; a background janitor scrubs encrypted contacts and Cloudinary assets after 30 days. | Confirmed Technical Standard |
| **Sec 9: Processing Children's Data** | Birthday experiences created for minors under 18 require verifiable parental/guardian consent before public photo or audio sharing. | **Requires Professional Legal Review** |
| **Sec 12: Right to Withdraw Consent & Opt-Out** | Creators can revoke WhatsApp delivery consent at any time prior to delivery. Recipients can opt out instantly by texting `STOP` via WhatsApp webhook. | Confirmed Technical Standard |
| **Sec 16: International Data Transfers** | Primary database resides on AWS `us-east-2` (Neon). India DPDP allows transfers unless explicitly restricted by Central Government negative list. | Confirmed Technical Standard |

> [!WARNING]
> **Legal Notice**: This section provides a technical architecture evaluation of privacy and security capabilities. It does not constitute formal legal counsel. Prior to commercial deployment, professional legal review by qualified Indian legal counsel is required.

---
*End of Phase 5 Security & Privacy Architecture Document*
