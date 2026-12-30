"""FastAPI router for private scheduled birthday email deliveries & cron runner."""

from __future__ import annotations

import hmac
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Path, status
from sqlalchemy import and_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.universes import extract_token
from app.config import settings
from app.crud.universe import get_universe_by_slug, verify_edit_token
from app.database import get_db
from app.models.delivery import ScheduledDelivery
from app.models.universe import Universe
from app.schemas.delivery import (
    DeliveryCronRunResponse,
    DeliveryTestSendResponse,
    ScheduledDeliveryCreateRequest,
    ScheduledDeliveryListResponse,
    ScheduledDeliveryResponse,
)
from app.services.email_service import (
    build_universe_public_url,
    compute_next_birthday_send_utc,
    get_active_email_provider,
    mask_email,
    send_birthday_email,
)

logger = logging.getLogger("uvicorn.error")

router = APIRouter(tags=["deliveries"])

MAX_ACTIVE_DELIVERIES_PER_UNIVERSE = 3
MAX_DELIVERY_ATTEMPTS = 3


async def _verify_creator_access(db: AsyncSession, slug: str, raw_token: Optional[str]) -> Universe:
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Secret editing token is required. Pass via 'X-Edit-Token' header.",
        )
    if not await verify_edit_token(db, universe.id, raw_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or revoked secret editing token.",
        )
    return universe


def _serialize_delivery(row: ScheduledDelivery) -> ScheduledDeliveryResponse:
    return ScheduledDeliveryResponse(
        id=row.id,
        channel=row.channel,
        masked_destination=mask_email(row.destination),
        recipient_label=row.recipient_label,
        custom_message=row.custom_message,
        send_time_local=row.send_time_local,
        send_at_utc=row.send_at_utc,
        status=row.status,
        attempt_count=row.attempt_count,
        provider=row.provider,
        last_error=row.last_error,
        sent_at=row.sent_at,
        created_at=row.created_at,
    )


@router.get(
    "/universes/{slug}/creator/deliveries",
    response_model=ScheduledDeliveryListResponse,
    summary="List scheduled birthday email deliveries",
)
async def list_scheduled_deliveries(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)
    res = await db.execute(
        select(ScheduledDelivery)
        .where(ScheduledDelivery.universe_id == universe.id)
        .order_by(ScheduledDelivery.send_at_utc.asc(), ScheduledDelivery.created_at.desc())
    )
    rows = list(res.scalars().all())
    provider = get_active_email_provider()
    return ScheduledDeliveryListResponse(
        items=[_serialize_delivery(r) for r in rows],
        active_provider=provider,
        is_live_provider=provider != "mock",
        recipient_timezone=universe.recipient_timezone or "Asia/Kolkata",
        birthday_date=universe.birthday_date.isoformat(),
        max_active_deliveries=MAX_ACTIVE_DELIVERIES_PER_UNIVERSE,
    )


@router.post(
    "/universes/{slug}/creator/deliveries",
    response_model=ScheduledDeliveryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Schedule an automated birthday email",
)
async def create_scheduled_delivery(
    payload: ScheduledDeliveryCreateRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)

    # Cap active pending deliveries per universe (anti-spam safeguard)
    active_res = await db.execute(
        select(ScheduledDelivery).where(
            and_(
                ScheduledDelivery.universe_id == universe.id,
                ScheduledDelivery.status.in_(["pending", "sending"]),
            )
        )
    )
    active_rows = list(active_res.scalars().all())
    if len(active_rows) >= MAX_ACTIVE_DELIVERIES_PER_UNIVERSE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum of {MAX_ACTIVE_DELIVERIES_PER_UNIVERSE} active scheduled emails allowed per universe.",
        )

    send_at_utc = compute_next_birthday_send_utc(
        birthday_date=universe.birthday_date,
        tz_name=universe.recipient_timezone or "Asia/Kolkata",
        send_time_local=payload.send_time_local,
    )
    idempotency_key = f"{universe.id}:email:{payload.destination}:{send_at_utc.strftime('%Y%m%d%H%M')}"

    row = ScheduledDelivery(
        universe_id=universe.id,
        channel="email",
        destination=payload.destination,
        recipient_label=(payload.recipient_label or universe.recipient_name or "").strip()[:100] or None,
        custom_message=(payload.custom_message or "").strip()[:1500] or None,
        send_time_local=payload.send_time_local,
        send_at_utc=send_at_utc,
        status="pending",
        attempt_count=0,
        idempotency_key=idempotency_key,
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An email is already scheduled for this address at that birthday time.",
        )

    await db.refresh(row)
    return _serialize_delivery(row)


