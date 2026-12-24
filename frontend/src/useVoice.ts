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
    const defaults = { voice: 'Serena', rate: 1, pitch: 1, auto: false, online: false };
    try { const saved = JSON.parse(localStorage.getItem('sam-voice') || '{}');
      const voices = ['Serena', 'Vivian', 'Uncle_Fu', 'Dylan', 'Eric', 'Ryan', 'Aiden', 'Ono_Anna', 'Sohee'];
      return { ...defaults, ...saved, voice: voices.includes(saved.voice) ? saved.voice : defaults.voice }; }
    catch { return defaults; }
  });
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const audioSource = useRef<AudioBufferSourceNode | null>(null);
  const speechRequest = useRef<AbortController | null>(null);
  useEffect(() => { try { localStorage.setItem('sam-voice', JSON.stringify(prefs)); } catch { /* stockage indisponible */ } }, [prefs]);
  const stopListening = useCallback(() => {
    const active = recognition.current; recognition.current = null;
    active?.abort(); setListening(false);
  }, []);
  const stop = useCallback(() => {
    speechRequest.current?.abort(); speechRequest.current = null;
    if (audioSource.current) {
      audioSource.current.onended = null;
      try { audioSource.current.stop(); } catch { /* source déjà arrêté */ }
      audioSource.current.disconnect(); audioSource.current = null;
    }
    if (audioContext.current) {
      const context = audioContext.current; audioContext.current = null;
      void context.close().catch(() => undefined);
    }
    setSpeaking(false);
  }, []);
  useEffect(() => () => { recognition.current?.abort(); }, []);
  async function speak(text: string) {
    stopListening(); stop();
    const controller = new AbortController(); speechRequest.current = controller;
    setSpeaking(true);
    try {
      // Déverrouiller la sortie audio pendant le clic, avant l'attente de Qwen3-TTS.
      const context = new AudioContext(); audioContext.current = context;
      const ready = context.resume();
      const response = await fetch('/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: prefs.voice }), signal: controller.signal });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Qwen3-TTS est indisponible.');
      }
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (speechRequest.current !== controller || audioContext.current !== context) return;
      await ready;
      if (speechRequest.current !== controller || audioContext.current !== context) return;
      if (context.state !== 'running') throw new Error('Le navigateur a bloqué la sortie audio. Clique de nouveau sur Écouter.');
      const source = context.createBufferSource(); audioSource.current = source;
      source.buffer = buffer; source.playbackRate.value = prefs.rate; source.connect(context.destination);
      source.onended = () => { if (audioSource.current === source) stop(); };
      source.start();
    } catch (error) {
      if (!controller.signal.aborted) notify((error as Error).message || 'Lecture impossible.');
      if (speechRequest.current === controller) stop();
    }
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
  return { prefs, setPrefs, listening, speaking, speak, stop, dictate, stopListening };
}
