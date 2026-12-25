"""Stockage SQLite transitoire, compatible avec les données du prototype."""
from contextlib import closing
import re
import sqlite3
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from .errors import SamError

STOPWORDS = set("les des une est que qui quoi pour dans avec sur mon mes ton tes son ses pas plus suis tu je il elle nous vous moi toi quel quelle comment aux ces cette".split())


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def normalize(text):
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c)).lower()


def words(text):
    return {re.sub(r"s$", "", w) for w in re.split(r"[^a-z0-9]+", normalize(text))
            if len(w) > 2 and w not in STOPWORDS}


def clean(value):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 1000:
        raise SamError(400, "Un souvenir doit contenir de 1 à 1 000 caractères.")
    return value.strip()


def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r"[a-f0-9-]{36}", value) is not None


class Store:
    def __init__(self, path):
        path = str(path)
        existed = path != ":memory:" and Path(path).exists()
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        version = self.db.execute("PRAGMA user_version").fetchone()[0]
        if version < 1:
            if existed:
                backup = Path(path + ".before-fastapi-" + str(uuid4()) + ".sqlite")
                with closing(sqlite3.connect(backup)) as copy:
                    self.db.backup(copy)
            self._migrate()

    def _migrate(self):
        with self.db:
            self.db.execute("CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL)")
            columns = {r["name"] for r in self.db.execute("PRAGMA table_info(memories)")}
            for name, definition in [("kind", "TEXT NOT NULL DEFAULT 'fact'"),
                                     ("origin", "TEXT NOT NULL DEFAULT 'explicit'"),
                                     ("topic", "TEXT NOT NULL DEFAULT ''"),
                                     ("status", "TEXT NOT NULL DEFAULT 'active'")]:
                if name not in columns:
                    self.db.execute("ALTER TABLE memories ADD COLUMN " + name + " " + definition)
            self.db.execute("""CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
            self.db.execute("""CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL)""")
            self.db.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            self.db.execute("PRAGMA user_version = 1")

    def close(self):
        self.db.close()

    def rows(self, query, args=()):
        return [dict(row) for row in self.db.execute(query, args)]

    def memories(self):
        return self.rows("SELECT id, content, created_at, kind, origin, topic, status FROM memories ORDER BY created_at DESC, rowid DESC")

    def add_memory(self, value, kind="fact", topic="", replace=False, origin="explicit"):
        content = clean(value)
        if kind not in ("fact", "preference") or origin not in ("explicit", "inferred") or not isinstance(topic, str) or len(topic) > 80:
            raise SamError(400, "Souvenir invalide.")
        topic = topic.strip()
        conflicts = [m for m in self.memories() if topic and m["status"] == "active"
                     and normalize(m["topic"]) == normalize(topic) and m["content"] != content]
        if conflicts and replace is not True:
            raise SamError(409, "Un souvenir existe déjà sur ce sujet.", conflicts=conflicts)
        item = dict(id=str(uuid4()), content=content, created_at=now(), kind=kind, origin=origin, topic=topic, status="active")
        with self.db:
            for old in conflicts:
                self.db.execute("UPDATE memories SET status='replaced' WHERE id=?", (old["id"],))
            self.db.execute("INSERT INTO memories(id,content,created_at,kind,origin,topic,status) VALUES (:id,:content,:created_at,:kind,:origin,:topic,:status)", item)
        return item

    def relevant(self, query, limit=30):
        wanted = words(query)
        active = [m for m in self.memories() if m["status"] == "active"]
        return sorted(active, key=lambda m: (len(words(m["topic"] + " " + m["content"]) & wanted),
                                             m["kind"] == "preference"), reverse=True)[:limit]

    def update_memory(self, key, value):
        with self.db:
            return self.db.execute("UPDATE memories SET content=? WHERE id=?", (clean(value), key)).rowcount > 0

    def remove_memory(self, key):
        with self.db:
            return self.db.execute("DELETE FROM memories WHERE id=?", (key,)).rowcount > 0

    def history_enabled(self):
        row = self.db.execute("SELECT value FROM settings WHERE key='history'").fetchone()
        return row is None or row["value"] != "off"

    def set_history(self, enabled):
        with self.db:
            self.db.execute("INSERT INTO settings VALUES ('history',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                            ("on" if enabled else "off",))

    def setting(self, key):
        row = self.db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row["value"] if row else None

    def set_setting(self, key, value):
        with self.db:
            if value is None:
                self.db.execute("DELETE FROM settings WHERE key=?", (key,))
            else:
                self.db.execute("INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                                (key, value))

    def conversations(self):
        items = self.rows("SELECT id,title,pinned FROM conversations ORDER BY updated_at DESC, rowid DESC")
        for item in items:
            item["pinned"] = bool(item["pinned"])
            item["messages"] = self.rows("SELECT role,content FROM messages WHERE conversation_id=? ORDER BY id", (item["id"],))
        return items

    def save_exchange(self, key, question, reply):
        stamp = now()
        title = question[:32] + ("…" if len(question) > 32 else "")
        with self.db:
            self.db.execute("""INSERT INTO conversations(id,title,created_at,updated_at) VALUES (?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at""", (key, title, stamp, stamp))
            self.db.executemany("INSERT INTO messages(conversation_id,role,content,created_at) VALUES (?,?,?,?)",
                                [(key, "user", question, stamp), (key, "assistant", reply, stamp)])

    def pin(self, key, pinned):
        with self.db:
            return self.db.execute("UPDATE conversations SET pinned=? WHERE id=?", (int(pinned), key)).rowcount > 0

    def remove_conversation(self, key=None):
        with self.db:
            if key is None:
                self.db.execute("DELETE FROM conversations")
                return True
            return self.db.execute("DELETE FROM conversations WHERE id=?", (key,)).rowcount > 0

    def import_memory(self, item):
        if not isinstance(item, dict) or not valid_id(item.get("id")) or not isinstance(item.get("created_at"), str) or \
                item.get("kind") not in ("fact", "preference") or item.get("origin") not in ("explicit", "inferred") or \
                item.get("status") not in ("active", "replaced") or not isinstance(item.get("topic"), str) or len(item["topic"]) > 80:
            raise SamError(400, "Données de transfert invalides.")
        content = clean(item.get("content"))
        old = next((m for m in self.memories() if m["id"] == item["id"]), None)
        if old:
            return "unchanged" if all(old[k] == item.get(k) for k in ("content", "kind", "origin", "topic", "status")) else "conflict"
        if item["topic"] and item["status"] == "active" and any(
            m["status"] == "active" and normalize(m["topic"]) == normalize(item["topic"]) and m["content"] != content for m in self.memories()):
            return "conflict"
        with self.db:
            self.db.execute("INSERT INTO memories(id,content,created_at,kind,origin,topic,status) VALUES (?,?,?,?,?,?,?)",
                (item["id"], content, item["created_at"], item["kind"], item["origin"], item["topic"], item["status"]))
        return "added"

    def import_conversation(self, item, offset, messages):
        if not isinstance(item, dict) or not valid_id(item.get("id")) or not isinstance(item.get("title"), str) or \
                not item["title"].strip() or len(item["title"]) > 200 or not isinstance(item.get("pinned"), bool) or \
                type(offset) is not int or offset < 0 or not isinstance(messages, list) or not messages or any(
                    not isinstance(m, dict) or m.get("role") not in ("user", "assistant") or
                    not isinstance(m.get("content"), str) or not m["content"].strip() or len(m["content"]) > 20000 for m in messages):
            raise SamError(400, "Conversation invalide.")
        existing = self.db.execute("SELECT id FROM conversations WHERE id=?", (item["id"],)).fetchone()
        prior = self.rows("SELECT role,content FROM messages WHERE conversation_id=? ORDER BY id", (item["id"],))
        if (not existing and offset != 0) or offset > len(prior):
            return "conflict"
        for i, message in enumerate(messages):
            if offset + i < len(prior) and prior[offset + i] != message:
                return "conflict"
        extra = messages[max(0, len(prior) - offset):]
        if existing and not extra:
            return "unchanged"
        stamp = now()
        with self.db:
            if not existing:
                self.db.execute("INSERT INTO conversations(id,title,pinned,created_at,updated_at) VALUES (?,?,?,?,?)",
                                (item["id"], item["title"], int(item["pinned"]), stamp, stamp))
            self.db.executemany("INSERT INTO messages(conversation_id,role,content,created_at) VALUES (?,?,?,?)",
                                [(item["id"], m["role"], m["content"], stamp) for m in extra])
            self.db.execute("UPDATE conversations SET updated_at=? WHERE id=?", (stamp, item["id"]))
        return "merged" if existing else "added"
