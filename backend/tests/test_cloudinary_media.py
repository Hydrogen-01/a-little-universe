import uuid
import secrets
from datetime import datetime, timezone, timedelta
from unittest.mock import patch, MagicMock
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.config import Settings
from app.services.cloudinary_service import (
    generate_upload_signature,
    validate_and_get_resource,
    delete_cloudinary_resource,
    get_universe_media_folder,
    ALLOWED_MIME_TYPES,
)


def test_cloudinary_configuration_validation():
    """Verify Cloudinary configuration loading and missing credential detection."""
    # Complete configuration
    valid_settings = Settings(
        CLOUDINARY_CLOUD_NAME="test-cloud",
        CLOUDINARY_API_KEY="123456789",
        CLOUDINARY_API_SECRET="test-secret",
    )
    assert valid_settings.is_cloudinary_configured is True
    valid_settings.validate_cloudinary_configuration()
    masked = valid_settings.get_masked_cloudinary_config()
    assert masked["cloud_name"] == "test-cloud"
    assert masked["api_key"] == "1234***"
    assert "test-secret" not in str(masked)

    # Incomplete configuration
    missing_settings = Settings(
        CLOUDINARY_CLOUD_NAME="",
        CLOUDINARY_API_KEY=None,
        CLOUDINARY_API_SECRET="",
    )
    assert missing_settings.is_cloudinary_configured is False
    with pytest.raises(ValueError) as exc:
        missing_settings.validate_cloudinary_configuration()
    assert "Cloudinary media configuration incomplete" in str(exc.value)


def test_signed_parameter_generation():
    """Verify signed upload parameters, dedicated folder hierarchy, and secret exclusion."""
    uid = uuid.uuid4()
    with patch("app.services.cloudinary_service.settings") as mock_settings:
        mock_settings.validate_cloudinary_configuration.return_value = None
        mock_settings.CLOUDINARY_CLOUD_NAME = "demo-cloud"
        mock_settings.CLOUDINARY_API_KEY = "9988776655"
        mock_settings.CLOUDINARY_API_SECRET = "top-secret-key"

        sig_data = generate_upload_signature(uid, "image/png")
        assert sig_data["cloud_name"] == "demo-cloud"
        assert sig_data["api_key"] == "9988776655"
        assert sig_data["folder"] == f"universes/{uid}/media"
        assert sig_data["expected_full_public_id"].startswith(f"universes/{uid}/media/")
        assert "signature" in sig_data
        assert len(sig_data["signature"]) == 40
        assert "api_secret" not in sig_data
        assert "top-secret-key" not in str(sig_data)


def test_unsupported_mime_type_rejection():
    """Verify unsupported MIME types are strictly rejected."""
    uid = uuid.uuid4()
    for bad_mime in ["video/mp4", "application/pdf", "text/html", "image/gif", "image/bmp"]:
        with pytest.raises(ValueError) as exc:
            generate_upload_signature(uid, bad_mime)
        assert "Unsupported media type" in str(exc.value)


def test_cross_universe_resource_access_rejection():
    """Verify that a resource from universe A cannot be claimed by universe B."""
    universe_a = uuid.uuid4()
    universe_b = uuid.uuid4()
    foreign_public_id = f"universes/{universe_a}/media/img123_1700000000"

    with pytest.raises(PermissionError) as exc:
        validate_and_get_resource(universe_b, foreign_public_id)
    assert "Cross-universe access denied" in str(exc.value)


