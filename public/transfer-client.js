const encoder = new TextEncoder();

export function* conversationBatches(item, maxBytes = 70000) {
  let batch = [], offset = 0;
  for (const message of item.messages) {
    const candidate = [...batch, message];
    const bytes = encoder.encode(JSON.stringify({ item: { id: item.id, title: item.title, pinned: item.pinned },
      offset, messages: candidate })).length;
    if (batch.length && bytes > maxBytes) {
      yield { item: { id: item.id, title: item.title, pinned: item.pinned }, offset, messages: batch };
      offset += batch.length;
      batch = [message];
    } else batch = candidate;
  }
  if (batch.length) yield { item: { id: item.id, title: item.title, pinned: item.pinned }, offset, messages: batch };
}

export async function importSnapshot(snapshot, send) {
  if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.memories) ||
      !Array.isArray(snapshot.conversations)) throw new Error('Fichier SAM non reconnu.');
  const counts = { added: 0, merged: 0, unchanged: 0, conflict: 0 };
  for (const item of snapshot.memories) {
    const { result } = await send('transfer/memory', { item });
    counts[result]++;
  }
  for (const item of snapshot.conversations) {
    if (!item || !Array.isArray(item.messages)) throw new Error('Conversation invalide.');
    let outcome = 'unchanged';
    for (const batch of conversationBatches(item)) {
      const { result } = await send('transfer/conversation', batch);
      if (result === 'conflict') { outcome = result; break; }
      if (result === 'added' || (result === 'merged' && outcome !== 'added')) outcome = result;
    }
    counts[outcome]++;
  }
  return counts;
}
