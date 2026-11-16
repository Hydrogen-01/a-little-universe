# A Little Universe — Phase 5 REST API Specification
## OpenAPI Contracts, Authentication Boundaries & Payload Schemas

---

## 1. API Architecture & Standards

All Phase 5 endpoints comply with the following architectural standards:
1. **URI Versioning**: Prefixed under `/api/v1/universes/{slug}/...` to preserve backward compatibility.
2. **Strict Authorization Separation**:
   - **Public Endpoints**: Open access; payload serialization strictly omits private PII (contributor phone numbers, recipient phone numbers, verification hashes).
   - **Contributor Scoped Endpoints**: Authorized via temporary `X-Submission-Token` issued upon initial draft creation.
   - **Creator Moderation Endpoints**: Secured exclusively via `X-Edit-Token` or `Authorization: Bearer <token>` in HTTP request headers. Query tokens are strictly rejected with HTTP 401.
3. **Payload Sanitization**: Automatic HTML/script tag stripping on all text fields (`message`, `display_name`).
4. **Idempotency**: All mutation endpoints accept optional `X-Idempotency-Key` headers to guard against network retries.

---

## 2. Public Collaborative Wishes Endpoints

### 2.1. List Approved Wishes (Public Wall)
Retrieves a paginated list of approved and verified community birthday wishes for a universe.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/wishes`
- **Authentication**: None (Public)
- **Rate Limit**: 60 requests / minute per IP

#### Query Parameters:
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | integer | No | 12 | Items per page (min: 1, max: 50) |
| `cursor` | string | No | `null` | Base64-encoded pagination cursor (`created_at:id`) |
| `order` | string | No | `desc` | Ordering: `desc` (newest first) or `asc` (chronological) |

#### Response `200 OK`:
```json
{
  "items": [
    {
      "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
      "message": "Happy Birthday Kuheli! Thank you for always bringing so much warmth and light into our lives. May this year bring you everything your heart desires! ✨",
      "display_name": "Rohan Sharma",
      "is_anonymous": false,
      "avatar_fallback": "RS",
      "published_at": "2027-11-16T00:05:22Z",
      "created_at": "2027-11-15T18:45:10Z",
      "media": [
        {
          "id": "c1d2e3f4-5678-490a-bcde-f12345678901",
          "media_type": "photo",
          "secure_url": "https://res.cloudinary.com/kq78b3j1/image/upload/v1794773079/universes/kuheli-02c7/wishes/7b8f/photo_1.jpg",
          "width": 1200,
          "height": 900,
          "format": "jpg",
          "display_order": 0
        },
        {
          "id": "d2e3f4a5-6789-401b-cdef-012345678902",
          "media_type": "audio",
          "secure_url": "https://res.cloudinary.com/kq78b3j1/video/upload/v1794773082/universes/kuheli-02c7/wishes/7b8f/audio_voice.mp3",
          "duration": 42.5,
          "format": "mp3",
          "display_order": 1
        }
      ]
    },
    {
      "id": "8c9a0b12-2345-4b67-c890-1234567890bc",
      "message": "Wishing you the happiest of birthdays! Your kindness and joy are truly unforgettable. Have the most magical day!",
      "display_name": "A Dear Friend",
      "is_anonymous": true,
      "avatar_fallback": "✨",
      "published_at": "2027-11-16T00:12:00Z",
      "created_at": "2027-11-15T21:10:00Z",
      "media": []
    }
  ],
  "next_cursor": "MjAyNy0xMS0xNVQyMToxMDowMFo6OGM5YTBiMTItMjM0NS00YjY3LWM4OTAtMTIzNDU2Nzg5MGJj",
  "has_more": true,
  "total_count": 28
}
```

> **Zero PII Leakage Guarantee**: Note that `phone_number`, `contact_id`, `raw_name`, and `verification_status` fields are completely excluded from the schema.

---

### 2.2. Submit a Birthday Wish (Draft Creation)
Initiates a new wish submission. Creates a draft wish and returns a scoped submission token.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes`
- **Authentication**: None
- **Rate Limit**: 5 submissions / hour per IP; 1 submission / 120s per phone number

#### Request Body:
```json
{
  "message": "Happy Birthday Kuheli! You are a truly wonderful soul. Here are some memories from our trip!",
  "display_name": "Rohan Sharma",
  "is_anonymous": false,
  "country_code": "+91",
  "phone_number": "9876543210"
}
```

#### Field Validation Rules:
- `message`: Required, string, 2 to 1,000 characters. Stripped of HTML tags.
- `is_anonymous`: Required, boolean.
- `display_name`: Required if `is_anonymous` is false (max 60 characters). If `is_anonymous` is true, ignored and stored as `null`.
- `country_code`: Required, string (e.g. `"+91"`, `"+1"`, `"+44"`).
- `phone_number`: Required, valid national or E.164 number format.