@patch("cloudinary.api.resource")
def test_resource_validation_success_and_failures(mock_resource):
    """Verify Cloudinary resource metadata validation for type, format, and reachable asset."""
    uid = uuid.uuid4()
    valid_pid = f"universes/{uid}/media/test_1700000000"

    with patch("app.services.cloudinary_service.settings") as mock_settings:
        mock_settings.validate_cloudinary_configuration.return_value = None
        mock_settings.CLOUDINARY_CLOUD_NAME = "demo-cloud"
        mock_settings.CLOUDINARY_API_KEY = "9988776655"
        mock_settings.CLOUDINARY_API_SECRET = "top-secret-key"

        # 1. Successful validation
        mock_resource.return_value = {
            "public_id": valid_pid,
            "resource_type": "image",
            "format": "webp",
            "bytes": 204800,
            "width": 1200,
            "height": 800,
            "secure_url": f"https://res.cloudinary.com/demo-cloud/image/upload/v1/{valid_pid}.webp",
            "created_at": "2026-11-15T12:00:00Z",
        }
        result = validate_and_get_resource(uid, valid_pid)
        assert result["cloudinary_public_id"] == valid_pid
        assert result["format"] == "webp"
        assert result["width"] == 1200

        # 2. Rejection of non-image resource
        mock_resource.return_value = {
            "public_id": valid_pid,
            "resource_type": "video",
            "format": "mp4",
            "secure_url": "https://res.cloudinary.com/demo-cloud/video/upload/v1/test.mp4",
        }
        with pytest.raises(ValueError) as exc_type:
            validate_and_get_resource(uid, valid_pid)
        assert "Invalid resource type 'video'" in str(exc_type.value)

        # 3. Rejection of unpermitted image format
        mock_resource.return_value = {
            "public_id": valid_pid,
            "resource_type": "image",
            "format": "gif",
            "secure_url": "https://res.cloudinary.com/demo-cloud/image/upload/v1/test.gif",
        }
        with pytest.raises(ValueError) as exc_fmt:
            validate_and_get_resource(uid, valid_pid)
        assert "Invalid resource format 'gif'" in str(exc_fmt.value)

        # 4. Cloudinary unreachable / 404
        mock_resource.side_effect = Exception("Resource not found")
        with pytest.raises(ValueError) as exc_missing:
            validate_and_get_resource(uid, valid_pid)
        assert "not found or unreachable" in str(exc_missing.value)


