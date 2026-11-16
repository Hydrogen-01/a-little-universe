# A Little Universe — Phase 5 Architecture Decision Records (ADR)
## Technical Decisions, Scope Overrides & Architectural Invariants
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## ADR Index

- **ADR-001**: Dedicated `wish_media` Table for Strict Media Isolation *(Active)*
- **ADR-002**: Elimination of Contributor Phone Numbers & OTP Infrastructure *(Active)*
- **ADR-003**: Structural Anonymity for Birthday Wishes *(Active)*
- **ADR-004**: Cancellation of Meta WhatsApp Cloud API Integration *(Cancelled)*
- **ADR-005**: Cancellation of Redis + ARQ Worker in Favor of Stateless Backend *(Cancelled)*
- **ADR-006**: Direct Client-to-Cloudinary Signed Uploads for Wish Attachments *(Active)*
- **ADR-007**: Frictionless Public Contributions with Zero Accounts *(Active)*
- **ADR-008**: Default Manual Creator Moderation Policy for Wishes Wall *(Active)*
- **ADR-009**: Cancellation of Automated Third-Party Recipient Messaging *(Cancelled)*
- **ADR-010**: Gradual Subsystem Modularity over Monolithic Restructuring *(Active)*
- **ADR-011**: High-Entropy Recovery Credential for Lost-Key Universe Deletion *(New & Active)*
- **ADR-012**: Letter Narration Architecture: Personal Voiceover + Cached Google Cloud TTS + BGM Ducking *(New & Active)*

---

## Detailed Architecture Decision Records

### ADR-001: Dedicated `wish_media` Table for Strict Media Isolation *(Active)*
- **Decision**: Store community wish photos and voice recordings in a dedicated table `wish_media` with foreign key `wish_id` referencing `birthday_wishes.id`.
- **Rationale**: Creator media in `universe_media` (11 photos and 1 soundtrack) is protected from regression and cross-contamination. Cloudinary paths are partitioned (`universes/{slug}/wishes/{wish_id}/media/`).

---

### ADR-002: Elimination of Contributor Phone Numbers & OTP Infrastructure *(Active)*
- **Decision**: Remove all phone number collection, AES-256-GCM encryption of phone numbers, HMAC blind indexes, and 6-digit OTP verification from the active roadmap.
- **Rationale**: Preserves a frictionless, romantic user experience where friends and family can leave heartfelt messages without privacy friction or phone verification barriers. Completely eliminates PII compliance overhead under India's DPDP Act 2023.

---

### ADR-003: Structural Anonymity for Birthday Wishes *(Active)*
- **Decision**: Allow contributors to choose between a Named submission or an Anonymous submission. For anonymous wishes, `is_anonymous = true`, `display_name = NULL`, and the public UI renders romantic celestial pseudonyms (*"A Kind Soul"*, *"A Star Gazer"*).
- **Rationale**: Provides genuine anonymity without social deduction risks.

---

### ADR-004: Cancellation of Meta WhatsApp Cloud API Integration *(Cancelled)*
- **Decision**: Cancel Meta WhatsApp Business Cloud API integration for this release.
- **Rationale**: Avoids developer onboarding bottlenecks, business verification delays, and recurring per-conversation messaging costs. Focuses resources on the core digital universe experience.

---

### ADR-005: Cancellation of Redis + ARQ Worker in Favor of Stateless Backend *(Cancelled)*
- **Decision**: Remove Redis and ARQ async worker infrastructure from the deployment topology.
- **Rationale**: Without scheduled midnight WhatsApp dispatches, all backend operations are fast, non-blocking asynchronous Python requests that run cleanly in a single FastAPI process on Render. Minimizes infrastructure complexity and monthly hosting costs.

---

### ADR-006: Direct Client-to-Cloudinary Signed Uploads for Wish Attachments *(Active)*
- **Decision**: Wish photos (max 3) and voice notes (max 1, 60s) are uploaded directly from the browser to Cloudinary using backend-generated signed parameters (`POST /media/signature`).
- **Rationale**: Keeps the FastAPI backend lightweight and stateless. Eliminates server memory spikes and bandwidth bottlenecks during media uploads.

---

