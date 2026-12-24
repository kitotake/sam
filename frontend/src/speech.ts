// Découpe une réponse en morceaux courts : lecture plus tôt, et pas de limite de longueur.
export function splitText(text: string, max = 120): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]*\s*|[.!?…]+\s*/g) || [];
  const parts: string[] = [];
  let current = '';
  const flush = () => { if (current.trim()) parts.push(current.trim()); current = ''; };
  for (let sentence of sentences) {
    if (current.length + sentence.length > max) flush();
    while (sentence.length > max) {
      const space = sentence.lastIndexOf(' ', max);
      const cut = space > 0 ? space : max;
      parts.push(sentence.slice(0, cut).trim());
      sentence = sentence.slice(cut).trimStart();
    }
    current += sentence;
  }
  flush();
  return parts;
}
