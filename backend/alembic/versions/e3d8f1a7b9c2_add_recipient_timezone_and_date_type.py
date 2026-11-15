"""add_recipient_timezone_and_date_type

Revision ID: e3d8f1a7b9c2
Revises: 4b1e5a8721c0
Create Date: 2026-11-16 03:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e3d8f1a7b9c2'
down_revision: Union[str, Sequence[str], None] = '4b1e5a8721c0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add recipient_timezone column and convert birthday_date to SQL DATE idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()
    is_postgres = bind.dialect.name == "postgresql"

    if 'universes' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universes')]

        if is_postgres:
            # 1. Add recipient_timezone column if missing
            if 'recipient_timezone' not in existing_cols:
                op.add_column(
                    'universes',
                    sa.Column('recipient_timezone', sa.String(length=64), server_default='Asia/Kolkata', nullable=False)
                )

            # 2. Convert birthday_date to DATE using explicit UTC conversion
            op.execute("ALTER TABLE universes ALTER COLUMN birthday_date TYPE DATE USING (birthday_date AT TIME ZONE 'UTC')::date;")

            # 3. Ensure all existing records receive the documented 'Asia/Kolkata' timezone
            op.execute("UPDATE universes SET recipient_timezone = 'Asia/Kolkata' WHERE recipient_timezone IS NULL OR recipient_timezone = '';")
        else:
            # SQLite path: normalize birthday_date to YYYY-MM-DD and add recipient_timezone via batch operation
            op.execute("UPDATE universes SET birthday_date = substr(birthday_date, 1, 10) WHERE length(birthday_date) > 10;")
            with op.batch_alter_table('universes') as batch_op:
                if 'recipient_timezone' not in existing_cols:
                    batch_op.add_column(
                        sa.Column('recipient_timezone', sa.String(length=64), server_default='Asia/Kolkata', nullable=False)
                    )


def downgrade() -> None:
    """Restore birthday_date to DateTime(timezone=True) and drop recipient_timezone."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()
    is_postgres = bind.dialect.name == "postgresql"

    if 'universes' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universes')]

        if is_postgres:
            # 1. Revert birthday_date back to timestamptz at 00:00:00 UTC without changing calendar date
            op.execute("ALTER TABLE universes ALTER COLUMN birthday_date TYPE TIMESTAMP WITH TIME ZONE USING (birthday_date::text || ' 00:00:00+00')::timestamptz;")

            # 2. Drop recipient_timezone column
            if 'recipient_timezone' in existing_cols:
                op.drop_column('universes', 'recipient_timezone')
        else:
            # SQLite path: restore timestamp suffix and drop recipient_timezone via batch operation
            op.execute("UPDATE universes SET birthday_date = birthday_date || ' 00:00:00.000000' WHERE length(birthday_date) = 10;")
            with op.batch_alter_table('universes') as batch_op:
                if 'recipient_timezone' in existing_cols:
                    batch_op.drop_column('recipient_timezone')
