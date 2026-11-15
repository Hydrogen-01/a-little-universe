"""add_cloudinary_fields_to_universe_media

Revision ID: 3f6d1b95919e
Revises: 8f2d0a8563e6
Create Date: 2026-11-15 20:05:53.932519

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3f6d1b95919e'
down_revision: Union[str, Sequence[str], None] = '8f2d0a8563e6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add Cloudinary media metadata columns to universe_media table idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'universe_media' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universe_media')]

        if 'cloudinary_public_id' not in existing_cols:
            op.add_column('universe_media', sa.Column('cloudinary_public_id', sa.String(length=255), nullable=True))
            op.create_index(op.f('ix_universe_media_cloudinary_public_id'), 'universe_media', ['cloudinary_public_id'], unique=False)

        if 'secure_url' not in existing_cols:
            op.add_column('universe_media', sa.Column('secure_url', sa.String(length=1024), nullable=True))

        if 'resource_type' not in existing_cols:
            op.add_column('universe_media', sa.Column('resource_type', sa.String(length=30), nullable=True))

        if 'format' not in existing_cols:
            op.add_column('universe_media', sa.Column('format', sa.String(length=20), nullable=True))

        if 'bytes' not in existing_cols:
            op.add_column('universe_media', sa.Column('bytes', sa.Integer(), nullable=True))

        if 'width' not in existing_cols:
            op.add_column('universe_media', sa.Column('width', sa.Integer(), nullable=True))

        if 'height' not in existing_cols:
            op.add_column('universe_media', sa.Column('height', sa.Integer(), nullable=True))


def downgrade() -> None:
    """Remove Cloudinary media metadata columns from universe_media table."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'universe_media' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universe_media')]
        existing_indexes = [i['name'] for i in inspector.get_indexes('universe_media')]

        if 'ix_universe_media_cloudinary_public_id' in existing_indexes:
            op.drop_index(op.f('ix_universe_media_cloudinary_public_id'), table_name='universe_media')

        for col_name in ['height', 'width', 'bytes', 'format', 'resource_type', 'secure_url', 'cloudinary_public_id']:
            if col_name in existing_cols:
                op.drop_column('universe_media', col_name)
