# A Little Universe — Phase 5 REST API Specification
## OpenAPI Contracts, Authentication Boundaries & Payload Schemas
### Document Version: 5.0.1 (Architecture Correction & Production Readiness Review)

---

## 1. API Architecture & Standards

All Phase 5 endpoints adhere to the following strict architectural principles:
1. **URI Versioning & Prefixes**: All public and contributor endpoints are mounted under `/api/v1/universes/{slug}/...`. Webhooks are mounted under `/api/v1/webhooks/...`.
2. **Reconciled Endpoint Catalog**: The Phase 5 specification defines exactly **20 distinct endpoint contracts** across 6 functional domains:
   - Category A: Public Collaborative Wishes & Contributor Lifecycle (6 endpoints)
   - Category B: Contributor Phone Verification & OTP Security (2 endpoints)
   - Category C: Wish Media Attachments (3 endpoints)
   - Category D: Creator Moderation & Administration (4 endpoints)
   - Category E: Recipient Delivery Configuration & Consent (3 endpoints)
   - Category F: Meta WhatsApp Cloud API Webhooks (2 endpoints)
3. **Authentication Boundaries & Token Security**:
   - **Public Endpoints**: Open access; responses strictly omit all PII (contributor phone numbers, recipient phone numbers, verification hashes).
   - **Contributor Scoped Endpoints**: Secured via an ephemeral UUIDv4 draft token passed in the `X-Wish-Draft-Token` request header. **Tokens are never accepted via URL query parameters**.
   - **Creator Moderation Endpoints**: Secured exclusively via the universe creator edit token passed in the `X-Edit-Token` or `Authorization: Bearer <token>` header. Query string tokens are rejected with HTTP 401.
   - **Webhook Endpoints**: Meta incoming webhooks are validated via `X-Hub-Signature-256` HMAC-SHA256 signature verification using the Meta App Secret.
4. **Input Sanitization & Validation**: Text fields (`message`, `display_name`) are sanitized using Bleach to strip all HTML/script tags before storage. Limits: `message` (2 to 1000 characters), `display_name` (1 to 100 characters).
5. **No Secret Leaks in Logging**: Custom middleware automatically masks `X-Wish-Draft-Token`, `X-Edit-Token`, `verification_code`, and phone numbers in all access and application logs.

---

## 2. Category A: Public Collaborative Wishes & Contributor Lifecycle (6 Endpoints)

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
      "message": "Happy Birthday Kuheli! Thank you for always bringing warmth and light into our lives.",
      "display_name": "Rohan Sharma",
      "is_anonymous": false,
      "created_at": "2026-11-16T10:30:00Z",
      "media": [
        {
          "id": "8c9a0b12-3456-789a-bcde-f0123456789a",
          "media_type": "photo",
          "url": "https://res.cloudinary.com/little-universe/image/upload/v1/universes/kuheli-birthday-02c7/wishes/7b8f9e01/media/photo_1.jpg",
          "display_order": 0
        }
      ]
    },
    {
      "id": "9d0e1f23-4567-89ab-cdef-0123456789bc",
      "message": "Wishing you the happiest birthday ever! Always stay kind and radiant.",
      "display_name": "A Kind Soul",
      "is_anonymous": true,
      "created_at": "2026-11-16T11:15:00Z",
      "media": []
    }
  ],
  "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0xMS0xNlQxMToxNTowMFoiLCJpZCI6IjlkMGUxZjIzIn0=",
  "has_more": false,
  "total_count": 2
}
```

---

### 2.2. Submit a Birthday Wish (Draft Creation)
Creates a new draft wish. Returns a cryptographically random UUIDv4 `draft_token` in the response payload.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes`
- **Authentication**: None (Public)
- **Rate Limit**: 5 submissions / hour per IP

#### Request Body:
```json
{
  "message": "Happy Birthday Kuheli! Wishing you joy and endless adventures in your new year.",
  "display_name": "Rohan Sharma",
  "is_anonymous": false
}
```

#### Response `201 Created`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "draft_token": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "publication_status": "draft",
  "verification_status": "unverified",
  "message": "Happy Birthday Kuheli! Wishing you joy and endless adventures in your new year.",
  "display_name": "Rohan Sharma",
  "is_anonymous": false,
  "created_at": "2026-11-16T10:30:00Z"
}
```

---

### 2.3. Get Single Public Wish
Retrieves details for a single wish. Returns approved wishes to anyone; returns draft wishes only if authorized with `X-Wish-Draft-Token`.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}`
- **Authentication**: Optional (`X-Wish-Draft-Token`)
- **Rate Limit**: 60 requests / minute per IP

#### Response `200 OK`:
```json
{
  "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "message": "Happy Birthday Kuheli! Wishing you joy and endless adventures in your new year.",
  "display_name": "Rohan Sharma",
  "is_anonymous": false,
  "publication_status": "published",
  "created_at": "2026-11-16T10:30:00Z",
  "media": []
}
```

---

### 2.4. Update Wish Draft
Allows contributor to update their wish draft prior to creator publication.

