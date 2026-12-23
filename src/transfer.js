import { HttpError } from './errors.js';

const validId = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
const validDate = date => typeof date === 'string' && Number.isFinite(Date.parse(date));
const fail = () => { throw new HttpError(400, 'Données de transfert invalides.'); };

export function createTransfer(db, clean, normalize) {
  const sql = query => db.prepare(query);
  return {
    importMemory(item) {
      if (!item || !validId(item.id) || !validDate(item.created_at) ||
          !['fact', 'preference'].includes(item.kind) || !['explicit', 'inferred'].includes(item.origin) ||
          !['active', 'replaced'].includes(item.status) || typeof item.topic !== 'string' || item.topic.length > 80) fail();
      const content = clean(item.content);
      const old = sql('SELECT * FROM memories WHERE id = ?').get(item.id);
      if (old) return ['content', 'kind', 'origin', 'topic', 'status'].every(k => old[k] === item[k])
        ? 'unchanged' : 'conflict';
      if (item.topic && item.status === 'active' && sql("SELECT * FROM memories WHERE status = 'active'").all()
        .some(m => normalize(m.topic) === normalize(item.topic) && m.content !== content)) return 'conflict';
      sql('INSERT INTO memories (id, content, created_at, kind, origin, topic, status) VALUES (?,?,?,?,?,?,?)')
        .run(item.id, content, item.created_at, item.kind, item.origin, item.topic, item.status);
      return 'added';
    },
    importConversation(item, offset, messages) {
      if (!item || !validId(item.id) || typeof item.title !== 'string' || !item.title.trim() ||
          item.title.length > 200 || typeof item.pinned !== 'boolean' || !Number.isInteger(offset) || offset < 0 ||
          !Array.isArray(messages) || !messages.length || messages.some(m =>
            !m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' ||
            !m.content.trim() || m.content.length > 20000)) fail();
      const existing = sql('SELECT id FROM conversations WHERE id = ?').get(item.id);
      const prior = sql('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id').all(item.id);
      if ((!existing && offset !== 0) || offset > prior.length) return 'conflict';
      for (let i = 0; i < messages.length && offset + i < prior.length; i++) {
        const a = prior[offset + i], b = messages[i];
        if (a.role !== b.role || a.content !== b.content) return 'conflict';
      }
      const extra = messages.slice(Math.max(0, prior.length - offset));
      if (existing && !extra.length) return 'unchanged';
      const now = new Date().toISOString();
      db.exec('BEGIN');
      try {
        if (!existing) sql('INSERT INTO conversations (id, title, pinned, created_at, updated_at) VALUES (?,?,?,?,?)')
          .run(item.id, item.title, item.pinned ? 1 : 0, now, now);
        const insert = sql('INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?,?,?,?)');
        for (const m of extra) insert.run(item.id, m.role, m.content, now);
        sql('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, item.id);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      return existing ? 'merged' : 'added';
    }
  };
}
