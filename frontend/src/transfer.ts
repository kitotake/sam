import type { Chat, Snapshot } from './types';
import { api } from './api';

export function* batches(chat: Chat, maxBytes = 70000) {
  const encoder = new TextEncoder();
  const item = { id: chat.id, title: chat.title, pinned: chat.pinned };
  let offset = 0, messages: Chat['messages'] = [];
  for (const message of chat.messages) {
    const next = [...messages, message];
    if (messages.length && encoder.encode(JSON.stringify({ item, offset, messages: next })).length > maxBytes) {
      yield { item, offset, messages };
      offset += messages.length;
      messages = [message];
    } else messages = next;
  }
  if (messages.length) yield { item, offset, messages };
}

export async function importSnapshot(data: Snapshot) {
  if (!data || data.version !== 1 || !Array.isArray(data.memories) || !Array.isArray(data.conversations))
    throw new Error('Fichier SAM non reconnu.');
  const counts = { added: 0, merged: 0, unchanged: 0, conflict: 0 };
  type Result = keyof typeof counts;
  for (const item of data.memories) {
    const { result } = await api<{ result: Result }>('transfer/memory', 'POST', { item });
    counts[result]++;
  }
  for (const chat of data.conversations) {
    let outcome: Result = 'unchanged';
    for (const batch of batches(chat)) {
      const { result } = await api<{ result: Result }>('transfer/conversation', 'POST', batch);
      if (result === 'conflict') { outcome = result; break; }
      if (result === 'added' || (result === 'merged' && outcome !== 'added')) outcome = result;
    }
    counts[outcome]++;
  }
  return counts;
}
