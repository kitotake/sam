import sqlite3

from backend.store import Store


def test_legacy_migration_and_restorable_backup(tmp_path):
    path = tmp_path / "legacy.sqlite"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL, instance_id TEXT NOT NULL DEFAULT 'sam')")
        db.execute("CREATE TABLE instances (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL)")
        db.execute("INSERT INTO memories(id,content,created_at) VALUES ('old','Préférence','2025-01-01')")
    store = Store(path)
    try:
        assert store.memories()[0]["content"] == "Préférence"
        assert store.memories()[0]["status"] == "active"
        store.add_memory("Nouvelle information")
    finally:
        store.close()
    backups = list(tmp_path.glob("*.before-fastapi-*.sqlite"))
    assert len(backups) == 1
    with sqlite3.connect(backups[0]) as restored:
        assert restored.execute("SELECT content FROM memories").fetchone()[0] == "Préférence"
        assert restored.execute("PRAGMA user_version").fetchone()[0] == 0


def test_relevance_and_reopen(tmp_path):
    path = tmp_path / "sam.sqlite"
    store = Store(path)
    store.add_memory("Je pratique le piano", topic="musique")
    store.add_memory("Je préfère le vert", kind="preference", topic="couleur")
    assert store.relevant("piano")[0]["topic"] == "musique"
    store.close()
    reopened = Store(path)
    try:
        assert len(reopened.memories()) == 2
    finally:
        reopened.close()