### ADR-007: Frictionless Public Contributions with Zero Accounts *(Active)*
- **Decision**: Contributors submit wishes without logging in or signing up. Ownership of draft wishes is maintained via a scoped UUIDv4 `draft_token` passed in the `X-Wish-Draft-Token` request header.
- **Rationale**: Preserves the zero-account philosophy of *A Little Universe*.

---

### ADR-008: Default Manual Creator Moderation Policy for Wishes Wall *(Active)*
- **Decision**: Adopt Default Manual Creator Moderation (`publication_status = 'pending_approval'`). Submitted wishes never appear on the public birthday page until explicitly approved by the creator in Creation Studio.
- **Rationale**: Protects the birthday celebrant from spam, trolling, or inappropriate content on their special day.

---

### ADR-009: Cancellation of Automated Third-Party Recipient Messaging *(Cancelled)*
- **Decision**: Cancel automated WhatsApp delivery of birthday universes to celebrants.
- **Rationale**: The creator retains full personal control to share their bespoke universe link directly with the recipient via personal messaging, chat, or in-person surprise.

---

### ADR-010: Gradual Subsystem Modularity over Monolithic Restructuring *(Active)*
- **Decision**: Organize Phase 5 code into modular domain folders under `backend/app/` (`wishes/`, `recovery/`, `services/tts_service.py`) while preserving existing shared database sessions and FastAPI configuration.
- **Rationale**: Minimizes code churn and eliminates regression risk in existing working features.

---

### ADR-011: High-Entropy Recovery Credential for Lost-Key Universe Deletion *(New & Active)*
- **Context**: A creator who loses their Secret Edit Key (`#edit=...`) must not be permanently trapped with an unwanted universe. However, knowing a public birthday URL or slug must **never** be sufficient authorization to delete someone else's universe.
- **Decision**:
  1. Generate a 256-bit emergency **Recovery Credential** (`recovery_key`) at universe creation.
  2. Store only `SHA-256(recovery_key)` in a dedicated table `universe_recovery_credentials`.
  3. Provide a recovery modal where the creator can submit their public slug + Recovery Key to either rotate their Secret Edit Key or permanently delete the universe.
  4. Deletion transactionally cascades through database entities and purges all associated Cloudinary folders.
  5. Legacy universes created prior to Phase 5.4 are recovered via the administrative CLI script `backend/app/scripts/recover_universe_token.py`.
- **Consequences**:
  - Positive: Guarantees creator sovereignty without exposing an insecure public delete vulnerability.
  - Negative: Requires the creator to save their Recovery Key at universe creation time.

---

### ADR-012: Letter Narration Architecture: Personal Voiceover + Cached Google Cloud TTS + BGM Ducking *(New & Active)*
- **Context**: The birthday letter experience requires an audio enhancement: supporting the creator's personal voiceover, an AI narration fallback when personal voiceover is absent, functional mute/unmute control, and background music ducking.
- **Decision**:
  1. **Personal Voiceover**: Creator can record or upload an MP3 in Creation Studio. Cloudinary stores the file at `universes/{slug}/letter/voiceover.mp3`.
  2. **AI Narration Fallback**: If no personal voiceover is present, the letter calls `GET /letter-narration`. The backend generates narration via **Google Cloud Text-to-Speech (`en-IN` Neural2 voice)**.
  3. **Content-Hashed Audio Caching**: The synthesized MP3 is stored in Cloudinary keyed by `SHA-256(personal_message)`. Subsequent page visits serve the cached audio directly ($O(1)$ lookup; zero repeated TTS generation costs).
  4. **Background Music Ducking**: When letter narration plays, the frontend `AudioExperienceController` smoothly ducks BGM volume from 70% to 20%. When narration ends or pauses, BGM restores to 70%.
  5. **Unified Mute Control**: The mute button in the letter header mutes and restores both BGM and narration synchronously.
- **Consequences**:
  - Positive: Humanized, emotional reading of the letter; zero recurring cost (covered under Google Cloud's 1 Million char/month free tier); seamless audio coexistence between BGM and voiceover.
  - Negative: Requires Google Cloud TTS service account configuration in backend `.env`.

---
*End of Phase 5 Architecture Decision Records*
