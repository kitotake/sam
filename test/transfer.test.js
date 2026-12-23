import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createMemoryStore } from '../src/memory.js';
import { conversationBatches, importSnapshot } from '../public/transfer-client.js';

function snapshot(store) {
  return { version: 1, memories: store.list(), conversations: store.conversations() };
}

test('le transfert fusionne les échanges et reste répétable', async () => {
  const a = createMemoryStore(':memory:'), b = createMemoryStore(':memory:');
  const id = randomUUID();
  const send = async (path, body) => ({
    result: path === 'transfer/memory' ? b.importMemory(body.item)
      : b.importConversation(body.item, body.offset, body.messages)
  });
  try {
    a.add('Je préfère le français', { kind: 'preference', topic: 'langue' });
    a.saveExchange(id, 'Bonjour', 'Salut !');
    assert.equal((await importSnapshot(snapshot(a), send)).added, 2);
    assert.equal((await importSnapshot(snapshot(a), send)).unchanged, 2);
    a.saveExchange(id, 'Une suite', 'Voici la suite.');
    assert.equal((await importSnapshot(snapshot(a), send)).merged, 1);
    assert.equal(b.conversations()[0].messages.length, 4);
    b.saveExchange(id, 'Autre suite', 'Réponse locale.');
    a.saveExchange(id, 'Suite différente', 'Réponse distante.');
    assert.equal((await importSnapshot(snapshot(a), send)).conflict, 1);
    assert.equal(b.conversations()[0].messages.at(-2).content, 'Autre suite');
  } finally { a.close(); b.close(); }
});

test('les souvenirs contradictoires restent inchangés à l’import', async () => {
  const a = createMemoryStore(':memory:'), b = createMemoryStore(':memory:');
  try {
    a.add('Ville A', { topic: 'ville' });
    b.add('Ville B', { topic: 'ville' });
    const result = await importSnapshot(snapshot(a), async (_, body) => ({ result: b.importMemory(body.item) }));
    assert.equal(result.conflict, 1);
    assert.equal(b.list()[0].content, 'Ville B');
  } finally { a.close(); b.close(); }
});

test('les longues conversations sont découpées avec leurs positions', () => {
  const messages = Array.from({ length: 10 }, (_, i) => ({ role: 'user', content: 'é'.repeat(30) + i }));
  const batches = [...conversationBatches({ id: randomUUID(), title: 'Test', pinned: false, messages }, 250)];
  assert.ok(batches.length > 1);
  assert.deepEqual(batches.flatMap(b => b.messages), messages);
  assert.equal(batches[1].offset, batches[0].messages.length);
});

test('les transferts sont accessibles depuis l’application', async () => {
  const { createSamServer } = await import('../src/server.js');
  const { createModel } = await import('../src/model.js');
  const store = createMemoryStore(':memory:');
  const server = createSamServer({ store, model: createModel() });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(base + '/transfer-client.js')).status, 200);
    const data = await (await fetch(base + '/api/transfer')).json();
    assert.equal(data.version, 1);
    const item = { id: randomUUID(), content: 'Préférence de test', created_at: new Date().toISOString(),
      kind: 'preference', origin: 'explicit', topic: '', status: 'active' };
    const response = await fetch(base + '/api/transfer/memory', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item }) });
    assert.equal((await response.json()).result, 'added');
    assert.equal(store.list()[0].content, item.content);
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
});
