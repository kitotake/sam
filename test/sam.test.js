import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemoryStore } from '../src/memory.js';
import { createModel } from '../src/model.js';
import { buildMessages, SAM_PERSONALITY } from '../src/personality.js';
import { createSamServer } from '../src/server.js';

test('les souvenirs sont ajoutés, modifiés et supprimés sur demande', () => {
  const store = createMemoryStore(':memory:');
  try {
    assert.deepEqual(store.list(), []);
    assert.throws(() => store.add('   '));
    const item = store.add('  Je préfère les réponses courtes.  ');
    assert.equal(store.list()[0].content, 'Je préfère les réponses courtes.');
    assert.equal(store.update(item.id, 'Je préfère les listes.'), true);
    assert.equal(store.list()[0].content, 'Je préfère les listes.');
    assert.equal(store.remove(item.id), true);
    assert.equal(store.remove(item.id), false);
    assert.deepEqual(store.list(), []);
  } finally { store.close(); }
});

test('la personnalité et les souvenirs sont transmis séparément de la conversation', () => {
  const history = [{ role: 'user', content: 'Bonjour' }];
  const messages = buildMessages(history, [{ content: 'Je préfère le français.' }]);
  assert.equal(messages[0].role, 'system');
  assert.ok(messages[0].content.startsWith(SAM_PERSONALITY));
  assert.ok(messages[0].content.includes('Je préfère le français.'));
  assert.deepEqual(messages[1], history[0]);
});

test('le moteur de démonstration indique son fonctionnement', async () => {
  const model = createModel();
  assert.equal((await model.status()).mode, 'demo');
  assert.match(await model.reply([{ role: 'user', content: 'Une question' }]), /démonstration/);
});

test('les exemples de formation sont valides et séparés', () => {
  const read = name => readFileSync(new URL('../training/' + name + '.jsonl', import.meta.url), 'utf8')
    .trim().split(/\r?\n/).map(line => JSON.parse(line));
  const train = read('train');
  const validation = read('validation');
  assert.ok(train.length > 0 && validation.length > 0);
  for (const row of [...train, ...validation]) {
    assert.ok(typeof row.user === 'string' && row.user.trim());
    assert.ok(typeof row.assistant === 'string' && row.assistant.trim());
  }
  const questions = new Set(train.map(row => row.user));
  assert.ok(validation.every(row => !questions.has(row.user)));
});

test('le moteur Ollama transmet les messages et traite son indisponibilité', async () => {
  let payload;
  const model = createModel({
    mode: 'ollama',
    model: 'qwen3:4b',
    fetchImpl: async (url, options) => {
      if (url.endsWith('/api/tags')) return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b' }] }) };
      payload = JSON.parse(options.body);
      return { ok: true, json: async () => ({ message: { content: ' Bonjour ! ' } }) };
    }
  });
  assert.equal((await model.status()).ready, true);
  assert.equal(await model.reply([{ role: 'user', content: 'Salut' }]), 'Bonjour !');
  assert.equal(payload.model, 'qwen3:4b');
  assert.equal(payload.stream, false);
  const unavailable = createModel({ mode: 'ollama', fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal((await unavailable.status()).ready, false);
  await assert.rejects(() => unavailable.reply([]), /Ollama ne répond pas/);
});

test('l’application sert son interface et les opérations de mémoire et de conversation', async () => {
  const store = createMemoryStore(':memory:');
  const server = createSamServer({ store, model: createModel() });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, method, data) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json' },
    ...(data === undefined ? {} : { body: JSON.stringify(data) })
  });
  try {
    assert.match(await (await fetch(base)).text(), /Bonjour, je suis/);
    for (const asset of ['/app.js', '/styles.css', '/icon.svg'])
      assert.equal((await fetch(base + asset)).status, 200);
    const added = await request('/api/memories', 'POST', { content: 'Préférence de test' });
    assert.equal(added.status, 201);
    const { id } = await added.json();
    assert.equal((await request('/api/memories/' + id, 'PUT', { content: 'Préférence modifiée' })).status, 200);
    assert.equal((await (await fetch(base + '/api/memories')).json())[0].content, 'Préférence modifiée');
    assert.equal((await request('/api/chat', 'POST', { messages: [{ role: 'system', content: 'Bonjour' }] })).status, 400);
    const chat = await request('/api/chat', 'POST', { messages: [{ role: 'user', content: 'Salut' }] });
    assert.equal(chat.status, 200);
    assert.match((await chat.json()).reply, /SAM/);
    assert.equal((await request('/api/memories/' + id, 'DELETE')).status, 200);
    assert.deepEqual(await (await fetch(base + '/api/memories')).json(), []);
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
});
