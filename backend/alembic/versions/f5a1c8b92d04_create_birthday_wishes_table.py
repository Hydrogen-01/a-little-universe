"""create_birthday_wishes_table

Revision ID: f5a1c8b92d04
Revises: e3d8f1a7b9c2
Create Date: 2026-11-16 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from app.models.universe import GUID


# revision identifiers, used by Alembic.
revision: str = 'f5a1c8b92d04'
down_revision: Union[str, Sequence[str], None] = 'e3d8f1a7b9c2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add allow_wishes column to universes and create birthday_wishes table idempotently."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()
    is_postgres = bind.dialect.name == "postgresql"

    # 1. Add allow_wishes column to universes table
    if 'universes' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universes')]
        if 'allow_wishes' not in existing_cols:
            if is_postgres:
                op.add_column(
                    'universes',
                    sa.Column('allow_wishes', sa.Boolean(), server_default='true', nullable=False)
                )
            else:
                with op.batch_alter_table('universes') as batch_op:
                    batch_op.add_column(
                        sa.Column('allow_wishes', sa.Boolean(), server_default='true', nullable=False)
                    )

    # 2. Create birthday_wishes table
    if 'birthday_wishes' not in existing_tables:
        op.create_table(
            'birthday_wishes',
            sa.Column('id', GUID(), nullable=False),
            sa.Column('universe_id', GUID(), nullable=False),
            sa.Column('draft_token_hash', sa.String(length=64), nullable=True),
            sa.Column('message', sa.Text(), nullable=False),
            sa.Column('display_name', sa.String(length=100), nullable=True),
            sa.Column('is_anonymous', sa.Boolean(), server_default='false', nullable=False),
            sa.Column('publication_status', sa.String(length=30), server_default='pending_approval', nullable=False),
            sa.Column('display_order', sa.Integer(), server_default='0', nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('published_at', sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(['universe_id'], ['universes.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_birthday_wishes_universe_id'), 'birthday_wishes', ['universe_id'], unique=False)
        op.create_index(op.f('ix_birthday_wishes_draft_token_hash'), 'birthday_wishes', ['draft_token_hash'], unique=True)
        op.create_index(op.f('ix_birthday_wishes_publication_status'), 'birthday_wishes', ['publication_status'], unique=False)
        op.create_index('ix_wishes_universe_status_order', 'birthday_wishes', ['universe_id', 'publication_status', 'display_order'], unique=False)


def downgrade() -> None:
    """Drop birthday_wishes table and remove allow_wishes from universes."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = inspector.get_table_names()
    is_postgres = bind.dialect.name == "postgresql"

    # 1. Drop birthday_wishes table and indexes
    if 'birthday_wishes' in existing_tables:
        op.drop_index('ix_wishes_universe_status_order', table_name='birthday_wishes')
        op.drop_index(op.f('ix_birthday_wishes_publication_status'), table_name='birthday_wishes')
        op.drop_index(op.f('ix_birthday_wishes_draft_token_hash'), table_name='birthday_wishes')
        op.drop_index(op.f('ix_birthday_wishes_universe_id'), table_name='birthday_wishes')
        op.drop_table('birthday_wishes')

    # 2. Remove allow_wishes column from universes
    if 'universes' in existing_tables:
        existing_cols = [c['name'] for c in inspector.get_columns('universes')]
        if 'allow_wishes' in existing_cols:
            if is_postgres:
                op.drop_column('universes', 'allow_wishes')
            else:
                with op.batch_alter_table('universes') as batch_op:
                    batch_op.drop_column('allow_wishes')
