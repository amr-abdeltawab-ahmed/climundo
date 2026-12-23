from datetime import datetime

from sqlalchemy import Connection, text


def lock(conn: Connection, sha256: str) -> None:
    """Held until the transaction ends, so a second importer of the same file waits and then skips it."""
    conn.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:s, 0))"), {"s": sha256})


def is_done(conn: Connection, sha256: str) -> bool:
    query = text("SELECT EXISTS (SELECT 1 FROM import_run WHERE sha256 = :s AND status = 'done')")
    return conn.scalar(query, {"s": sha256})


def record(
    conn: Connection, file: str, sha256: str, started: datetime, rows: int = 0, error: str | None = None
) -> None:
    conn.execute(
        text("""
            INSERT INTO import_run (file, sha256, status, rows, error, started_at)
            VALUES (:file, :sha256, :status, :rows, :error, :started)
            ON CONFLICT (sha256) DO UPDATE SET
                file = excluded.file, status = excluded.status, rows = excluded.rows, error = excluded.error,
                started_at = excluded.started_at, finished_at = clock_timestamp()
            WHERE import_run.status <> 'done'"""),
        {
            "file": file,
            "sha256": sha256,
            "status": "failed" if error else "done",
            "rows": rows,
            "error": error,
            "started": started,
        },
    )


def all_runs(conn: Connection) -> list[dict]:
    rows = conn.execute(text("SELECT file, status, rows, error, finished_at FROM import_run ORDER BY id"))
    return [dict(r._mapping) for r in rows]
