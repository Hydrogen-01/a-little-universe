"""
Utility script to restore production data from pre-Phase 4.3 JSON backup if needed.
Usage:
    PYTHONPATH=. .venv/bin/python app/scripts/restore_production_backup.py [backup_file_path]
"""

import sys
import json
import asyncio
from pathlib import Path
from sqlalchemy import text
from app.database import engine

async def restore(backup_path: str):
    path = Path(backup_path)
    if not path.exists():
        print(f"Error: backup file {backup_path} not found.")
        return

    with open(path, "r") as f:
        data = json.load(f)

    print(f"Loaded backup from {backup_path}. Restoring records...")
    async with engine.begin() as conn:
        for t in ["universes", "universe_edit_credentials", "universe_media", "universe_soundtracks"]:
            if t in data:
                print(f"Checking {t} ({len(data[t])} records)...")
                # Insert or update each record
                for row in data[t]:
                    cols = list(row.keys())
                    params = {k: v for k, v in row.items()}
                    col_names = ", ".join(cols)
                    placeholders = ", ".join([f":{c}" for c in cols])
                    updates = ", ".join([f"{c} = EXCLUDED.{c}" for c in cols if c != "id"])
                    sql = f"""
                        INSERT INTO {t} ({col_names})
                        VALUES ({placeholders})
                        ON CONFLICT (id) DO UPDATE SET {updates};
                    """
                    await conn.execute(text(sql), params)
    print("Restore completed successfully.")

if __name__ == "__main__":
    file_path = sys.argv[1] if len(sys.argv) > 1 else "backups/backups_pre_phase43.json"
    asyncio.run(restore(file_path))
