import { HttpError } from './errors.js';

export function createModel({ mode = 'demo', model = 'qwen3:4b-instruct-2507-q4_K_M', baseUrl = 'http://127.0.0.1:11434', fetchImpl = fetch } = {}) {
  if (!['demo', 'ollama'].includes(mode)) throw new Error('Mode SAM inconnu.');
  return {
    mode, model,
    async status() {
      if (mode === 'demo') return { mode, model, ready: true, label: 'Démonstration' };
      try {
        const response = await fetchImpl(baseUrl + '/api/tags', { signal: AbortSignal.timeout(3500) });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const expected = model.includes(':') ? model : model + ':latest';
        const ready = Array.isArray(data.models) && data.models.some(m =>
          [m.name, m.model].some(name => name === model || name === expected));
        return { mode, model, ready, label: ready ? 'Modèle local prêt' : 'Modèle absent' };
      } catch {
        return { mode, model, ready: false, label: 'Ollama indisponible' };
      }
    },
    async reply(messages, onStats) {
      if (mode === 'demo') {
        const last = messages.at(-1)?.content || '';
        const greeting = /^(salut|bonjour|coucou|hello)[ !?.]*$/i.test(last.trim());
        return greeting
          ? 'Salut ! Je suis SAM. Que souhaites-tu explorer aujourd’hui ?'
          : 'Je fonctionne en mode démonstration. Pour une réponse générée à ta demande, connecte un modèle Ollama comme indiqué dans les réglages.';
      }
      let response;
      try {
        response = await fetchImpl(baseUrl + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages, stream: false, think: false, options: { num_ctx: 4096 } }),
          signal: AbortSignal.timeout(180000)
        });
      } catch (error) {
        if (error.name === 'TimeoutError') throw new HttpError(504, 'Le modèle local met trop de temps à répondre.');
        throw new HttpError(503, 'Ollama ne répond pas. Vérifie que le moteur local est démarré.');
      }
      if (!response.ok) throw new HttpError(502, 'Le modèle local est indisponible. Vérifie son installation dans Ollama.');
      const data = await response.json().catch(() => ({}));
      if (typeof data.message?.content !== 'string' || !data.message.content.trim())
        throw new HttpError(502, 'Le modèle a renvoyé une réponse vide ou illisible.');
      onStats?.({ tokens: data.eval_count, seconds: data.eval_duration / 1e9 });
      return data.message.content.trim();
    }
  };
}
