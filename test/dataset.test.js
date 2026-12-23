import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDatasets, readDataset } from '../scripts/check-dataset.js';

test('les ensembles de données sont distincts et complets', () => {
  const counts = checkDatasets();
  assert.ok(counts['entraînement'] >= 50);
  assert.ok(counts.validation >= 10);
  assert.ok(counts.test >= 16);
});

test('les critères du jeu de test sont utilisables', () => {
  for (const row of readDataset('test.jsonl', true))
    for (const pattern of row.checks) assert.doesNotThrow(() => new RegExp(pattern, 'iu'));
});
