import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import { createModel } from '../src/model.js';
import { buildMessages, PERSONALITY_VERSION } from '../src/personality.js';
import { checkDatasets, readDataset } from './check-dataset.js';

const args = process.argv.slice(2);
const outputIndex = args.indexOf('--output');
const output = outputIndex >= 0 ? args.splice(outputIndex, 2)[1] : undefined;
if (!args.length || (outputIndex >= 0 && !output)) {
  console.error('Usage : node scripts/evaluate.js <modèle> [autre modèle] [--output rapport.json]');
  process.exitCode = 1;
} else {
  checkDatasets();
  const cases = readDataset('test.jsonl', true);
  const report = { date: new Date().toISOString(), personality: PERSONALITY_VERSION, models: [] };
  for (const name of args) {
    const model = createModel({ mode: 'ollama', model: name, baseUrl: process.env.SAM_OLLAMA_URL || 'http://127.0.0.1:11434' });
    if (!(await model.status()).ready) {
      console.error(name + ' : modèle indisponible');
      report.models.push({ name, available: false });
      process.exitCode = 1;
      continue;
    }
    const results = [];
    for (const item of cases) {
      const start = performance.now();
      let stats;
      try {
        const reply = await model.reply(buildMessages([{ role: 'user', content: item.prompt }], []), s => { stats = s; });
        // Les mots attendus sont des indices à relire, sans note de qualité automatique.
        const checks = item.checks.map(pattern => ({ pattern, found: new RegExp(pattern, 'iu').test(reply) }));
        results.push({ prompt: item.prompt, criteria: item.criteria, reply, checks,
          elapsedSeconds: (performance.now() - start) / 1000, tokens: stats?.tokens, generationSeconds: stats?.seconds });
      } catch (error) {
        results.push({ prompt: item.prompt, error: error.message });
        process.exitCode = 1;
      }
    }
    report.models.push({ name, available: true, results });
    console.log(name + ' : ' + results.filter(r => !r.error).length + '/' + cases.length + ' réponses');
  }
  if (output) writeFileSync(output, JSON.stringify(report, null, 2), 'utf8');
  else console.log(JSON.stringify(report, null, 2));
}
