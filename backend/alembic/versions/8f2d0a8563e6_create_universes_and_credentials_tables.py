"""create universes and credentials tables

Revision ID: 8f2d0a8563e6
Revises: 
Create Date: 2026-11-15 18:31:16.757138

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from app.models.universe import GUID


# revision identifiers, used by Alembic.
revision: str = '8f2d0a8563e6'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema creating universes, credentials, and media tables idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    # 1. Universes Table
    if 'universes' not in existing_tables:
        op.create_table(
            'universes',
            sa.Column('id', GUID(), nullable=False),
            sa.Column('public_slug', sa.String(length=120), nullable=False),
            sa.Column('recipient_name', sa.String(length=100), nullable=False),
            sa.Column('birthday_date', sa.DateTime(timezone=True), nullable=False),
            sa.Column('personal_message', sa.Text(), nullable=True),
            sa.Column('sender_name', sa.String(length=100), nullable=True),
            sa.Column('theme', sa.String(length=50), server_default='celestial-blush', nullable=False),
            sa.Column('status', sa.String(length=30), server_default='published', nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_universes_public_slug'), 'universes', ['public_slug'], unique=True)

    # 2. Universe Edit Credentials Table
    if 'universe_edit_credentials' not in existing_tables:
        op.create_table(
            'universe_edit_credentials',
            sa.Column('id', GUID(), nullable=False),
            sa.Column('universe_id', GUID(), nullable=False),
            sa.Column('token_hash', sa.String(length=64), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(['universe_id'], ['universes.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_universe_edit_credentials_universe_id'), 'universe_edit_credentials', ['universe_id'], unique=False)
        op.create_index(op.f('ix_universe_edit_credentials_token_hash'), 'universe_edit_credentials', ['token_hash'], unique=False)
        op.create_index('ix_credentials_universe_active', 'universe_edit_credentials', ['universe_id', 'revoked_at'], unique=False)

    # 3. Universe Media Table
    if 'universe_media' not in existing_tables:
        op.create_table(
            'universe_media',
            sa.Column('id', GUID(), nullable=False),
            sa.Column('universe_id', GUID(), nullable=False),
            sa.Column('media_type', sa.String(length=30), nullable=False),
            sa.Column('storage_path', sa.String(length=512), nullable=False),
            sa.Column('caption', sa.String(length=255), nullable=True),
            sa.Column('display_order', sa.Integer(), server_default='0', nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['universe_id'], ['universes.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_universe_media_universe_id'), 'universe_media', ['universe_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()

    if 'universe_media' in existing_tables:
        op.drop_index(op.f('ix_universe_media_universe_id'), table_name='universe_media')
        op.drop_table('universe_media')

    if 'universe_edit_credentials' in existing_tables:
        op.drop_index('ix_credentials_universe_active', table_name='universe_edit_credentials')
        op.drop_index(op.f('ix_universe_edit_credentials_token_hash'), table_name='universe_edit_credentials')
        op.drop_index(op.f('ix_universe_edit_credentials_universe_id'), table_name='universe_edit_credentials')
        op.drop_table('universe_edit_credentials')

    if 'universes' in existing_tables:
        op.drop_index(op.f('ix_universes_public_slug'), table_name='universes')
        op.drop_table('universes')
