import { useCallback, useEffect, useRef, useState } from 'react';

interface RecognitionEvent { resultIndex: number; results: ArrayLike<{ isFinal: boolean; [index: number]: { transcript: string } }> }
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; abort(): void;
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
interface Preferences { voice: string; rate: number; pitch: number; auto: boolean; online: boolean }

export function useVoice(notify: (message: string) => void) {
  const [prefs, setPrefs] = useState<Preferences>(() => {
    const defaults = { voice: '', rate: 1, pitch: 1, auto: false, online: false };
    try { return { ...defaults, ...JSON.parse(localStorage.getItem('sam-voice') || '{}') }; }
    catch { return defaults; }
  });
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices().filter(v => v.localService && /^fr(?:-|_)/i.test(v.lang)));
    load(); speechSynthesis.addEventListener('voiceschanged', load);
    return () => { speechSynthesis.removeEventListener('voiceschanged', load); speechSynthesis.cancel(); };
  }, []);
  useEffect(() => { try { localStorage.setItem('sam-voice', JSON.stringify(prefs)); } catch { /* stockage indisponible */ } }, [prefs]);
  const stopListening = useCallback(() => {
    const active = recognition.current; recognition.current = null;
    active?.abort(); setListening(false);
  }, []);
  const stop = useCallback(() => {
    utterance.current = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    setSpeaking(false);
  }, []);
  useEffect(() => () => { recognition.current?.abort(); }, []);
  function speak(text: string) {
    const voice = voices.find(v => v.voiceURI === prefs.voice) || voices[0];
    if (!voice || !('speechSynthesis' in window)) { notify('Aucune voix française locale disponible.'); return; }
    stopListening(); stop();
    const current = new SpeechSynthesisUtterance(text);
    current.voice = voice; current.lang = voice.lang; current.rate = prefs.rate; current.pitch = prefs.pitch;
    utterance.current = current; setSpeaking(true);
    current.onend = current.onerror = () => {
      if (utterance.current === current) { utterance.current = null; setSpeaking(false); }
    };
    speechSynthesis.speak(current);
  }
  function dictate(onText: (text: string) => void) {
    if (recognition.current) { stopListening(); return; }
    const Constructor = (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) { notify('La dictée est indisponible dans ce navigateur.'); return; }
    const session = new Constructor();
    if (!prefs.online) {
      if (!('processLocally' in session)) { notify('Autorisez le service vocal du navigateur dans les réglages pour utiliser la dictée.'); return; }
      session.processLocally = true;
    }
    stop(); session.lang = 'fr-FR'; session.continuous = false; session.interimResults = false;
    session.onresult = event => {
      if (recognition.current !== session) return;
      let text = '';
      for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) text += event.results[i][0].transcript;
      if (text.trim()) onText(text.trim());
    };
    session.onend = () => { if (recognition.current === session) { recognition.current = null; setListening(false); } };
    session.onerror = event => {
      if (recognition.current === session) { recognition.current = null; setListening(false); notify('Dictée indisponible : ' + event.error); }
    };
    recognition.current = session; setListening(true);
    try { session.start(); } catch { stopListening(); notify('Impossible de démarrer la dictée.'); }
  }
  return { prefs, setPrefs, voices, listening, speaking, speak, stop, dictate, stopListening };
}
