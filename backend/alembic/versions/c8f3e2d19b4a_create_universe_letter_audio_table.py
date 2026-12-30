"""create_universe_letter_audio_table

Revision ID: c8f3e2d19b4a
Revises: a7c4e2d19f8b
Create Date: 2026-11-27 17:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from app.models.universe import GUID


# revision identifiers, used by Alembic.
revision: str = 'c8f3e2d19b4a'
down_revision: Union[str, Sequence[str], None] = 'a7c4e2d19f8b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create universe_letter_audio table idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'universe_letter_audio' not in existing_tables:
        op.create_table(
            'universe_letter_audio',
            sa.Column('id', GUID(), nullable=False),
            sa.Column('universe_id', GUID(), nullable=False),
            sa.Column('voiceover_audio_url', sa.String(length=1024), nullable=True),
            sa.Column('voiceover_public_id', sa.String(length=255), nullable=True),
            sa.Column('voiceover_duration_seconds', sa.Float(), nullable=True),
            sa.Column('voiceover_file_size_bytes', sa.Integer(), nullable=True),
            sa.Column('voiceover_format', sa.String(length=20), nullable=True),
            sa.Column('is_voiceover_enabled', sa.Boolean(), server_default='true', nullable=False),
            sa.Column('ai_narration_url', sa.String(length=1024), nullable=True),
            sa.Column('ai_narration_public_id', sa.String(length=255), nullable=True),
            sa.Column('ai_voice_id', sa.String(length=100), nullable=True),
            sa.Column('ai_voice_provider', sa.String(length=50), nullable=True),
            sa.Column('ai_narration_text_hash', sa.String(length=64), nullable=True),
            sa.Column('ai_duration_seconds', sa.Float(), nullable=True),
            sa.Column('is_ai_enabled', sa.Boolean(), server_default='true', nullable=False),
            sa.Column('preferred_source', sa.String(length=30), server_default='voiceover', nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['universe_id'], ['universes.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('universe_id'),
        )
        op.create_index(op.f('ix_universe_letter_audio_universe_id'), 'universe_letter_audio', ['universe_id'], unique=True)


def downgrade() -> None:
    """Drop universe_letter_audio table."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'universe_letter_audio' in existing_tables:
        op.drop_index(op.f('ix_universe_letter_audio_universe_id'), table_name='universe_letter_audio')
        op.drop_table('universe_letter_audio')