- **HTTP Method**: `PATCH`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`
- **Rate Limit**: 20 requests / hour per IP

#### Request Body:
```json
{
  "message": "Happy Birthday Kuheli! Wishing you laughter, joy, and endless adventures.",
  "display_name": "Rohan Sharma (College)",
  "is_anonymous": false
}
```

#### Response `200 OK`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "publication_status": "draft",
  "message": "Happy Birthday Kuheli! Wishing you laughter, joy, and endless adventures.",
  "display_name": "Rohan Sharma (College)",
  "is_anonymous": false,
  "updated_at": "2026-11-16T10:35:00Z"
}
```

---

### 2.5. Delete Wish Draft
Allows contributor to permanently delete their draft wish.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`

#### Response `200 OK`:
```json
{
  "status": "deleted",
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab"
}
```

---

### 2.6. Publish Wish (Transition to Review Queue)
Finalizes the wish and transitions it from `draft` to `pending_approval` (or `published` if auto-moderation is active). Requires phone verification to have completed.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/publish`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`

#### Response `200 OK`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "publication_status": "pending_approval",
  "message": "Your wish has been submitted for creator review."
}
```

---

## 3. Category B: Contributor Phone Verification & OTP Security (2 Endpoints)

### 3.1. Request Phone Verification OTP
Submits contributor phone number and triggers dispatch of a 6-digit verification code.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/request-otp`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`
- **Rate Limit**: Max 1 request / 60 seconds per phone number; max 5 requests / 24 hours per IP

#### Request Body:
```json
{
  "country_code": "+91",
  "phone_number": "9876543210"
}
```

#### Response `200 OK`:
```json
{
  "status": "otp_sent",
  "expires_in_seconds": 300,
  "channel": "sms"
}
```

---

### 3.2. Verify Phone Verification OTP
Verifies the 6-digit code against the stored keyed HMAC hash.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/verify-otp`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`
- **Rate Limit**: Max 3 verification attempts per OTP code

#### Request Body:
```json
{
  "code": "592814"
}
```

#### Response `200 OK`:
```json
{
  "status": "verified",
  "verification_status": "verified",
  "verified_at": "2026-11-16T10:32:00Z"
}
```

#### Error Response `400 Bad Request` (Invalid Code):
```json
{
  "error": "invalid_code",
  "message": "The verification code is incorrect. 2 attempts remaining.",
  "attempts_remaining": 2
}
```

#### Error Response `403 Forbidden` (Lockout):
```json
{
  "error": "verification_locked",
  "message": "Maximum verification attempts exceeded. Please try again in 60 minutes."
}
```

---

## 4. Category C: Wish Media Attachments (3 Endpoints)

### 4.1. Request Signed Upload Authorization
Generates signed parameters for direct-to-Cloudinary asset uploads.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/media/signature`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`
- **Rate Limit**: 10 requests / minute per IP

#### Request Body:
```json
{
  "media_type": "photo",
  "file_size_bytes": 1048576,
  "mime_type": "image/jpeg"
}
```

#### Response `200 OK`:
```json
{
  "upload_url": "https://api.cloudinary.com/v1_1/little-universe/image/upload",
  "signature": "c8f2b3e4a5d6...",
  "timestamp": 1794774000,
  "api_key": "123456789012345",
  "folder": "universes/kuheli-birthday-02c7/wishes/7b8f9e01-1234-4a56-b789-0123456789ab/media"
}
```

---

### 4.2. Verify & Attach Uploaded Media
Confirms that the file was successfully uploaded to Cloudinary and links it to the wish.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/media/verify`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`

#### Request Body:
```json
{
  "public_id": "universes/kuheli-birthday-02c7/wishes/7b8f9e01/media/photo_1",
  "media_type": "photo",
  "url": "https://res.cloudinary.com/little-universe/image/upload/v1/universes/kuheli-birthday-02c7/wishes/7b8f9e01/media/photo_1.jpg",
  "file_size_bytes": 1048576,
  "duration_seconds": null
}
```

#### Response `201 Created`:
```json
{
  "media_id": "8c9a0b12-3456-789a-bcde-f0123456789a",
  "media_type": "photo",
  "url": "https://res.cloudinary.com/little-universe/image/upload/v1/universes/kuheli-birthday-02c7/wishes/7b8f9e01/media/photo_1.jpg",
  "display_order": 0
}
```

---

### 4.3. Delete Wish Media Item
Removes an attached media item from a draft wish.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/media/{media_id}`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`

#### Response `200 OK`:
```json
{
  "status": "deleted",
  "media_id": "8c9a0b12-3456-789a-bcde-f0123456789a"
}
```

---

## 5. Category D: Creator Moderation & Administration (4 Endpoints)

