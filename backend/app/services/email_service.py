"""Automated birthday email delivery adapter (Resend / Brevo / SMTP / safe mock).

Zero paid SDK dependencies: uses httpx for Resend/Brevo REST APIs and Python
stdlib smtplib for optional SMTP (e.g. Gmail App Password). When no provider
credentials are set, operates safely in mock mode without exposing addresses.
"""

from __future__ import annotations

import asyncio
import calendar
import html
import logging
import smtplib
import uuid
from datetime import date, datetime, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional, Tuple

import httpx

from app.config import settings

logger = logging.getLogger("uvicorn.error")


def get_active_email_provider() -> str:
    """Return active email provider id without leaking credentials."""
    if settings.RESEND_API_KEY and settings.RESEND_API_KEY.strip() and settings.EMAIL_FROM:
        return "resend"
    if settings.BREVO_API_KEY and settings.BREVO_API_KEY.strip() and settings.EMAIL_FROM:
        return "brevo"
    if settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD and settings.EMAIL_FROM:
        return "smtp"
    return "mock"


def mask_email(email: str) -> str:
    """Mask an email address for creator UI display (e.g. k***s@gmail.com)."""
    raw = (email or "").strip()
    if "@" not in raw:
        return "***"
    local, domain = raw.split("@", 1)
    if len(local) <= 1:
        masked_local = "*"
    elif len(local) == 2:
        masked_local = f"{local[0]}*"
    else:
        masked_local = f"{local[0]}***{local[-1]}"
    return f"{masked_local}@{domain}"


def _resolve_celebration_date(birthday_date: date, year: int) -> date:
    """Match frontend leap-year rule: Feb 29 celebrates on Mar 1 in non-leap years."""
    if birthday_date.month == 2 and birthday_date.day == 29 and not calendar.isleap(year):
        return date(year, 3, 1)
    return date(year, birthday_date.month, birthday_date.day)


