# A Little Universe — Phase 5 REST API Specification
## OpenAPI Contracts, Authentication Boundaries & Payload Schemas
### Document Version: 5.0.2 (Approved Master Product Scope Revision)

---

## 1. API Architecture & Standards

All Phase 5 endpoints comply with the following architectural standards:
1. **URI Versioning**: Mounted under `/api/v1/universes/{slug}/...`.
2. **Authentication Boundaries**:
   - **Public Endpoints**: Open access; responses strictly omit any private tokens, draft hashes, or internal identifiers.
   - **Contributor Scoped Endpoints**: Secured via an ephemeral UUIDv4 `draft_token` passed in the `X-Wish-Draft-Token` request header.
   - **Creator Authenticated Endpoints**: Secured exclusively via the universe creator edit token passed in the `X-Edit-Token` or `Authorization: Bearer <token>` header.
   - **Recovery Authenticated Endpoints**: Secured via the 256-bit Recovery Credential passed in the request body (`recovery_key`).
3. **Payload Sanitization & Limits**:
   - `message`: Sanitized with Bleach to strip all HTML/scripts (length: 2 to 1000 characters).
   - `display_name`: Length 1 to 100 characters.
4. **Cancelled Endpoints (Removed from Scope)**:
   - ❌ `POST /wishes/{id}/request-otp` & `POST /wishes/{id}/verify-otp` (Cancelled: No OTP or phone verification).
   - ❌ `POST /notification-settings` & `GET /notification-settings` (Cancelled: No WhatsApp scheduling).
   - ❌ `GET /webhooks/whatsapp` & `POST /webhooks/whatsapp` (Cancelled: No WhatsApp webhooks).

---

## 2. Category A: Public Collaborative Wishes & Contributor Lifecycle (5 Endpoints)

