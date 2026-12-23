"""Vérifie une migration sur une copie d'une base SQLite, sans modifier la source."""
import argparse
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile

from backend.store import Store


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    source = sqlite3.connect(args.source.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        tables = [r[0] for r in source.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
        before = {}
        for table in tables:
            name = '"' + table.replace('"', '""') + '"'
            cursor = source.execute("SELECT * FROM " + name + " ORDER BY rowid")
            before[table] = ([d[0] for d in cursor.description], cursor.fetchall())
        with tempfile.TemporaryDirectory(prefix="sam-migration-") as directory:
            target = Path(directory) / "copy.sqlite"
            with closing(sqlite3.connect(target)) as copy:
                source.backup(copy)
            store = Store(target)
            store.close()
            with closing(sqlite3.connect(target)) as migrated:
                if migrated.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise RuntimeError("Copie migrée invalide.")
                for table, (columns, rows) in before.items():
                    quoted = lambda s: '"' + s.replace('"', '""') + '"'
                    query = "SELECT " + ",".join(map(quoted, columns)) + " FROM " + quoted(table) + " ORDER BY rowid"
                    if migrated.execute(query).fetchall() != rows:
                        raise RuntimeError("Données différentes dans " + table)
        print("Migration de la copie vérifiée pour", len(tables), "tables.")
    finally:
        source.close()


if __name__ == "__main__":
    main()
