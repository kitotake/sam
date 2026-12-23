import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createModel } from '../src/model.js';
import { buildMessages, PERSONALITY_VERSION } from '../src/personality.js';

const scenarios = JSON.parse(readFileSync(new URL('../test/scenarios.json', import.meta.url), 'utf8'));
const models = process.argv.slice(2);
if (!models.length) {
  console.error('Usage : node scripts/compare.js <modèle> [autre modèle]');
  process.exitCode = 1;
}
for (const name of models) {
  const model = createModel({ mode: 'ollama', model: name, baseUrl: process.env.SAM_OLLAMA_URL || 'http://127.0.0.1:11434' });
  const status = await model.status();
  if (!status.ready) {
    console.error(name + ' : ' + status.label);
    process.exitCode = 1;
    continue;
  }
  console.log(`\n=== ${name}, personnalité ${PERSONALITY_VERSION} ===`);
  let tokens = 0, seconds = 0;
  for (const s of scenarios) {
    const start = performance.now();
    try {
      const memories = (s.memories || []).map(content => ({ content }));
      let stats;
      const reply = await model.reply(buildMessages([{ role: 'user', content: s.prompt }], memories), value => { stats = value; });
      const elapsed = ((performance.now() - start) / 1000).toFixed(1);
      const speed = stats?.tokens && stats.seconds ? (stats.tokens / stats.seconds).toFixed(1) + ' tokens/s' : 'débit inconnu';
      if (stats?.tokens && stats.seconds) { tokens += stats.tokens; seconds += stats.seconds; }
      const check = s.expect ? (new RegExp(s.expect, 'i').test(reply) ? 'indice trouvé' : 'À VÉRIFIER') : 'à juger';
      console.log(`\n[${s.id}] ${elapsed} s, ${speed}, ${check}\nAttendu : ${s.criteria}\n${reply}`);
    } catch (error) {
      console.error(`[${s.id}] Échec : ${error.message}`);
      process.exitCode = 1;
    }
  }
  if (seconds) console.log(`\nDébit moyen : ${(tokens / seconds).toFixed(1)} tokens/s`);
}
