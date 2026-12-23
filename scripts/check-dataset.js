import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../training/', import.meta.url);
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

export function readDataset(name, evaluation = false) {
  const file = new URL(name, root);
  return readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((line, index) => {
    let row;
    try { row = JSON.parse(line); } catch { throw new Error(name + ' ligne ' + (index + 1) + ' invalide'); }
    const fields = evaluation ? ['prompt', 'criteria'] : ['user', 'assistant'];
    if (!fields.every(key => typeof row[key] === 'string' && row[key].trim()))
      throw new Error(name + ' ligne ' + (index + 1) + ' incomplète');
    if (evaluation && (!Array.isArray(row.checks) || !row.checks.every(c => typeof c === 'string')))
      throw new Error(name + ' critères invalides');
    return row;
  });
}

export function checkDatasets() {
  const groups = [
    ['entraînement', [...readDataset('train.jsonl'), ...readDataset('train-extra.jsonl')]],
    ['validation', [...readDataset('validation.jsonl'), ...readDataset('validation-extra.jsonl')]],
    ['test', readDataset('test.jsonl', true)]
  ];
  const seen = new Map();
  for (const [group, rows] of groups) {
    for (const row of rows) {
      const key = normalize(row.user ?? row.prompt);
      if (seen.has(key)) throw new Error('Demande répétée : ' + seen.get(key) + ' et ' + group);
      seen.set(key, group);
    }
  }
  return Object.fromEntries(groups.map(([group, rows]) => [group, rows.length]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  console.log(checkDatasets());