#### Response `201 Created`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "status": "pending_verification",
  "submission_token": "sub_tok_8f9a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
  "verification_required": true,
  "message": "Wish created in draft status. Please verify your phone number via the OTP sent to your WhatsApp/SMS.",
  "otp_expires_in_seconds": 300
}
```

---

### 2.3. Verify Contributor Phone Number (Submit OTP)
Submits the OTP code received by the contributor to unlock their wish for moderation.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/verify-phone`
- **Headers**: `X-Submission-Token: sub_tok_...`
- **Rate Limit**: 3 attempts per OTP token; 60-second cooldown on resends

#### Request Body:
```json
{
  "otp_code": "481920"
}
```

#### Response `200 OK`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "status": "pending_approval",
  "message": "Phone number successfully verified. Your wish has been submitted for creator approval."
}
```

#### Error Response `400 Bad Request`:
```json
{
  "detail": "Invalid verification code. 2 attempts remaining."
}
```

---

### 2.4. Report a Wish (Public Moderation Flag)
Allows public visitors to report an abusive, offensive, or inappropriate wish.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/report`
- **Authentication**: None
- **Rate Limit**: 5 reports / hour per IP

#### Request Body:
```json
{
  "reason": "offensive",
  "details": "This message contains inappropriate personal language."
}
```

#### Response `200 OK`:
```json
{
  "report_id": "5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d",
  "message": "Thank you for bringing this to our attention. The creator and moderators have been alerted."
}
```

---

## 3. Wish Media Upload Endpoints

### 3.1. Request Signed Media Upload Authorization
Generates signed parameters for uploading a photo or voice note directly to Cloudinary.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/media/signature`
- **Headers**: `X-Submission-Token: sub_tok_...`

#### Request Body:
```json
{
  "media_type": "photo",
  "mime_type": "image/jpeg",
  "file_size_bytes": 2450890
}
```

#### Validation Rules:
- `media_type`: `'photo'` or `'audio'`.
- `mime_type`:
  - Photos: `'image/jpeg'`, `'image/png'`, `'image/webp'`.
  - Audio: `'audio/mpeg'`, `'audio/mp3'`, `'audio/wav'`, `'audio/webm'`, `'audio/mp4'`, `'audio/x-m4a'`.
- Max limits: Max 3 photos per wish, max 1 audio recording per wish.

#### Response `200 OK`:
```json
{
  "signature": "8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b",
  "timestamp": 1794773100,
  "public_id": "photo_7b8f9e01_1794773100",
  "folder": "universes/kuheli-02c7/wishes/7b8f9e01-1234-4a56-b789-0123456789ab/media",
  "api_key": "123456789012345",
  "cloud_name": "kq78b3j1",
  "resource_type": "image",
  "upload_url": "https://api.cloudinary.com/v1_1/kq78b3j1/image/upload"
}
```

---

### 3.2. Verify Uploaded Wish Media
Verifies the Cloudinary asset server-to-server and links it to the wish.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/media/verify`
- **Headers**: `X-Submission-Token: sub_tok_...`

#### Request Body:
```json
{
  "public_id": "universes/kuheli-02c7/wishes/7b8f9e01-1234-4a56-b789-0123456789ab/media/photo_7b8f9e01_1794773100",
  "media_type": "photo",
  "display_order": 0
}
```

#### Response `201 Created`:
```json
{
  "id": "c1d2e3f4-5678-490a-bcde-f12345678901",
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "media_type": "photo",
  "secure_url": "https://res.cloudinary.com/kq78b3j1/image/upload/v1794773079/universes/kuheli-02c7/wishes/7b8f/photo_1.jpg",
  "width": 1200,
  "height": 900,
  "bytes": 2450890,
  "format": "jpg",
  "display_order": 0
}
```

---

## 4. Creator Moderation Endpoints

### 4.1. List Wishes for Creator Review
Returns all wishes for a universe, including pending, hidden, and rejected items.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/creator/wishes`
- **Headers**: `X-Edit-Token: <secret_creator_token>`

#### Query Parameters:
- `status`: Filter by `'pending_approval'`, `'published'`, `'hidden'`, `'rejected'`, or `'all'` (default).
- `page`: integer (default 1).
- `page_size`: integer (default 20, max 100).

#### Response `200 OK`:
```json
{
  "items": [
    {
      "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
      "message": "Happy Birthday Kuheli! Thank you for always bringing so much warmth and light...",
      "display_name": "Rohan Sharma",
      "is_anonymous": false,
      "publication_status": "pending_approval",
      "verification_status": "verified",
      "created_at": "2027-11-15T18:45:10Z",
      "media_count": 2,
      "reports_count": 0,
      "media": [...]
    }
  ],
  "total_pending": 3,
  "total_published": 15,
  "total_hidden": 1
}
```

---

### 4.2. Update Wish Moderation Status
Approve, hide, or reject a submitted wish.

- **HTTP Method**: `PATCH`
- **Path**: `/api/v1/universes/{slug}/creator/wishes/{wish_id}`
- **Headers**: `X-Edit-Token: <secret_creator_token>`

#### Request Body:
```json
{
  "action": "approve"  // "approve", "hide", "reject"
}
```

#### Response `200 OK`:
```json
{
  "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "publication_status": "published",
  "published_at": "2027-11-16T00:05:22Z",
  "message": "Wish has been published to the public universe wall."
}
```

---

### 4.3. Creator Universe Wish Settings
Configures publication policies for community wishes.

- **HTTP Method**: `PUT`
- **Path**: `/api/v1/universes/{slug}/creator/wishes/settings`
- **Headers**: `X-Edit-Token: <secret_creator_token>`

#### Request Body:
```json
{
  "wishes_enabled": true,
  "moderation_policy": "manual_approval", // "manual_approval" or "auto_publish_verified"
  "allow_anonymous": true,
  "allow_photos": true,
  "allow_audio": true
}
```

#### Response `200 OK`:
```json
{
  "status": "success",
  "settings": {
    "wishes_enabled": true,
    "moderation_policy": "manual_approval",
    "allow_anonymous": true,
    "allow_photos": true,
    "allow_audio": true
  }
}
```

---

## 5. Recipient WhatsApp Delivery Endpoints

### 5.1. Get Notification Settings
Inspects current recipient WhatsApp delivery configuration and schedule.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/notification-settings`
- **Headers**: `X-Edit-Token: <secret_creator_token>`