### 5.1. List Wishes for Creator Review
Returns all wishes for the universe across all moderation states. For anonymous contributors, contact numbers are 100% redacted.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/creator/wishes`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Query Parameters:
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `status` | string | No | `all` | Filter: `pending_approval`, `published`, `rejected`, `all` |
| `limit` | integer | No | 50 | Items per page |

#### Response `200 OK`:
```json
{
  "items": [
    {
      "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
      "message": "Happy Birthday Kuheli!",
      "display_name": "Rohan Sharma",
      "is_anonymous": false,
      "contributor_phone_masked": "+91 ••••• ••210",
      "publication_status": "pending_approval",
      "verification_status": "verified",
      "created_at": "2026-11-16T10:30:00Z",
      "media": []
    },
    {
      "id": "9d0e1f23-4567-89ab-cdef-0123456789bc",
      "message": "Wishing you joy and peace.",
      "display_name": "A Kind Soul",
      "is_anonymous": true,
      "contributor_phone_masked": null,
      "publication_status": "pending_approval",
      "verification_status": "verified",
      "created_at": "2026-11-16T11:15:00Z",
      "media": []
    }
  ],
  "total_count": 2
}
```

---

### 5.2. Update Wish Moderation Status
Approve, reject, or hide a wish.

- **HTTP Method**: `PATCH`
- **Path**: `/api/v1/universes/{slug}/creator/wishes/{wish_id}`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Request Body:
```json
{
  "publication_status": "published"
}
```

#### Response `200 OK`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "publication_status": "published",
  "published_at": "2026-11-16T10:45:00Z"
}
```

---

### 5.3. Creator Delete Wish
Permanently deletes a wish and triggers background cleanup of attached Cloudinary media.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/universes/{slug}/creator/wishes/{wish_id}`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "status": "deleted",
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab"
}
```

---

### 5.4. Creator Moderation Stats
Returns summary metrics for the moderation badge in Creation Studio.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/creator/wishes/stats`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "pending_approval": 3,
  "published": 14,
  "rejected": 1,
  "total_wishes": 18
}
```

---

## 6. Category E: Recipient Delivery Configuration & Consent (3 Endpoints)

### 6.1. Get Recipient Notification Settings
Retrieves the automated delivery configuration. Recipient phone is returned masked.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/notification-settings`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "channel": "whatsapp",
  "recipient_phone_masked": "+91 ••••• ••670",
  "is_enabled": true,
  "opt_out": false,
  "scheduled_at_utc": "2027-11-15T18:30:00Z",
  "scheduled_local_time": "2027-11-16 00:00:00 IST",
  "job_status": "scheduled"
}
```

---

### 6.2. Configure Recipient Delivery & Affirm Consent
Schedules midnight WhatsApp delivery and records creator's third-party consent affirmation.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/notification-settings`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Request Body:
```json
{
  "channel": "whatsapp",
  "country_code": "+91",
  "phone_number": "9812345670",
  "affirm_consent": true,
  "consent_version": "v1.0",
  "confirm_adult_or_parent": true
}
```

#### Response `200 OK`:
```json
{
  "status": "scheduled",
  "scheduled_at_utc": "2027-11-15T18:30:00Z",
  "scheduled_local_time": "2027-11-16 00:00:00 IST",
  "message": "Automated WhatsApp birthday delivery successfully scheduled for midnight."
}
```

---

### 6.3. Cancel Recipient Notification
Disables automated delivery and revokes scheduled jobs.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/universes/{slug}/notification-settings`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "status": "cancelled",
  "message": "Scheduled WhatsApp delivery has been cancelled."
}
```

---

## 7. Category F: Meta WhatsApp Cloud API Webhooks (2 Endpoints)

### 7.1. Meta Verification Challenge (Hub Challenge)
Responds to Meta's initial webhook registration handshake.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/webhooks/whatsapp`
- **Authentication**: Meta Query Parameters (`hub.verify_token`)

#### Query Parameters:
- `hub.mode`: `"subscribe"`
- `hub.challenge`: Random challenge integer from Meta
- `hub.verify_token`: Must match configured `WHATSAPP_WEBHOOK_VERIFY_TOKEN`

#### Response: Plain text integer `hub.challenge` (HTTP 200).

---

### 7.2. Inbound Webhook Event Processor
Ingests message status updates (`sent`, `delivered`, `read`, `failed`) and processes recipient opt-out keywords (`STOP`, `UNSUBSCRIBE`).

- **HTTP Method**: `POST`
- **Path**: `/api/v1/webhooks/whatsapp`
- **Authentication**: Header `X-Hub-Signature-256: sha256=<hmac>` (Validated with `META_APP_SECRET`)

#### Processing Logic:
1. Validates `X-Hub-Signature-256` HMAC against raw request body bytes.
2. If inbound text message contains `STOP` or `UNSUBSCRIBE`:
   - Matches recipient phone number hash.
   - Updates `recipient_notification_settings.opt_out = true`.
   - Cancels all active scheduled jobs for that recipient.
3. If inbound status event (`statuses` payload):
   - Extracts `wamid`, status (`sent`, `delivered`, `read`, `failed`), and timestamp.
   - Reconciles matching `notification_jobs` row (including jobs in `ambiguous_timeout`).
   - Appends audit entry into `notification_delivery_logs`.

#### Response: `HTTP 200 OK` (Always returned immediately to Meta).

---
*End of Phase 5 REST API Specification*
