import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createMemoryStore } from '../src/memory.js';
import { buildMessages, INPUT_BUDGET } from '../src/personality.js';
import { createSamServer } from '../src/server.js';
import { createModel } from '../src/model.js';

test('la migration conserve les souvenirs et crée une copie', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sam-test-'));
  const path = join(dir, 'sam.sqlite');
  try {
    const old = new DatabaseSync(path);
    old.exec("CREATE TABLE memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL)");
    old.prepare('INSERT INTO memories VALUES (?,?,?)').run('ancien', 'Je préfère le français', '2026-01-01');
    old.close();
    const store = createMemoryStore(path);
    try {
      assert.equal(store.list()[0].content, 'Je préfère le français');
      assert.ok(existsSync(path + '.bak-v0'));
    } finally { store.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('les souvenirs remplacés restent consultables et les sujets sont prioritaires', () => {
  const store = createMemoryStore(':memory:');
  try {
    store.add('Je préfère le bleu', { kind: 'preference', topic: 'couleur' });
    assert.throws(() => store.add('Je préfère le vert', { topic: 'couleur' }), e => e.status === 409);
    store.add('Je préfère le vert', { kind: 'preference', topic: 'couleur', replace: true });
    store.add('Je pratique le piano', { topic: 'musique' });
    assert.equal(store.list().filter(m => m.status === 'replaced').length, 1);
    assert.equal(store.relevant('piano')[0].content, 'Je pratique le piano');
    assert.ok(store.relevant('couleur').every(m => m.status === 'active'));
  } finally { store.close(); }
});

test('le contexte privilégie les derniers échanges', () => {
  const messages = buildMessages([
    { role: 'assistant', content: 'a'.repeat(16000) + 'FIN' },
    { role: 'user', content: 'Continue' }
  ], []);
  assert.ok(messages[1].content.endsWith('FIN'));
  assert.ok(messages.reduce((n, m) => n + m.content.length, 0) <= INPUT_BUDGET);
});

test('historique, épingles et désactivation', async () => {
  const store = createMemoryStore(':memory:');
  const server = createSamServer({ store, model: createModel() });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: res.status, data: await res.json() };
  };
  try {
    const id = '12345678-1234-1234-1234-123456789abc';
    const chat = { conversationId: id, messages: [{ role: 'user', content: 'Salut' }] };
    assert.equal((await call('/api/chat', 'POST', chat)).data.saved, true);
    assert.equal((await call('/api/conversations/' + id, 'PUT', { pinned: true })).status, 200);
    const history = (await call('/api/conversations')).data;
    assert.equal(history.conversations[0].pinned, true);
    assert.equal(history.conversations[0].messages.length, 2);
    await call('/api/history', 'PUT', { enabled: false });
    assert.equal((await call('/api/chat', 'POST', chat)).data.saved, false);
    assert.equal((await call('/api/conversations')).data.conversations[0].messages.length, 2);
    await call('/api/conversations', 'DELETE');
    assert.deepEqual((await call('/api/conversations')).data.conversations, []);
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
});