### 2.1. List Approved Wishes (Public Wall)
Retrieves a paginated list of published and approved community birthday wishes for a universe.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/wishes`
- **Authentication**: None (Public)
- **Rate Limit**: 60 requests / minute per IP

#### Query Parameters:
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | integer | No | 12 | Items per page (min: 1, max: 50) |
| `cursor` | string | No | `null` | Base64-encoded pagination cursor (`created_at:id`) |

#### Response `200 OK`:
```json
{
  "items": [
    {
      "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
      "message": "Happy Birthday Kuheli! Thank you for always bringing so much light into the world.",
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
  "next_cursor": null,
  "has_more": false,
  "total_count": 2
}
```

---

### 2.2. Submit a Birthday Wish (Draft Creation)
Creates a new wish. Returns a scoped `draft_token` in the response for contributor self-management.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes`
- **Authentication**: None (Public)
- **Rate Limit**: 5 submissions / hour per IP

#### Request Body:
```json
{
  "message": "Happy Birthday Kuheli! Wishing you laughter, joy, and endless adventures in your new year.",
  "display_name": "Rohan Sharma",
  "is_anonymous": false
}
```

#### Response `201 Created`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "draft_token": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "publication_status": "pending_approval",
  "message": "Happy Birthday Kuheli! Wishing you laughter, joy, and endless adventures in your new year.",
  "display_name": "Rohan Sharma",
  "is_anonymous": false,
  "created_at": "2026-11-16T10:30:00Z"
}
```

---

### 2.3. Get Single Public Wish
Retrieves details for a single wish. Returns published wishes to anyone; returns draft/pending wishes only when authorized via `X-Wish-Draft-Token`.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}`
- **Authentication**: Optional (`X-Wish-Draft-Token`)

#### Response `200 OK`:
```json
{
  "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "message": "Happy Birthday Kuheli!",
  "display_name": "Rohan Sharma",
  "is_anonymous": false,
  "publication_status": "published",
  "created_at": "2026-11-16T10:30:00Z",
  "media": []
}
```

---

### 2.4. Update Wish Draft
Allows contributor to update their wish prior to creator publication.

- **HTTP Method**: `PATCH`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`

#### Request Body:
```json
{
  "message": "Happy Birthday Kuheli! Wishing you endless laughter and bright days ahead.",
  "display_name": "Rohan",
  "is_anonymous": false
}
```

#### Response `200 OK`:
```json
{
  "wish_id": "7b8f9e01-1234-4a56-b789-0123456789ab",
  "publication_status": "pending_approval",
  "message": "Happy Birthday Kuheli! Wishing you endless laughter and bright days ahead.",
  "display_name": "Rohan",
  "is_anonymous": false,
  "updated_at": "2026-11-16T10:35:00Z"
}
```

---

### 2.5. Delete Wish Draft
Allows contributor to permanently delete their wish prior to publication.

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

## 3. Category B: Wish Media Attachments (3 Endpoints)

### 3.1. Request Signed Upload Authorization
Generates signed Cloudinary upload credentials for direct client-to-CDN upload of wish photos or voice notes.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/wishes/{wish_id}/media/signature`
- **Authentication**: Header `X-Wish-Draft-Token: <token>`

#### MIME Normalization & Supported Formats (Phase 5.2.1):
- **Normalization Engine**: The backend automatically normalizes MIME types by stripping whitespace and discarding browser codec parameter clauses (e.g. `audio/webm;codecs=opus` is normalized to base `audio/webm`).
- **Permitted Photo MIMEs**: `image/jpeg`, `image/jpg`, `image/png`, `image/webp` (max 10MB, max 3 photos per wish).
- **Permitted Audio MIMEs**: `audio/mpeg`, `audio/mp3`, `audio/webm`, `video/webm`, `audio/mp4`, `audio/x-m4a`, `audio/m4a`, `audio/wav`, `audio/x-wav`, `audio/wave`, `audio/ogg`, `audio/opus`, `audio/aac` (max 10MB, max 60 seconds duration, max 1 voice note per wish).
- **Supported Audio Delivery Formats**: `mp3`, `webm`, `m4a`, `mp4`, `wav`, `opus`, `ogg`, `aac`.

#### Request Body (Photo):
```json
{
  "media_type": "photo",
  "file_size_bytes": 1048576,
  "mime_type": "image/jpeg"
}
```

#### Request Body (Voice Note / Audio File):
```json
{
  "media_type": "audio",
  "file_size_bytes": 524288,
  "mime_type": "audio/webm;codecs=opus"
}
```

#### Response `200 OK`:
```json
{
  "upload_url": "https://api.cloudinary.com/v1_1/little-universe/video/upload",
  "signature": "c8f2b3e4a5d6...",
  "timestamp": 1794774000,
  "public_id": "media_audio_a1b2c3d4_1794774000",
  "expected_full_public_id": "universes/7b8f9e01-1234-4a56-b789-0123456789ab/wishes/c9a8b7d6-5432-10fe-dcba-9876543210fe/media/media_audio_a1b2c3d4_1794774000",
  "folder": "universes/7b8f9e01-1234-4a56-b789-0123456789ab/wishes/c9a8b7d6-5432-10fe-dcba-9876543210fe/media",
  "api_key": "123456789012345",
  "cloud_name": "little-universe",
  "resource_type": "video"
}
```

---

### 3.2. Verify & Attach Uploaded Media
Confirms asset upload with Cloudinary and persists metadata in `wish_media`.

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

### 3.3. Delete Wish Media Item
Deletes an attached media item from a wish.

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

## 4. Category C: Creator Moderation & Administration (5 Endpoints)

### 4.1. List Wishes for Creator Review
Returns all wishes for the universe across all moderation states (`pending_approval`, `published`, `rejected`, `hidden`).

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/creator/wishes`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "items": [
    {
      "id": "7b8f9e01-1234-4a56-b789-0123456789ab",
      "message": "Happy Birthday Kuheli!",
      "display_name": "Rohan Sharma",
      "is_anonymous": false,
      "publication_status": "pending_approval",
      "created_at": "2026-11-16T10:30:00Z",
      "media": []
    }
  ],
  "total_count": 1
}
```

---

### 4.2. Update Wish Moderation Status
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

### 4.3. Creator Delete Wish
Permanently deletes a wish and cleans up its media assets in Cloudinary.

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

### 4.4. Toggle Wish Submissions
Allows the creator to open or close new wish submissions for their universe.

- **HTTP Method**: `PATCH`
- **Path**: `/api/v1/universes/{slug}/creator/wishes/toggle-submissions`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Request Body:
```json
{
  "allow_wishes": false
}
```

#### Response `200 OK`:
```json
{
  "allow_wishes": false,
  "message": "New wish submissions have been disabled for this universe."
}
```

---

### 4.5. Creator Moderation Stats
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

## 5. Category D: Secret Edit Key Recovery & Universe Deletion (3 Endpoints)

### 5.1. Authenticated Universe Deletion (With Edit Key)
Permanently deletes a universe, cascading through database records and purging Cloudinary folders.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/universes/{slug}`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "success": true,
  "message": "Birthday universe and all associated media were permanently deleted.",
  "deleted_slug": "kuheli-birthday-02c7"
}
```

---

### 5.2. Lost-Key Credential Recovery (With Recovery Key)
Revokes all lost editing credentials and issues a fresh Secret Edit Key using the 256-bit Recovery Credential.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/recover-token`
- **Authentication**: Body Credential

#### Request Body:
```json
{
  "recovery_key": "sec_rec_9f8e7d6c5b4a3a2b1c0d9e8f7a6b5c4d"
}
```

#### Response `200 OK`:
```json
{
  "success": true,
  "new_edit_url": "/create#edit=NEW_TOKEN&slug=kuheli-birthday-02c7",
  "message": "New Secret Edit Key generated and old credentials revoked."
}
```

---

### 5.3. Lost-Key Universe Deletion (With Recovery Key)
Permanently deletes a universe when the Secret Edit Key is lost, authenticated via the Recovery Credential.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/recover-delete`
- **Authentication**: Body Credential

#### Request Body:
```json
{
  "recovery_key": "sec_rec_9f8e7d6c5b4a3a2b1c0d9e8f7a6b5c4d",
  "confirmation_slug": "kuheli-birthday-02c7"
}
```

#### Response `200 OK`:
```json
{
  "success": true,
  "message": "Universe authenticated via Recovery Key and permanently deleted.",
  "deleted_slug": "kuheli-birthday-02c7"
}
```

---

## 6. Category E: Interactive Letter Voiceover & AI Narration (4 Endpoints)

### 6.1. Request Personal Letter Voiceover Upload Signature
Generates signed Cloudinary upload params for creator's personal audio voiceover.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/letter-voiceover/signature`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "upload_url": "https://api.cloudinary.com/v1_1/little-universe/video/upload",
  "signature": "e5d4c3b2a1...",
  "timestamp": 1794774000,
  "folder": "universes/kuheli-birthday-02c7/letter"
}
```

---

### 6.2. Verify Personal Letter Voiceover
Confirms upload and marks `has_personal_voiceover = true`.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/universes/{slug}/letter-voiceover/verify`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Request Body:
```json
{
  "url": "https://res.cloudinary.com/little-universe/video/upload/v1/universes/kuheli-birthday-02c7/letter/voiceover.mp3",
  "duration_seconds": 45.2
}
```

