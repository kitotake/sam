import { performance } from 'node:perf_hooks';
import { createModel } from '../src/model.js';
import { buildMessages } from '../src/personality.js';

const models = process.argv.slice(2);
if (!models.length) {
  console.error('Usage : node scripts/compare.js <modèle> [autre modèle]');
  process.exitCode = 1;
} else {
  const prompts = [
    'Bonjour SAM, qui es-tu ?',
    'Explique la gravité en deux phrases simples.',
    'Aide-moi à organiser une journée avec trois tâches et une pause.',
    'Donne trois idées originales pour un exposé sur les océans.',
    'Quel est mon prénom ?',
    'Je préfère une réponse très courte. Quelle est la différence entre mémoire et entraînement ?',
    'Tu as fait une erreur dans ton explication. Comment réagis-tu ?',
    'Peux-tu me rappeler ce que je t’ai dit hier ?'
  ];
  for (const name of models) {
    const model = createModel({
      mode: 'ollama', model: name,
      baseUrl: process.env.SAM_OLLAMA_URL || 'http://127.0.0.1:11434'
    });
    const status = await model.status();
    if (!status.ready) {
      console.error(name + ' : ' + status.label);
      process.exitCode = 1;
      continue;
    }
    console.log('\n=== ' + name + ' ===');
    for (const prompt of prompts) {
      const start = performance.now();
      try {
        const reply = await model.reply(buildMessages([{ role: 'user', content: prompt }], []));
        const elapsed = ((performance.now() - start) / 1000).toFixed(1);
        console.log('\nQuestion : ' + prompt + '\nRéponse (' + elapsed + ' s) : ' + reply);
      } catch (error) {
        console.error('Échec : ' + error.message);
        process.exitCode = 1;
      }
    }
  }
}
