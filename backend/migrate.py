import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

ENRICHMENT_COLUMNS = [
    ("enrichment_status", "TEXT NOT NULL DEFAULT 'pending'"),
    ("enrichment_summary", "TEXT"),
    ("enrichment_profile", "TEXT"),
    ("enriched_at", "DATETIME"),
    ("enrichment_error", "TEXT"),
]

EXTRA_COLUMNS = [
    ("pinned", "INTEGER NOT NULL DEFAULT 0"),
]


def run_migrations(engine: Engine) -> None:
    inspector = inspect(engine)
    if "wines" not in inspector.get_table_names():
        return

    existing = {col["name"] for col in inspector.get_columns("wines")}
    with engine.begin() as conn:
        for name, col_type in ENRICHMENT_COLUMNS + EXTRA_COLUMNS:
            if name not in existing:
                conn.execute(text(f"ALTER TABLE wines ADD COLUMN {name} {col_type}"))
                logger.info("Added column wines.%s", name)

        if "enrichment_status" not in existing:
            conn.execute(
                text(
                    "UPDATE wines SET enrichment_status = 'pending' "
                    "WHERE enrichment_status IS NULL"
                )
            )