@router.delete(
    "/universes/{slug}/creator/deliveries/{delivery_id}",
    summary="Cancel and delete a scheduled delivery",
)
async def delete_scheduled_delivery(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    delivery_id: uuid.UUID = Path(...),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)
    res = await db.execute(
        select(ScheduledDelivery).where(
            and_(
                ScheduledDelivery.id == delivery_id,
                ScheduledDelivery.universe_id == universe.id,
            )
        )
    )
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scheduled delivery not found.")

    await db.delete(row)
    await db.commit()
    return {"status": "deleted", "delivery_id": str(delivery_id)}


@router.post(
    "/universes/{slug}/creator/deliveries/{delivery_id}/test-send",
    response_model=DeliveryTestSendResponse,
    summary="Send a one-time preview email for a scheduled delivery",
)
async def test_send_scheduled_delivery(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    delivery_id: uuid.UUID = Path(...),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)
    res = await db.execute(
        select(ScheduledDelivery).where(
            and_(
                ScheduledDelivery.id == delivery_id,
                ScheduledDelivery.universe_id == universe.id,
            )
        )
    )
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scheduled delivery not found.")

    try:
        provider, msg_id = await send_birthday_email(
            to_email=row.destination,
            recipient_name=row.recipient_label or universe.recipient_name,
            sender_name=universe.sender_name,
            public_url=build_universe_public_url(universe.public_slug),
            custom_message=row.custom_message,
            is_test=True,
        )
    except Exception as exc:
        safe_msg = str(exc).strip()[:260]
        # Never accidentally reflect any configured secret key back to clients
        for secret in (settings.BREVO_API_KEY, settings.RESEND_API_KEY, settings.SMTP_PASSWORD):
            if secret and secret in safe_msg:
                safe_msg = "Email provider rejected the request. Check your API key in Render Environment."
                break
        logger.warning("Test email failed for delivery %s: %s", delivery_id, safe_msg)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=safe_msg or "Email delivery test failed. Check your email provider settings.",
        )

    return DeliveryTestSendResponse(
        status="sent",
        provider=provider,
        masked_destination=mask_email(row.destination),
        message_id=msg_id,
    )


@router.post(
    "/internal/deliveries/run",
    response_model=DeliveryCronRunResponse,
    summary="Dispatch due scheduled birthday emails (cron endpoint)",
)
async def run_due_deliveries(
    x_cron_secret: Optional[str] = Header(None, alias="X-Cron-Secret"),
    db: AsyncSession = Depends(get_db),
):
    expected_secret = (settings.CRON_SECRET or "").strip()
    if not expected_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CRON_SECRET is not configured on this server.",
        )
    if not x_cron_secret or not hmac.compare_digest(x_cron_secret.strip(), expected_secret):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized cron invocation.")

    now = datetime.now(timezone.utc)
    res = await db.execute(
        select(ScheduledDelivery)
        .where(
            and_(
                ScheduledDelivery.status == "pending",
                ScheduledDelivery.send_at_utc <= now,
                ScheduledDelivery.attempt_count < MAX_DELIVERY_ATTEMPTS,
            )
        )
        .order_by(ScheduledDelivery.send_at_utc.asc())
        .limit(25)
    )
    due_rows = list(res.scalars().all())
    provider_name = get_active_email_provider()

    sent_count = 0
    failed_count = 0
    skipped_count = 0

    for row in due_rows:
        # Verify parent universe still exists
        u_res = await db.execute(select(Universe).where(Universe.id == row.universe_id))
        universe = u_res.scalar_one_or_none()
        if not universe:
            row.status = "cancelled"
            row.last_error = "Parent universe no longer exists."
            skipped_count += 1
            await db.commit()
            continue

        # Claim row before sending to prevent duplicate sends across concurrent cron runs
        row.status = "sending"
        row.attempt_count += 1
        await db.commit()

        try:
            used_provider, msg_id = await send_birthday_email(
                to_email=row.destination,
                recipient_name=row.recipient_label or universe.recipient_name,
                sender_name=universe.sender_name,
                public_url=build_universe_public_url(universe.public_slug),
                custom_message=row.custom_message,
                is_test=False,
            )
            row.status = "sent"
            row.provider = used_provider
            row.provider_message_id = msg_id
            row.last_error = None
            row.sent_at = datetime.now(timezone.utc)
            sent_count += 1
        except Exception as exc:
            sanitized = str(exc)[:300]
            logger.warning("Scheduled delivery %s attempt %s failed: %s", row.id, row.attempt_count, sanitized)
            row.last_error = sanitized
            if row.attempt_count >= MAX_DELIVERY_ATTEMPTS:
                row.status = "failed"
                failed_count += 1
            else:
                row.status = "pending"
        await db.commit()

    return DeliveryCronRunResponse(
        processed=len(due_rows),
        sent=sent_count,
        failed=failed_count,
        skipped=skipped_count,
        provider=provider_name,
    )
