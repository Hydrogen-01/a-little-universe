import asyncio
from logging.config import fileConfig
import sys
import os

from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config
from alembic import context

# Ensure app package is importable
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import Base
from app.config import settings
from app.models import (
    Universe,
    UniverseEditCredential,
    UniverseMedia,
    UniverseSoundtrack,
    BirthdayWish,
    WishMedia,
)  # Ensure all models are loaded

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata

# Set sqlalchemy.url dynamically from app settings if not explicitly configured
if not config.get_main_option("sqlalchemy.url") or "driver://user:pass" in config.get_main_option("sqlalchemy.url"):
    config.set_main_option("sqlalchemy.url", settings.async_database_url)


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Run migrations using AsyncEngine."""
    configuration = config.get_section(config.config_ini_section, {})
    
    # Respect explicit CLI/config target URL if provided, otherwise resolve from settings
    target_url = config.get_main_option("sqlalchemy.url")
    if not target_url or "driver://user:pass" in target_url:
        target_url = settings.async_database_url
    configuration["sqlalchemy.url"] = target_url

    engine_kwargs = {
        "prefix": "sqlalchemy.",
        "poolclass": pool.NullPool,
    }
    # Enforce SSL connect_args strictly for PostgreSQL connections
    if "postgres" in target_url:
        engine_kwargs["connect_args"] = {"ssl": "require"}

    connectable = async_engine_from_config(
        configuration,
        **engine_kwargs,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
