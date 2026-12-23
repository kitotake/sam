import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { HttpError } from './errors.js';
import { createTransfer } from './transfer.js';

const SCHEMA_VERSION = 1;
const STOPWORDS = new Set('les des une est que qui quoi pour dans avec sur mon mes ton tes son ses pas plus suis peux tu je il elle nous vous moi toi quel quelle comment aux ces cette'.split(' '));

const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const words = text => new Set(normalize(text).split(/[^a-z0-9]+/)
  .filter(word => word.length > 2 && !STOPWORDS.has(word))
  .map(word => word.replace(/s$/, '')));

function migrate(db, path, existed) {
  if (db.prepare('PRAGMA user_version').get().user_version >= SCHEMA_VERSION) return;
  const hasMemories = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'memories'").get();
  // Copie de sécurité avant de toucher à une base de la version précédente.
  const backup = path + '.bak-v0';
  if (existed && hasMemories && !existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup);
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL);
      ALTER TABLE memories ADD COLUMN kind TEXT NOT NULL DEFAULT 'fact';
      ALTER TABLE memories ADD COLUMN origin TEXT NOT NULL DEFAULT 'explicit';
      ALTER TABLE memories ADD COLUMN topic TEXT NOT NULL DEFAULT '';
      ALTER TABLE memories ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
      CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createMemoryStore(path) {
  const existed = path !== ':memory:' && existsSync(path);
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON');
  migrate(db, path, existed);

  const sql = text => db.prepare(text);
  const list = sql('SELECT * FROM memories ORDER BY created_at DESC, rowid DESC');

  function clean(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 1000)
      throw new HttpError(400, 'Un souvenir doit contenir de 1 à 1 000 caractères.');
    return value.trim();
  }

  return {
    ...createTransfer(db, clean, normalize),
    list: () => list.all(),
    add(value, { kind = 'fact', topic = '', origin = 'explicit', replace = false } = {}) {
      const content = clean(value);
      if (!['fact', 'preference'].includes(kind) || !['explicit', 'inferred'].includes(origin) ||
          typeof topic !== 'string' || topic.length > 80) throw new HttpError(400, 'Souvenir invalide.');
      const item = { id: randomUUID(), content, created_at: new Date().toISOString(),
        kind, origin, topic: topic.trim(), status: 'active' };
      const key = normalize(item.topic);
      const conflicts = key ? list.all().filter(m =>
        m.status === 'active' && normalize(m.topic) === key && m.content !== content) : [];
      if (conflicts.length && replace !== true)
        throw new HttpError(409, 'Un souvenir existe déjà sur ce sujet.', { conflicts });
      db.exec('BEGIN');
      try {
        for (const old of conflicts) sql("UPDATE memories SET status = 'replaced' WHERE id = ?").run(old.id);
        sql('INSERT INTO memories (id, content, created_at, kind, origin, topic, status) VALUES (?,?,?,?,?,?,?)')
          .run(item.id, content, item.created_at, kind, origin, item.topic, item.status);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      return item;
    },
    // Recherche par mots communs, puis préférences, puis souvenirs récents.
    relevant(query, limit = 30) {
      const wanted = words(query);
      return list.all().filter(m => m.status === 'active')
        .map(m => ({ m, score: [...words(m.topic + ' ' + m.content)].filter(w => wanted.has(w)).length }))
        .sort((a, b) => b.score - a.score || (b.m.kind === 'preference') - (a.m.kind === 'preference'))
        .slice(0, limit).map(entry => entry.m);
    },
    update: (id, value) => sql('UPDATE memories SET content = ? WHERE id = ?').run(clean(value), id).changes > 0,
    remove: id => sql('DELETE FROM memories WHERE id = ?').run(id).changes > 0,

    historyEnabled: () => sql("SELECT value FROM settings WHERE key = 'history'").get()?.value !== 'off',
    setHistoryEnabled(enabled) {
      sql("INSERT INTO settings VALUES ('history', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(enabled ? 'on' : 'off');
    },
    conversations() {
      const messages = sql('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id');
      return sql('SELECT id, title, pinned FROM conversations ORDER BY updated_at DESC, rowid DESC').all()
        .map(c => ({ ...c, pinned: !!c.pinned, messages: messages.all(c.id).map(m => ({ ...m })) }));
    },
    saveExchange(id, question, reply) {
      const now = new Date().toISOString();
      const title = question.length > 32 ? question.slice(0, 32) + '…' : question;
      const insert = sql('INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?,?,?,?)');
      db.exec('BEGIN');
      try {
        sql(`INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at`).run(id, title, now, now);
        insert.run(id, 'user', question, now);
        insert.run(id, 'assistant', reply, now);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    setPinned: (id, pinned) => sql('UPDATE conversations SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id).changes > 0,
    removeConversation: id => sql('DELETE FROM conversations WHERE id = ?').run(id).changes > 0,
    clearConversations: () => { db.exec('DELETE FROM conversations'); },
    close: () => db.close()
  };
}
