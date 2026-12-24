import { describe, expect, it } from 'vitest';
import { isDemoRequest } from '../src/Demo';

describe('commande de démonstration', () => {
  it('reconnaît seulement la commande', () => {
    for (const text of ['SAM, démo', 'demo', 'lance la démo !']) expect(isDemoRequest(text)).toBe(true);
    for (const text of ['explique une démonstration', 'démo du produit à préparer']) expect(isDemoRequest(text)).toBe(false);
  });
});
