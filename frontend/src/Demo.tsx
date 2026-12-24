import { useEffect, useState } from 'react';
import { SamOrb } from './SamOrb';

export const isDemoRequest = (text: string) => /^\s*(?:sam[\s,]*)?(?:lance\s+(?:la\s+)?)?d[ée]mo[\s.!]*$/i.test(text);

// Contenu écrit à l'avance : aucune donnée personnelle n'est affichée.
const STEPS = [
  { title: 'Conversation', say: 'Vous me posez une question et je réponds.', items: ['Vous : explique-moi la photosynthèse.', 'SAM : les plantes transforment la lumière en énergie.'] },
  { title: 'Mémoire', say: 'Je retiens ce que vous me demandez de retenir.', items: ['Exemple : « Je préfère les réponses courtes »', 'Modifiable et supprimable'] },
  { title: 'Historique', say: 'Vos conversations restent disponibles sur cet ordinateur.', items: ['Recherche', 'Conversations épinglées'] },
  { title: 'Voix', say: 'Vous pouvez aussi me parler.', items: ['Bouton conversation vocale', '« Hey SAM », à activer dans les réglages'] },
  { title: 'Bientôt', say: 'Les rappels et l’agenda ne sont pas encore disponibles.', items: ['Rappels', 'Agenda'] }
];

export function Demo({ close }: { close: () => void }) {
  const [index, setIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const step = STEPS[index];
  useEffect(() => {
    // Voix locale du système : immédiate, contrairement à Qwen.
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find(v => v.localService && /^fr[-_]/i.test(v.lang));
    if (synth && voice) {
      const utterance = new SpeechSynthesisUtterance(step.say);
      utterance.voice = voice; utterance.lang = voice.lang;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = utterance.onerror = () => setSpeaking(false);
      synth.speak(utterance);
    }
    const timer = index < STEPS.length - 1 ? setTimeout(() => setIndex(index + 1), 6000) : undefined;
    return () => { clearTimeout(timer); synth?.cancel(); setSpeaking(false); };
  }, [index]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close]);
  return <div className="demo" role="dialog" aria-modal="true" aria-label="Démonstration de SAM">
    <SamOrb state={speaking ? 'speaking' : 'idle'} size={360} />
    <div className="demo-panel" key={index} aria-live="polite">
      <small>Démonstration {index + 1} / {STEPS.length}</small>
      <h2>{step.title}</h2>
      <p>{step.say}</p>
      <ul>{step.items.map(item => <li key={item}>{item}</li>)}</ul>
      <button type="button" autoFocus onClick={() => index < STEPS.length - 1 ? setIndex(index + 1) : close()}>{index < STEPS.length - 1 ? 'Suivant' : 'Terminer'}</button>
      <button type="button" onClick={close}>Quitter</button>
    </div>
  </div>;
}
