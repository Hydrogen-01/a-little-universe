"""create_scheduled_deliveries_table

Revision ID: e9b2d4f1a8c3
Revises: d4a9e7c2b1f0
Create Date: 2026-12-30 10:58:00.000000

Creates the isolated scheduled_deliveries table for creator-configured
automated birthday email forwarding.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from app.models.universe import GUID


# revision identifiers, used by Alembic.
revision: str = "e9b2d4f1a8c3"
down_revision: Union[str, Sequence[str], None] = "d4a9e7c2b1f0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create scheduled_deliveries table idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if "scheduled_deliveries" not in existing_tables:
        op.create_table(
            "scheduled_deliveries",
            sa.Column("id", GUID(), nullable=False),
            sa.Column("universe_id", GUID(), nullable=False),
            sa.Column("channel", sa.String(length=20), server_default="email", nullable=False),
            sa.Column("destination", sa.String(length=320), nullable=False),
            sa.Column("recipient_label", sa.String(length=100), nullable=True),
            sa.Column("custom_message", sa.Text(), nullable=True),
            sa.Column("send_time_local", sa.String(length=5), server_default="00:00", nullable=False),
            sa.Column("send_at_utc", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status", sa.String(length=20), server_default="pending", nullable=False),
            sa.Column("attempt_count", sa.Integer(), server_default="0", nullable=False),
            sa.Column("provider", sa.String(length=30), nullable=True),
            sa.Column("provider_message_id", sa.String(length=255), nullable=True),
            sa.Column("last_error", sa.String(length=500), nullable=True),
            sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("idempotency_key", sa.String(length=160), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                server_default=sa.text("CURRENT_TIMESTAMP"),
                nullable=False,
            ),
            sa.Column(
                "updated_at",
                sa.DateTime(timezone=True),
                server_default=sa.text("CURRENT_TIMESTAMP"),
                nullable=False,
            ),
            sa.ForeignKeyConstraint(["universe_id"], ["universes.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("idempotency_key"),
        )
        op.create_index(op.f("ix_scheduled_deliveries_universe_id"), "scheduled_deliveries", ["universe_id"])
        op.create_index(op.f("ix_scheduled_deliveries_send_at_utc"), "scheduled_deliveries", ["send_at_utc"])
        op.create_index(op.f("ix_scheduled_deliveries_status"), "scheduled_deliveries", ["status"])
        op.create_index(op.f("ix_scheduled_deliveries_idempotency_key"), "scheduled_deliveries", ["idempotency_key"], unique=True)
        op.create_index("ix_scheduled_deliveries_due", "scheduled_deliveries", ["status", "send_at_utc"])


def downgrade() -> None:
    """Drop scheduled_deliveries table."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if "scheduled_deliveries" in existing_tables:
        op.drop_index("ix_scheduled_deliveries_due", table_name="scheduled_deliveries")
        op.drop_index(op.f("ix_scheduled_deliveries_idempotency_key"), table_name="scheduled_deliveries")
        op.drop_index(op.f("ix_scheduled_deliveries_status"), table_name="scheduled_deliveries")
        op.drop_index(op.f("ix_scheduled_deliveries_send_at_utc"), table_name="scheduled_deliveries")
        op.drop_index(op.f("ix_scheduled_deliveries_universe_id"), table_name="scheduled_deliveries")
        op.drop_table("scheduled_deliveries")
