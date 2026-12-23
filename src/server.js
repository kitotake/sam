import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createMemoryStore } from './memory.js';
import { createModel } from './model.js';
import { buildMessages } from './personality.js';
import { HttpError } from './errors.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/transfer-client.js', ['transfer-client.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']]
]);

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > 100000) throw new Error('Requête trop volumineuse.');
  }
  try { return JSON.parse(body); } catch { throw new Error('Données invalides.'); }
}

function validateHistory(value) {
  if (!Array.isArray(value) || !value.length || value.length > 20)
    throw new Error('Conversation invalide.');
  const history = value.map(m => {
    if (!m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' ||
        !m.content.trim() || m.content.length > (m.role === 'assistant' ? 20000 : 6000)) throw new Error('Message invalide.');
    return { role: m.role, content: m.content.trim() };
  });
  if (history.at(-1).role !== 'user') throw new Error('Le dernier message doit venir de vous.');
  return history;
}

export function createSamServer({ store, model }) {
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    function json(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    try {
      if (req.method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path);
        const content = await readFile(resolve(publicDir, file));
        res.writeHead(200, { 'Content-Type': type });
        return res.end(content);
      }
      if (req.method === 'GET' && path === '/api/status') return json(200, await model.status());
      if (req.method === 'GET' && path === '/api/transfer')
        return json(200, { version: 1, memories: store.list(), conversations: store.conversations() });
      if (req.method === 'POST' && path === '/api/transfer/memory') {
        const body = await readJson(req);
        return json(200, { result: store.importMemory(body?.item) });
      }
      if (req.method === 'POST' && path === '/api/transfer/conversation') {
        const body = await readJson(req);
        return json(200, { result: store.importConversation(body?.item, body?.offset, body?.messages) });
      }
      if (req.method === 'GET' && path === '/api/memories') return json(200, store.list());
      if (req.method === 'POST' && path === '/api/memories') {
        const body = await readJson(req);
        return json(201, store.add(body?.content, {
          kind: body?.kind, topic: body?.topic, replace: body?.replace, origin: 'explicit'
        }));
      }
      if (req.method === 'GET' && path === '/api/conversations')
        return json(200, { enabled: store.historyEnabled(), conversations: store.conversations() });
      if (req.method === 'DELETE' && path === '/api/conversations') {
        store.clearConversations();
        return json(200, { ok: true });
      }
      if (req.method === 'PUT' && path === '/api/history') {
        const body = await readJson(req);
        if (typeof body?.enabled !== 'boolean') throw new Error('Réglage invalide.');
        store.setHistoryEnabled(body.enabled);
        return json(200, { ok: true });
      }
      const conversation = path.match(/^\/api\/conversations\/([a-f0-9-]+)$/);
      if (conversation && req.method === 'PUT') {
        const body = await readJson(req);
        if (typeof body?.pinned !== 'boolean') throw new Error('Épingle invalide.');
        return store.setPinned(conversation[1], body.pinned)
          ? json(200, { ok: true }) : json(404, { error: 'Conversation introuvable.' });
      }
      if (conversation && req.method === 'DELETE')
        return store.removeConversation(conversation[1])
          ? json(200, { ok: true }) : json(404, { error: 'Conversation introuvable.' });
      const match = path.match(/^\/api\/memories\/([a-f0-9-]+)$/);
      if (match && req.method === 'PUT') {
        const body = await readJson(req);
        return store.update(match[1], body?.content) ? json(200, { ok: true }) : json(404, { error: 'Souvenir introuvable.' });
      }
      if (match && req.method === 'DELETE')
        return store.remove(match[1]) ? json(200, { ok: true }) : json(404, { error: 'Souvenir introuvable.' });
      if (req.method === 'POST' && path === '/api/chat') {
        const body = await readJson(req);
        const history = validateHistory(body?.messages);
        const conversationId = body?.conversationId ?? randomUUID();
        if (typeof conversationId !== 'string' || !/^[a-f0-9-]{36}$/.test(conversationId))
          throw new Error('Conversation invalide.');
        const messages = buildMessages(history, store.relevant(history.at(-1).content));
        const reply = await model.reply(messages);
        const saved = store.historyEnabled();
        if (saved) store.saveExchange(conversationId, history.at(-1).content, reply);
        return json(200, { reply, saved });
      }
      return json(404, { error: 'Page introuvable.' });
    } catch (error) {
      return json(error instanceof HttpError ? error.status : 400, { error: error.message || 'Une erreur est survenue.', ...error.details });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const store = createMemoryStore(process.env.SAM_DB || resolve('data/sam.sqlite'));
  const model = createModel({
    mode: process.env.SAM_MODE || 'ollama',
    model: process.env.SAM_MODEL || 'qwen3:4b-instruct-2507-q4_K_M',
    baseUrl: process.env.SAM_OLLAMA_URL || 'http://127.0.0.1:11434'
  });
  const server = createSamServer({ store, model });
  const port = Number(process.env.PORT || 3000);
  server.listen(port, '127.0.0.1', () => console.log(`SAM est disponible sur http://127.0.0.1:${port}`));
  const stop = () => server.close(() => { store.close(); process.exit(0); });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
