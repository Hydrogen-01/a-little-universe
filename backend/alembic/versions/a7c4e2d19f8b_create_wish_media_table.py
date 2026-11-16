"""create_wish_media_table

Revision ID: a7c4e2d19f8b
Revises: f5a1c8b92d04
Create Date: 2026-11-16 17:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from app.models.universe import GUID


# revision identifiers, used by Alembic.
revision: str = 'a7c4e2d19f8b'
down_revision: Union[str, Sequence[str], None] = 'f5a1c8b92d04'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create wish_media table idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'wish_media' not in existing_tables:
        op.create_table(
            'wish_media',
            sa.Column('id', GUID(), nullable=False),
            sa.Column('wish_id', GUID(), nullable=False),
            sa.Column('media_type', sa.String(length=20), nullable=False),
            sa.Column('url', sa.Text(), nullable=False),
            sa.Column('public_id', sa.String(length=255), nullable=False),
            sa.Column('duration_seconds', sa.Integer(), nullable=True),
            sa.Column('file_size_bytes', sa.Integer(), nullable=False),
            sa.Column('display_order', sa.Integer(), server_default='0', nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['wish_id'], ['birthday_wishes.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_wish_media_wish_id'), 'wish_media', ['wish_id'], unique=False)
        op.create_index(op.f('ix_wish_media_public_id'), 'wish_media', ['public_id'], unique=False)
        op.create_index('ix_wish_media_wish_order', 'wish_media', ['wish_id', 'display_order'], unique=False)


def downgrade() -> None:
    """Drop wish_media table and indexes."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'wish_media' in existing_tables:
        op.drop_index('ix_wish_media_wish_order', table_name='wish_media')
        op.drop_index(op.f('ix_wish_media_public_id'), table_name='wish_media')
        op.drop_index(op.f('ix_wish_media_wish_id'), table_name='wish_media')
        op.drop_table('wish_media')
