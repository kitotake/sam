import { describe, expect, it } from 'vitest';
import { splitText } from '../src/speech';

describe('splitText', () => {
  it('garde tout le texte en morceaux courts', () => {
    const text = 'Une phrase assez simple. Une autre ! Et une question ? '.repeat(200) + 'mot '.repeat(300);
    const parts = splitText(text);
    expect(parts.every(p => p.length > 0 && p.length <= 120)).toBe(true);
    expect(parts.join(' ').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  });
  it('coupe aussi un bloc sans espace et ignore le vide', () => {
    expect(splitText('a'.repeat(900)).map(p => p.length)).toEqual([120, 120, 120, 120, 120, 120, 120, 60]);
    expect(splitText('   ')).toEqual([]);
  });
});