#### Response `200 OK`:
```json
{
  "is_configured": true,
  "is_enabled": true,
  "masked_phone": "+91 ***** 45670",
  "country_code": "+91",
  "recipient_timezone": "Asia/Kolkata",
  "consent_status": "active",
  "consent_timestamp": "2026-11-16T09:12:00Z",
  "delivery_schedule": {
    "target_instant_utc": "2027-11-15T18:30:00Z",
    "target_local_formatted": "November 16, 2027 at 12:00:00 AM IST",
    "status": "scheduled",
    "job_id": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d"
  }
}
```

---

### 5.2. Configure Recipient Delivery & Affirm Consent
Configures recipient number and records affirmative consent.

- **HTTP Method**: `PUT`
- **Path**: `/api/v1/universes/{slug}/notification-settings`
- **Headers**: `X-Edit-Token: <secret_creator_token>`

#### Request Body:
```json
{
  "country_code": "+91",
  "recipient_phone": "9812345670",
  "is_enabled": true,
  "affirmative_consent": true,
  "consent_text_version": "v1.0"
}
```

#### Validation Rules:
- `affirmative_consent` must be strictly `true` if `is_enabled` is true. If false, returns `HTTP 422 Unprocessable Entity ("Notification cannot be enabled without affirmative recipient consent")`.

#### Response `200 OK`:
```json
{
  "status": "success",
  "message": "Recipient delivery configured and scheduled for November 16, 2027 at 12:00 AM IST.",
  "scheduled_at_utc": "2027-11-15T18:30:00Z"
}
```

---

### 5.3. Send Test WhatsApp Notification
Allows the creator to test the WhatsApp template delivery on their own phone number.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/notifications/test`
- **Headers**: `X-Edit-Token: <secret_creator_token>`
- **Rate Limit**: Max 2 test messages / 24 hours per universe

#### Request Body:
```json
{
  "test_phone_country_code": "+91",
  "test_phone_number": "9876543210"
}
```

#### Response `200 OK`:
```json
{
  "status": "test_dispatched",
  "provider_message_id": "wamid.HBgLMjA2M...",
  "message": "Test birthday message dispatched to your WhatsApp number."
}
```

---

## 6. WhatsApp Cloud API Webhook Contracts

### 6.1. Meta Verification Challenge (Hub Challenge)
Handles initial Meta webhook endpoint verification handshake.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/webhooks/whatsapp`
- **Query Parameters**:
  - `hub.mode`: `'subscribe'`
  - `hub.verify_token`: Must match backend `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
  - `hub.challenge`: Echo challenge integer

#### Response `200 OK`:
Returns raw text containing `hub.challenge`.

---

### 6.2. Status Callback Webhook
Receives real-time delivery and read receipts from Meta.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/webhooks/whatsapp`
- **Headers**: `X-Hub-Signature-256: sha256=...` (Verified using `WHATSAPP_APP_SECRET`)

#### Incoming Webhook Payload (Meta Cloud API):
```json
{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "id": "104928374920192",
      "changes": [
        {
          "value": {
            "messaging_product": "whatsapp",
            "metadata": {
              "display_phone_number": "+16505551234",
              "phone_number_id": "102938475610293"
            },
            "statuses": [
              {
                "id": "wamid.HBgLMjA2M...",
                "status": "delivered",
                "timestamp": "1794773120",
                "recipient_id": "919812345670",
                "conversation": {
                  "id": "5f6e7d8c9b0a1b2c",
                  "origin": {
                    "type": "utility"
                  }
                }
              }
            ]
          },
          "field": "messages"
        }
      ]
    }
  ]
}
```

#### Webhook Handler Actions:
1. Validates `X-Hub-Signature-256` HMAC-SHA256 signature against raw request bytes.
2. Extracts `statuses[0].id` (`provider_message_id`) and status (`sent`, `delivered`, `read`, `failed`).
3. Updates `notification_delivery_logs` and `notification_jobs` in Neon PostgreSQL.
4. Returns HTTP 200 OK within 2,000ms to prevent Meta retry backoffs.