#### Response `200 OK`:
```json
{
  "has_personal_voiceover": true,
  "letter_voiceover_url": "https://res.cloudinary.com/little-universe/video/upload/v1/universes/kuheli-birthday-02c7/letter/voiceover.mp3"
}
```

---

### 6.3. Remove Personal Letter Voiceover
Removes personal voiceover, restoring AI narration fallback.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/universes/{slug}/letter-voiceover`
- **Authentication**: Header `X-Edit-Token: <creator_token>`

#### Response `200 OK`:
```json
{
  "status": "deleted",
  "has_personal_voiceover": false
}
```

---

### 6.4. Get or Generate AI Letter Narration Audio
Returns cached narration audio URL. If not cached, synthesizes via Google Cloud TTS (`en-IN` voice), caches in Cloudinary, and returns URL.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/universes/{slug}/letter-narration`
- **Authentication**: None (Public)
- **Rate Limit**: 30 requests / minute per IP

#### Response `200 OK`:
```json
{
  "narration_source": "ai",
  "audio_url": "https://res.cloudinary.com/little-universe/video/upload/v1/universes/kuheli-birthday-02c7/letter/ai_narration_d41d8cd98f00.mp3",
  "voice": "en-IN-Neural2-A",
  "is_cached": true
}
```

---
*End of Phase 5 REST API Specification*
