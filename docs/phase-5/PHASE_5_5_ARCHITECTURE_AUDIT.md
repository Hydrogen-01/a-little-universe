# Phase 5.5: Architecture Audit & AI Narration Provider Research

## 1. Executive Summary & Architecture Overview

Phase 5.5 introduces:
1. **Personal Letter Voiceover**: High-fidelity creator narration recorded or uploaded for the recipient's birthday letter.
2. **AI Narration Fallback**: Optional, creator-controlled automated speech synthesis when personal voiceover is absent.
3. **Unified Audio Experience Controller**: Coordinated management of Background Music (BGM), letter narration (voiceover or AI), and seal-breaking sound effects, providing seamless audio ducking (reducing BGM to ~20% during narration) and global mute.

### Core Pre-Flight Invariants
- **Production Universe Protection**: `kuheli-birthday-02c7` has 8 wishes (all `pending_approval`), 11 photos, and 1 custom MP3 soundtrack (`Khat Navjot Ahuja 128 Kbps`). It must remain 100% untouched.
- **Component Preservation**: Existing wax-seal breaking, particle animation, arpeggiated chime, countdown engine, themes, and public wishes wall must experience zero regressions.
- **Database Safety**: Local SQLite/PostgreSQL development will test the proposed `universe_letter_audio` table. No production migration will be run without separate authorization.

---

## 2. Official AI Narration Provider Pricing & Capability Comparison

Official pricing and capability research conducted as of **November 2026**:

| Dimension | Google Cloud Text-to-Speech | Amazon Polly |
| :--- | :--- | :--- |
| **Free-Tier Limits** | **1,000,000 characters/month PERMANENTLY FREE** for Neural2 and Studio voices.<br>**4,000,000 characters/month PERMANENTLY FREE** for Standard & WaveNet voices. | **5,000,000 characters/month** for Standard (ongoing free tier).<br>**1,000,000 characters/month** for Neural for **first 12 months only**.<br>Generative: 100,000 chars/month (12 months only). |
| **Paid Pricing (Beyond Free Tier)** | - Standard / WaveNet: **$4.00 per 1M characters** ($0.000004 / char)<br>- Neural2: **$16.00 per 1M characters** ($0.000016 / char)<br>- Chirp 3 HD: **$30.00 per 1M characters**<br>- Studio: **$160.00 per 1M characters** | - Standard: **$4.00 per 1M characters**<br>- Neural: **$16.00 per 1M characters**<br>- Generative: **$30.00 per 1M characters**<br>- Long-Form: **$100.00 per 1M characters** |
| **Voices & Languages** | 50+ languages, 380+ voices (including warm, expressive Journey and Neural2 voices). | 35+ languages, 100+ voices (including Standard, Neural, and Generative). |
| **Audio Quality & Formats** | MP3, OGG Opus, LINEAR16 (WAV). High sample rates (24kHz–48kHz), natural emotional cadence. | MP3, OGG Vorbis, PCM. High sample rates (up to 24kHz). |
| **Free-Tier Longevity** | **Permanent (Every Month)**: Free tier allowance resets on the 1st of every month perpetually. | **Time-Limited for Neural**: After 12 months from AWS account creation, all Neural synthesis is billed at $16/1M chars. |
| **Authentication & SDK** | Service Account JSON key via `GOOGLE_APPLICATION_CREDENTIALS` or REST API with API key / OAuth2. | AWS IAM credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`). |
| **Storage & Caching** | Direct audio content bytes returned in response; stored in Cloudinary or local cache. | Stream returned; stored in S3 or Cloudinary. |

### Recommended Provider: **Google Cloud Text-to-Speech**
**Rationale:**
1. **Permanent Free Tier**: Google Cloud TTS includes **1,000,000 characters of Neural2 synthesis every single month permanently**, whereas Amazon Polly's Neural free tier expires after the first 12 months.
2. **Cost for A Little Universe**: A typical personal birthday letter is 500 to 1,500 characters. 1,000,000 characters translates to **600 to 2,000 generated letters per month at $0.00 cost**.
3. **Pluggable Architecture**: We implement a provider-agnostic service interface (`TTSService`) supporting Google Cloud TTS as primary, Amazon Polly as secondary, and a development MockTTS provider for zero-cost testing.

---

## 3. Database Schema Design: `universe_letter_audio`

To satisfy the strict requirement that personal letter voiceover metadata must **not** be mixed with `universe_media` (gallery photos) or `universe_soundtracks` (BGM), we introduce `UniverseLetterAudio`:

```sql
CREATE TABLE universe_letter_audio (
    id CHAR(36) PRIMARY KEY,
    universe_id CHAR(36) NOT NULL UNIQUE REFERENCES universes(id) ON DELETE CASCADE,
    
    -- Personal Creator Voiceover
    voiceover_audio_url VARCHAR(1024) NULL,
    voiceover_public_id VARCHAR(255) NULL,
    voiceover_duration_seconds FLOAT NULL,
    voiceover_file_size_bytes INTEGER NULL,
    voiceover_format VARCHAR(20) NULL,
    is_voiceover_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    
    -- AI Narration Fallback
    ai_narration_url VARCHAR(1024) NULL,
    ai_narration_public_id VARCHAR(255) NULL,
    ai_voice_id VARCHAR(100) NULL,
    ai_voice_provider VARCHAR(50) NULL,
    ai_narration_text_hash VARCHAR(64) NULL,
    ai_duration_seconds FLOAT NULL,
    is_ai_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    
    -- Active preference ('voiceover' | 'ai' | 'none')
    preferred_source VARCHAR(30) NOT NULL DEFAULT 'voiceover',
    
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
```

### Key Architectural Safeguards:
1. **Zero Collision**: Distinct table prevents any possibility of gallery photos or BGM soundtracks being overwritten or queried accidentally.
2. **Cache Validation via SHA-256**: `ai_narration_text_hash` stores `SHA256(personal_message + ai_voice_id)`. If the creator alters the letter text, the cached AI audio is immediately marked stale and won't be served out of date.
3. **Graceful Deletion**: Deleting the universe cascades cleanly; deleting personal voiceover removes the Cloudinary asset without touching BGM.

---

## 4. Unified Audio Experience Controller Architecture

```
                                  ┌──────────────────────────────────────────────┐
                                  │      Unified Audio Experience Controller     │
                                  │  (Single Source of Truth for Web Audio/DOM)  │
                                  └──────────────────────┬───────────────────────┘
                                                         │
                ┌────────────────────────────────────────┼────────────────────────────────────────┐
                ▼                                        ▼                                        ▼
    ┌──────────────────────┐                 ┌──────────────────────┐                 ┌──────────────────────┐
    │ Background Music     │                 │ Letter Narration     │                 │ Letter Sound Effects │
    │ (Ambient Soundtrack) │                 │ (Voiceover / AI)     │                 │ (Wax Seal Chime)     │
    ├──────────────────────┤                 ├──────────────────────┤                 ├──────────────────────┤
    │ - Source: MP3 / BGM  │                 │ - Priority 1: Vocals │                 │ - Web Audio API Synt │
    │ - Base Volume: 0.7   │                 │ - Priority 2: AI TTS │                 │ - Frequencies:       │
    │ - Ducked Volume: 0.14│                 │ - Triggers Ducking   │                 │   E5, G#5, B5, E6    │
    │ - Continuous loop    │                 │ - Volume: 1.0 (Lead) │                 │ - Silenced on Mute   │
    └──────────────────────┘                 └──────────────────────┘                 └──────────────────────┘
```

### Audio Ducking & Volume Restoration Rules:
1. **Ducking Ratio**: 0.20 (20% of current base volume).
2. **Trigger**: When narration audio begins playback (`playing` event).
3. **Smooth Ramp**: Volume transition smoothly interpolates over 250ms rather than clipping abruptly.
4. **Volume Restoration**: When narration stops, pauses, completes (`ended` event), or errors, volume ramps back to the captured base volume over 350ms.
5. **Mid-Flight Volume Changes**: If the user adjusts the volume slider while narration is active, `baseVolume` updates, and `currentDuckedVolume = newBaseVolume * 0.20`.
6. **Global Mute**: Global mute sets master gain/muted flag across all audio nodes. Unmuting restores the base volume and ducked ratio without unexpected autoplay.