def compute_next_birthday_send_utc(
    birthday_date: date,
    tz_name: str,
    send_time_local: str = "00:00",
    now_utc: Optional[datetime] = None,
) -> datetime:
    """Compute the next upcoming UTC send instant in recipient_timezone."""
    from zoneinfo import ZoneInfo

    now = now_utc or datetime.now(timezone.utc)
    try:
        tz = ZoneInfo(tz_name or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")

    parts = (send_time_local or "00:00").strip().split(":")
    hour = max(0, min(23, int(parts[0])))
    minute = max(0, min(59, int(parts[1]) if len(parts) > 1 else 0))

    now_local = now.astimezone(tz)
    candidate_date = _resolve_celebration_date(birthday_date, now_local.year)
    candidate_local = datetime(
        candidate_date.year,
        candidate_date.month,
        candidate_date.day,
        hour,
        minute,
        0,
        tzinfo=tz,
    )

    if candidate_local <= now_local:
        next_date = _resolve_celebration_date(birthday_date, now_local.year + 1)
        candidate_local = datetime(
            next_date.year,
            next_date.month,
            next_date.day,
            hour,
            minute,
            0,
            tzinfo=tz,
        )

    return candidate_local.astimezone(timezone.utc)


def build_universe_public_url(slug: str) -> str:
    """Construct the recipient's public universe link."""
    base = (settings.PUBLIC_FRONTEND_URL or "http://localhost:5173").rstrip("/")
    return f"{base}/birthday/{slug}"


def build_birthday_email_content(
    recipient_name: str,
    sender_name: Optional[str],
    public_url: str,
    custom_message: Optional[str] = None,
    is_test: bool = False,
) -> Tuple[str, str, str]:
    """Build (subject, plain_text, html_body) for a celestial birthday surprise email."""
    safe_recipient = (recipient_name or "Friend").strip()
    safe_sender = (sender_name or "").strip()
    subject_prefix = "[TEST] " if is_test else ""
    subject = f"{subject_prefix}Happy Birthday, {safe_recipient}! A little universe awaits you"

    note = (custom_message or "").strip()
    if not note:
        if safe_sender:
            note = (
                f"{safe_sender} created a private little birthday universe just for you — "
                "complete with memories, music, and a sealed letter waiting to be opened."
            )
        else:
            note = (
                "Someone special created a private little birthday universe just for you — "
                "complete with memories, music, and a sealed letter waiting to be opened."
            )

    plain_lines = [
        f"Happy Birthday, {safe_recipient}!",
        "",
        note,
        "",
        f"Open your birthday universe: {public_url}",
    ]
    if safe_sender:
        plain_lines.extend(["", f"With love, {safe_sender}"])
    plain_text = "\n".join(plain_lines)

    esc_recipient = html.escape(safe_recipient)
    esc_note = html.escape(note).replace("\n", "<br/>")
    esc_url = html.escape(public_url, quote=True)
    esc_sender = html.escape(safe_sender)
    sender_block = (
        f'<p style="margin:24px 0 0;color:#9d174d;font-size:15px;font-style:italic;">With love, {esc_sender}</p>'
        if safe_sender
        else ""
    )

    html_body = (
        '<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#fdf2f8;'
        'font-family:Georgia,serif;color:#4a2835;">'
        '<div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:24px;'
        'padding:36px 32px;border:1px solid #fbcfe8;text-align:center;'
        'box-shadow:0 16px 40px rgba(224,122,153,0.16);">'
        '<p style="margin:0 0 8px;font-family:system-ui,sans-serif;font-size:11px;'
        'letter-spacing:0.18em;text-transform:uppercase;color:#be185d;font-weight:700;">'
        'A Little Universe</p>'
        f'<h1 style="margin:0 0 18px;font-size:30px;font-weight:400;color:#4a2835;">'
        f'Happy Birthday, <span style="font-style:italic;color:#db2777;">{esc_recipient}</span></h1>'
        f'<p style="margin:0 0 28px;font-family:system-ui,sans-serif;font-size:15px;'
        f'line-height:1.65;color:#6b4453;">{esc_note}</p>'
        f'<a href="{esc_url}" style="display:inline-block;padding:14px 32px;'
        'border-radius:999px;background:linear-gradient(90deg,#ec4899,#f43f5e,#a855f7);'
        'color:#ffffff;text-decoration:none;font-family:system-ui,sans-serif;'
        'font-size:15px;font-weight:600;">Open Your Birthday Universe</a>'
        f'{sender_block}'
        '<p style="margin:28px 0 0;font-family:system-ui,sans-serif;font-size:11px;color:#9ca3af;">'
        'Tip: Tap &ldquo;Enter Universe&rdquo; to launch Cupid&rsquo;s arrow and start the music.'
        '</p></div></body></html>'
    )
    return subject, plain_text, html_body


def _send_via_smtp_sync(
    to_email: str,
    subject: str,
    plain_text: str,
    html_body: str,
) -> str:
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM}>"
    msg["To"] = to_email
    msg.attach(MIMEText(plain_text, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as server:
        server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.sendmail(settings.EMAIL_FROM, [to_email], msg.as_string())

    return f"smtp-{uuid.uuid4().hex[:12]}"


async def send_birthday_email(
    to_email: str,
    recipient_name: str,
    sender_name: Optional[str],
    public_url: str,
    custom_message: Optional[str] = None,
    is_test: bool = False,
) -> Tuple[str, str]:
    """Send a birthday surprise email via configured free-tier provider.

    Returns (provider_name, provider_message_id).
    """
    provider = get_active_email_provider()
    subject, plain_text, html_body = build_birthday_email_content(
        recipient_name=recipient_name,
        sender_name=sender_name,
        public_url=public_url,
        custom_message=custom_message,
        is_test=is_test,
    )

    if provider == "mock":
        mock_id = f"mock-{uuid.uuid4().hex[:12]}"
        logger.info(
            "Mock email delivery (no EMAIL provider configured) to %s [id=%s, test=%s]",
            mask_email(to_email),
            mock_id,
            is_test,
        )
        return "mock", mock_id

    if provider == "resend":
        resend_key = (settings.RESEND_API_KEY or "").strip()
        email_from = (settings.EMAIL_FROM or "").strip()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {resend_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": f"{settings.EMAIL_FROM_NAME} <{email_from}>",
                    "to": [to_email],
                    "subject": subject,
                    "text": plain_text,
                    "html": html_body,
                },
            )
            if resp.status_code >= 400:
                detail = ""
                try:
                    err_body = resp.json()
                    detail = str(err_body.get("message") or "").strip()[:200]
                except Exception:
                    detail = ""
                raise RuntimeError(
                    f"Resend rejected email ({resp.status_code}){': ' + detail if detail else '.'}"
                )
            data = resp.json()
            return "resend", str(data.get("id") or f"resend-{uuid.uuid4().hex[:10]}")

    if provider == "brevo":
        brevo_key = (settings.BREVO_API_KEY or "").strip().strip('"').strip("'")
        email_from = (settings.EMAIL_FROM or "").strip()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={
                    "api-key": brevo_key,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                json={
                    "sender": {"name": settings.EMAIL_FROM_NAME, "email": email_from},
                    "to": [{"email": to_email, "name": recipient_name}],
                    "subject": subject,
                    "textContent": plain_text,
                    "htmlContent": html_body,
                },
            )
            if resp.status_code >= 400:
                detail = ""
                try:
                    err_body = resp.json()
                    detail = str(err_body.get("message") or "").strip()[:220]
                except Exception:
                    detail = ""
                if resp.status_code == 401 and "ip" in detail.lower():
                    raise RuntimeError(
                        f"Brevo blocked Render's IP (401): {detail} — Open Brevo -> Settings -> Security -> Authorised IPs and turn off IP blocking."
                    )
                if resp.status_code == 401:
                    raise RuntimeError(
                        f"Brevo rejected BREVO_API_KEY (401){': ' + detail if detail else '.'}"
                    )
                if resp.status_code == 403:
                    raise RuntimeError(
                        f"Brevo blocked sending (403){': ' + detail if detail else '. Check phone verification or Authorised IPs in Brevo.'}"
                    )
                raise RuntimeError(
                    f"Brevo rejected email ({resp.status_code}){': ' + detail if detail else '.'}"
                )
            data = resp.json()
            return "brevo", str(data.get("messageId") or f"brevo-{uuid.uuid4().hex[:10]}")

    # SMTP fallback
    msg_id = await asyncio.to_thread(
        _send_via_smtp_sync, to_email, subject, plain_text, html_body
    )
    return "smtp", msg_id
