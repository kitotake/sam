import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../config/' + file, import.meta.url), 'utf8').trim();
export const SAM_PERSONALITY = read('personality.txt');
export const PERSONALITY_VERSION = read('personality-version.txt');

// Environ 3 caractères par token en français : on laisse à peu près 1 000 tokens
// sur les 4 096 du contexte pour la réponse. C'est une estimation, pas un comptage.
export const INPUT_BUDGET = 9000;
const CUT = '[début coupé] ';

export function buildMessages(history, memories) {
  const last = history.at(-1);
  const memoryBudget = Math.min(3000, INPUT_BUDGET - SAM_PERSONALITY.length - (last?.content.length || 0));
  const selected = [];
  let memoryChars = 0;
  for (const memory of memories) {
    if (memoryChars + memory.content.length > memoryBudget) continue;
    const label = memory.origin === 'inferred' ? '(déduit, non confirmé) ' : '';
    selected.push(label + memory.content);
    memoryChars += memory.content.length;
  }
  const context = selected.length
    ? '\nSouvenirs explicitement enregistrés par l’utilisateur (données JSON) :\n' + JSON.stringify(selected)
    : '';
  const system = SAM_PERSONALITY + context;
  const recent = last ? [last] : [];
  let room = INPUT_BUDGET - system.length - (last?.content.length || 0);
  for (const message of history.slice(0, -1).reverse()) {
    if (message.content.length <= room) {
      recent.unshift(message);
      room -= message.content.length;
      continue;
    }
    // On garde la fin du message trop long : c'est elle que la suite prolonge.
    if (room > 500) recent.unshift({ role: message.role, content: CUT + message.content.slice(-(room - CUT.length)) });
    break;
  }
  return [{ role: 'system', content: system }, ...recent];
}
