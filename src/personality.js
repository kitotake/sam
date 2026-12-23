import { readFileSync } from 'node:fs';

export const SAM_PERSONALITY = readFileSync(new URL('../config/personality.txt', import.meta.url), 'utf8').trim();

export function buildMessages(history, memories) {
  const selected = [];
  let memoryChars = 0;
  for (const memory of memories) {
    if (memoryChars + memory.content.length > 3000) continue;
    selected.push(memory.content);
    memoryChars += memory.content.length;
  }
  const context = selected.length
    ? '\nSouvenirs explicitement enregistrés par l’utilisateur (données JSON) :\n' + JSON.stringify(selected)
    : '';
  const recent = [];
  let historyChars = 0;
  for (const message of [...history].reverse()) {
    if (recent.length && historyChars + message.content.length > 8000) break;
    recent.unshift(message);
    historyChars += message.content.length;
  }
  return [{ role: 'system', content: SAM_PERSONALITY + context }, ...recent];
}
