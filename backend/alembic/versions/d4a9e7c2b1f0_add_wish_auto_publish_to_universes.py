"""add_wish_auto_publish_to_universes

Revision ID: d4a9e7c2b1f0
Revises: c8f3e2d19b4a
Create Date: 2026-12-30 10:49:00.000000

Adds optional per-universe wish_auto_publish boolean (defaults to false so all
existing universes retain moderation-first behavior).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "d4a9e7c2b1f0"
down_revision: Union[str, Sequence[str], None] = "c8f3e2d19b4a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add wish_auto_publish column to universes idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col["name"] for col in inspector.get_columns("universes")]

    if "wish_auto_publish" not in columns:
        op.add_column(
            "universes",
            sa.Column(
                "wish_auto_publish",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("false"),
            ),
        )


def downgrade() -> None:
    """Remove wish_auto_publish column from universes."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col["name"] for col in inspector.get_columns("universes")]

    if "wish_auto_publish" in columns:
        op.drop_column("universes", "wish_auto_publish")
