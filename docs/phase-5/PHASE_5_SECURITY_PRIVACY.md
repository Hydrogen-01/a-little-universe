# A Little Universe — Phase 5 Security & Privacy Architecture
## Threat Modeling, Cryptographic Controls & Deletion Sovereignty
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## 1. Comprehensive Threat Model & Defense-in-Depth Matrix

| Threat Vector | Severity | Attack Mechanism | Architectural Countermeasure |
| :--- | :--- | :--- | :--- |
| **Unauthorized Universe Deletion** | **Critical** | Malicious actor attempts to delete someone else's universe using only the public slug. | **Strict Authorization**: Knowing the public URL/slug provides ZERO deletion rights. Deletion requires either the Secret Edit Key (`X-Edit-Token`) or the 256-bit Recovery Credential (`recovery_key`). |
| **Stored XSS in Birthday Wishes** | **High** | Attacker injects `<script>` or malicious HTML into the wish text or display name. | **Bleach Sanitization**: All incoming strings are stripped of HTML/script tags before database persistence. Strict length boundaries enforced. |
| **Media Cross-Contamination & Deletion Bug** | **High** | Deleting a community wish photo or voice note accidentally deletes the creator's gallery or soundtrack. | **Physical Table & Path Isolation**: `wish_media` is completely separate from `universe_media`. Cloudinary deletion logic strictly filters by path prefix `universes/{slug}/wishes/`. |
| **TTS Quota Exhaustion / Denial-of-Service** | **Medium** | Attacker repeatedly loads public letter page to exhaust Google Cloud TTS API limits. | **Content-Hashed Audio Caching**: Backend generates audio once for `SHA256(personal_message)` and stores in Cloudinary. All subsequent visits serve cached audio. Rate limiting on generation endpoint. |
| **Secret Leak in Git / Client** | **Critical** | Accidental commit of Cloudinary API secrets, Google Cloud service credentials, or database connection strings. | All production secrets reside exclusively in backend environment variables (`.env`). Client bundle contains zero provider credentials. Pre-commit checks prevent secret leakage. |
| **Spam / Bot Submissions on Wall** | **Medium** | Bot automatically floods a universe with offensive messages. | **Default Manual Moderation**: Unapproved wishes never appear publicly. Rate-limiting (5 submissions/hr/IP) and submission disable toggle. |

---

## 2. Recovery Credential & Deletion Security Architecture

### 2.1. The Lost-Key Deletion Problem & Security Invariant

> [!CAUTION]
> **Fundamental Security Invariant**:  
> Knowing a public birthday URL (`/birthday/kuheli-birthday-02c7`) or public slug must **NEVER** be sufficient authorization to delete or modify someone else's universe.

In a zero-account architecture where creators do not log in with email/passwords, a creator who loses their Secret Edit Key (`#edit=...`) must not be permanently trapped with an unwanted universe, but public visitors must not be able to weaponize deletion.

### 2.2. The Dual-Credential Architecture

When a universe is created in Creation Studio, the backend generates two separate cryptographically secure credentials:

```mermaid
flowchart TD
    Creator["Creator Creates Universe"] --> GenCreds["Backend Generates Dual Credentials"]
    
    subgraph Credential1["1. Secret Edit Key (Daily Management)"]
        RawEdit["raw_edit_token = secrets.token_urlsafe(32)"]
        HashEdit["edit_token_hash = SHA256(raw_edit_token)"]
        URLFragment["Delivered via URL Fragment: /create#edit=TOKEN&slug=SLUG"]
        RawEdit --> HashEdit
        HashEdit --> DB_Edit[("universe_edit_credentials Table")]
    end

    subgraph Credential2["2. Recovery Credential (Emergency Sovereignty)"]
        RawRec["recovery_key = 'sec_rec_' + secrets.token_hex(16)"]
        HashRec["recovery_key_hash = SHA256(recovery_key)"]
        DisplayModal["Displayed Once to Creator: 'Save Your Emergency Recovery Key'"]
        RawRec --> HashRec
        HashRec --> DB_Rec[("universe_recovery_credentials Table")]
    end

    GenCreds --> Credential1
    GenCreds --> Credential2
```

1. **Secret Edit Key (`edit_token`)**: Used for routine updates, photo uploads, and moderation. Delivered in client URL fragment; only SHA-256 hash stored in DB.
2. **Emergency Recovery Key (`recovery_key`)**: A high-entropy 256-bit secret generated once and saved by the creator. If the edit link is lost, this key permits:
   - Recovering full edit rights (rotates edit token and generates fresh link).
   - Executing permanent universe deletion without ever recovering the edit key.
3. **Legacy Universes**: Universes created prior to Phase 5.4 that lack a recovery credential are recovered using the verified administrative CLI tool: `backend/app/scripts/recover_universe_token.py --slug <slug>`.

---

## 3. Letter Audio & AI Narration Security

### 3.1. Provider Credential Isolation
Google Cloud Text-to-Speech API credentials and Cloudinary API secrets are stored strictly in backend environment variables (`GOOGLE_APPLICATION_CREDENTIALS` / `GOOGLE_CLOUD_TTS_API_KEY`). The frontend receives only pre-generated public Cloudinary audio URLs.

### 3.2. TTS Caching & Anti-Exhaustion Protection
To protect against runaway API consumption:
1. Input letter text is capped at 2,000 characters.
2. A deterministic SHA-256 hash is computed over the letter text:
   $$\text{letter\_hash} = \text{SHA-256}(\text{universe.personal\_message})$$
3. If an audio asset matching `letter_narration_cached_url` exists for `letter_hash`, the backend returns the cached URL immediately ($O(1)$ database lookup).
4. TTS synthesis is triggered **only** when the letter is first visited after text creation or modification.

---

## 4. Contributor Privacy & Zero-PII Policy

With the cancellation of WhatsApp and SMS delivery for this release, **all contributor and recipient phone number collection has been completely removed**:
- No mobile phone numbers are collected or stored.
- No OTP verification hashes or attempt counters exist.
- No third-party messaging consent records are required.
- Contributors can express love freely, either publicly under their chosen name or romantically under a celestial pseudonym (*"A Kind Soul"*), with zero tracking.

---
*End of Phase 5 Master Security & Privacy Architecture Document*
