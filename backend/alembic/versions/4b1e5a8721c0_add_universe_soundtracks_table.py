"""add_universe_soundtracks_table

Revision ID: 4b1e5a8721c0
Revises: 3f6d1b95919e
Create Date: 2026-11-16 00:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '4b1e5a8721c0'
down_revision: Union[str, Sequence[str], None] = '3f6d1b95919e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create universe_soundtracks table and add duration column to universe_media idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()
    is_postgres = bind.dialect.name == "postgresql"

    # UUID type matching dialect
    guid_type = postgresql.UUID(as_uuid=True) if is_postgres else sa.CHAR(36)

    # 1. Add duration to universe_media if missing
    if 'universe_media' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universe_media')]
        if 'duration' not in existing_cols:
            op.add_column('universe_media', sa.Column('duration', sa.Float(), nullable=True))

    # 2. Create universe_soundtracks table if not exists
    if 'universe_soundtracks' not in existing_tables:
        op.create_table(
            'universe_soundtracks',
            sa.Column('id', guid_type, primary_key=True),
            sa.Column('universe_id', guid_type, sa.ForeignKey('universes.id', ondelete='CASCADE'), nullable=False),
            sa.Column('audio_source', sa.String(length=30), nullable=False, server_default='builtin'),
            sa.Column('builtin_track_id', sa.String(length=100), nullable=True),
            sa.Column('uploaded_media_id', guid_type, sa.ForeignKey('universe_media.id', ondelete='SET NULL'), nullable=True),
            sa.Column('title', sa.String(length=150), nullable=True),
            sa.Column('artist', sa.String(length=150), nullable=True),
            sa.Column('duration_seconds', sa.Float(), nullable=True),
            sa.Column('is_enabled', sa.Boolean(), nullable=False, server_default=sa.text('true') if is_postgres else sa.text('1')),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index(op.f('ix_universe_soundtracks_universe_id'), 'universe_soundtracks', ['universe_id'], unique=True)
        op.create_index(op.f('ix_universe_soundtracks_uploaded_media_id'), 'universe_soundtracks', ['uploaded_media_id'], unique=False)


def downgrade() -> None:
    """Drop universe_soundtracks table and remove duration column from universe_media."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'universe_soundtracks' in existing_tables:
        existing_indexes = [i['name'] for i in inspector.get_indexes('universe_soundtracks')]
        if 'ix_universe_soundtracks_uploaded_media_id' in existing_indexes:
            op.drop_index(op.f('ix_universe_soundtracks_uploaded_media_id'), table_name='universe_soundtracks')
        if 'ix_universe_soundtracks_universe_id' in existing_indexes:
            op.drop_index(op.f('ix_universe_soundtracks_universe_id'), table_name='universe_soundtracks')
        op.drop_table('universe_soundtracks')

    if 'universe_media' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universe_media')]
        if 'duration' in existing_cols:
            op.drop_column('universe_media', 'duration')
