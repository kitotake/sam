import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export function createMemoryStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL)');
  const list = db.prepare('SELECT id, content, created_at FROM memories ORDER BY created_at DESC, id DESC');
  const insert = db.prepare('INSERT INTO memories (id, content, created_at) VALUES (?, ?, ?)');
  const update = db.prepare('UPDATE memories SET content = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM memories WHERE id = ?');
  function clean(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 1000)
      throw new Error('Un souvenir doit contenir de 1 à 1 000 caractères.');
    return value.trim();
  }
  return {
    list: () => list.all(),
    add(value) {
      const item = { id: randomUUID(), content: clean(value), created_at: new Date().toISOString() };
      insert.run(item.id, item.content, item.created_at);
      return item;
    },
    update(id, value) { return update.run(clean(value), id).changes > 0; },
    remove(id) { return remove.run(id).changes > 0; },
    close: () => db.close()
  };
}