@pytest.mark.asyncio
async def test_media_endpoints_authorization_and_lifecycle():
    """Verify end-to-end media signature and verification endpoints with edit token security."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()
        payload = {
            "recipient_name": f"Test-Media-{unique_id}",
            "birthday_date": birthday_time,
            "personal_message": "Media upload test universe",
            "theme": "celestial-blush",
        }

        # 1. Create test universe
        create_resp = await client.post("/api/v1/universes", json=payload)
        assert create_resp.status_code == 201
        created = create_resp.json()
        slug = created["public_slug"]
        token = created["edit_token"]

        try:
            # 2. Unauthorized signature request (missing header -> 401)
            unauth_sig = await client.post(
                f"/api/v1/universes/{slug}/media/signature",
                json={"mime_type": "image/jpeg"},
            )
            assert unauth_sig.status_code == 401

            # 3. Invalid token signature request (bad header -> 403)
            bad_token_sig = await client.post(
                f"/api/v1/universes/{slug}/media/signature",
                headers={"X-Edit-Token": "invalid_fake_token_123"},
                json={"mime_type": "image/jpeg"},
            )
            assert bad_token_sig.status_code == 403

            # 4. Unsupported MIME type (422)
            bad_mime_sig = await client.post(
                f"/api/v1/universes/{slug}/media/signature",
                headers={"X-Edit-Token": token},
                json={"mime_type": "application/pdf"},
            )
            assert bad_mime_sig.status_code == 422

            # 5. Valid signature generation (200)
            valid_sig = await client.post(
                f"/api/v1/universes/{slug}/media/signature",
                headers={"X-Edit-Token": token},
                json={"mime_type": "image/jpeg"},
            )
            assert valid_sig.status_code == 200
            sig_data = valid_sig.json()
            assert "signature" in sig_data
            assert "public_id" in sig_data
            assert "folder" in sig_data
            assert "api_secret" not in sig_data
            public_id = sig_data["public_id"]

            # 6. Unauthorized verify request (missing token -> 401)
            unauth_verify = await client.post(
                f"/api/v1/universes/{slug}/media/verify",
                json={"public_id": public_id},
            )
            assert unauth_verify.status_code == 401

            # 7. Cross-universe verify attempt (403)
            foreign_pid = f"universes/{uuid.uuid4()}/media/foreign_123"
            foreign_verify = await client.post(
                f"/api/v1/universes/{slug}/media/verify",
                headers={"X-Edit-Token": token},
                json={"public_id": foreign_pid},
            )
            assert foreign_verify.status_code == 403

            # 8. Successful verify and database registration with mocked Cloudinary response
            mock_asset_metadata = {
                "public_id": public_id,
                "resource_type": "image",
                "format": "jpg",
                "bytes": 524288,
                "width": 1920,
                "height": 1080,
                "secure_url": f"https://res.cloudinary.com/test-cloud/image/upload/{public_id}.jpg",
                "created_at": "2026-11-15T14:00:00Z",
            }

            with patch("cloudinary.api.resource", return_value=mock_asset_metadata):
                verify_resp = await client.post(
                    f"/api/v1/universes/{slug}/media/verify",
                    headers={"X-Edit-Token": token},
                    json={
                        "public_id": public_id,
                        "caption": "First starlight memory",
                        "display_order": 1,
                    },
                )
                assert verify_resp.status_code == 201
                media_record = verify_resp.json()
                assert media_record["cloudinary_public_id"] == public_id
                assert media_record["caption"] == "First starlight memory"
                assert media_record["format"] == "jpg"
                assert media_record["width"] == 1920
                assert media_record["height"] == 1080
                assert media_record["display_order"] == 1

            # 9. Public retrieval of universe media gallery (200, no token required)
            gallery_resp = await client.get(f"/api/v1/universes/{slug}/media")
            assert gallery_resp.status_code == 200
            gallery = gallery_resp.json()
            assert len(gallery) >= 1
            assert gallery[0]["cloudinary_public_id"] == public_id
            assert gallery[0]["caption"] == "First starlight memory"

            # 10. Token regeneration and verification that old token is rejected on media endpoints
            regen_resp = await client.post(
                f"/api/v1/universes/{slug}/regenerate-token",
                headers={"X-Edit-Token": token},
            )
            assert regen_resp.status_code == 200
            new_token = regen_resp.json()["new_edit_token"]

            old_token_sig = await client.post(
                f"/api/v1/universes/{slug}/media/signature",
                headers={"X-Edit-Token": token},
                json={"mime_type": "image/webp"},
            )
            assert old_token_sig.status_code == 403

            new_token_sig = await client.post(
                f"/api/v1/universes/{slug}/media/signature",
                headers={"X-Edit-Token": new_token},
                json={"mime_type": "image/webp"},
            )
            assert new_token_sig.status_code == 200

        finally:
            # Guaranteed cleanup
            active_t = new_token if "new_token" in locals() else token
            try:
                await client.delete(
                    f"/api/v1/universes/{slug}",
                    headers={"X-Edit-Token": active_t},
                )
            except Exception:
                pass


@pytest.mark.asyncio
async def test_media_management_crud_and_reorder():
    """Verify photo caption editing, display reordering, and item deletion with auth checks."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Create a test universe
        tag = secrets.token_hex(4)
        create_payload = {
            "recipient_name": f"Media Mgmt {tag}",
            "birthday_date": (datetime.now(timezone.utc) + timedelta(days=20)).isoformat(),
            "personal_message": "Testing media management operations.",
            "theme": "celestial-blush",
        }
        res = await client.post("/api/v1/universes", json=create_payload)
        assert res.status_code == 201
        data = res.json()
        slug = data["public_slug"]
        token = data["edit_token"]
        u_id = data["id"]

        try:
            # 2. Add two verified media items via mock
            mock_res_1 = {
                "cloudinary_public_id": f"universes/{u_id}/media/photo_1_{tag}",
                "secure_url": f"https://res.cloudinary.com/demo/image/upload/v1/universes/{u_id}/media/photo_1_{tag}.jpg",
                "resource_type": "image",
                "format": "jpg",
                "bytes": 50000,
                "width": 800,
                "height": 600,
            }
            mock_res_2 = {
                "cloudinary_public_id": f"universes/{u_id}/media/photo_2_{tag}",
                "secure_url": f"https://res.cloudinary.com/demo/image/upload/v1/universes/{u_id}/media/photo_2_{tag}.png",
                "resource_type": "image",
                "format": "png",
                "bytes": 60000,
                "width": 1024,
                "height": 768,
            }

            with patch("app.api.v1.universes.validate_and_get_resource") as mock_val:
                mock_val.return_value = mock_res_1
                v1 = await client.post(
                    f"/api/v1/universes/{slug}/media/verify",
                    headers={"X-Edit-Token": token},
                    json={"public_id": mock_res_1["cloudinary_public_id"], "caption": "Memory One", "display_order": 0},
                )
                assert v1.status_code == 201
                media_1 = v1.json()

                mock_val.return_value = mock_res_2
                v2 = await client.post(
                    f"/api/v1/universes/{slug}/media/verify",
                    headers={"X-Edit-Token": token},
                    json={"public_id": mock_res_2["cloudinary_public_id"], "caption": "Memory Two", "display_order": 1},
                )
                assert v2.status_code == 201
                media_2 = v2.json()

            media_1_id = media_1["id"]
            media_2_id = media_2["id"]

            # 3. Test PATCH individual media (caption and display_order)
            # Unauthorized without token
            patch_no_token = await client.patch(
                f"/api/v1/universes/{slug}/media/{media_1_id}",
                json={"caption": "Updated Memory One", "display_order": 10},
            )
            assert patch_no_token.status_code == 401

            # Forbidden with wrong token
            patch_bad_token = await client.patch(
                f"/api/v1/universes/{slug}/media/{media_1_id}",
                headers={"X-Edit-Token": "invalid-token-here"},
                json={"caption": "Updated Memory One", "display_order": 10},
            )
            assert patch_bad_token.status_code == 403

            # Success with valid token
            patch_ok = await client.patch(
                f"/api/v1/universes/{slug}/media/{media_1_id}",
                headers={"X-Edit-Token": token},
                json={"caption": "Updated Memory One", "display_order": 10},
            )
            assert patch_ok.status_code == 200
            assert patch_ok.json()["caption"] == "Updated Memory One"
            assert patch_ok.json()["display_order"] == 10

            # 4. Test PATCH batch reorder
            reorder_resp = await client.patch(
                f"/api/v1/universes/{slug}/media/reorder",
                headers={"X-Edit-Token": token},
                json={
                    "items": [
                        {"id": media_2_id, "display_order": 0},
                        {"id": media_1_id, "display_order": 1},
                    ]
                },
            )
            assert reorder_resp.status_code == 200
            reordered_list = reorder_resp.json()
            assert len(reordered_list) == 2
            assert reordered_list[0]["id"] == media_2_id
            assert reordered_list[1]["id"] == media_1_id

            # 5. Test DELETE media item
            with patch("app.crud.universe.delete_cloudinary_resource") as mock_destroy:
                mock_destroy.return_value = True

                # Unauthorized without token
                del_no_token = await client.delete(f"/api/v1/universes/{slug}/media/{media_1_id}")
                assert del_no_token.status_code == 401

                # Successful deletion
                del_ok = await client.delete(
                    f"/api/v1/universes/{slug}/media/{media_1_id}",
                    headers={"X-Edit-Token": token},
                )
                assert del_ok.status_code == 200
                assert del_ok.json()["status"] == "deleted"
                mock_destroy.assert_called_once()

            # 6. Verify gallery now only contains media_2
            gallery_res = await client.get(f"/api/v1/universes/{slug}/media")
            assert gallery_res.status_code == 200
            remaining = gallery_res.json()
            assert len(remaining) == 1
            assert remaining[0]["id"] == media_2_id

            # 7. Nonexistent media deletion -> 404
            random_media_uuid = str(uuid.uuid4())
            del_404 = await client.delete(
                f"/api/v1/universes/{slug}/media/{random_media_uuid}",
                headers={"X-Edit-Token": token},
            )
            assert del_404.status_code == 404

        finally:
            try:
                await client.delete(
                    f"/api/v1/universes/{slug}",
                    headers={"X-Edit-Token": token},
                )
            except Exception:
                pass

