import { useCallback, useEffect, useRef, useState } from 'react';
import { splitText } from './speech';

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
  const analyser = useRef<AnalyserNode | null>(null);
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
    analyser.current = null;
    if (audioContext.current) {
      const context = audioContext.current; audioContext.current = null;
      void context.close().catch(() => undefined);
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);
  useEffect(() => () => { recognition.current?.abort(); stop(); }, [stop]);
  // Volume de la voix de SAM, de 0 à 1 ; -1 quand il n'est pas mesurable.
  const getLevel = useCallback(() => {
    const node = analyser.current;
    if (!node) return -1;
    const data = new Uint8Array(node.fftSize);
    node.getByteTimeDomainData(data);
    const power = data.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / data.length;
    return Math.min(1, Math.sqrt(power) * 4);
  }, []);
  // Secours : une voix française installée sur l'appareil.
  function browserSpeak(parts: string[], controller: AbortController) {
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
    const voice = synth?.getVoices().find(v => v.localService && /^fr[-_]/i.test(v.lang));
    if (!synth || !voice) return false;
    parts.forEach((part, i) => {
      const utterance = new SpeechSynthesisUtterance(part);
      utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = prefs.rate;
      if (i === parts.length - 1) utterance.onend = utterance.onerror = () => { if (speechRequest.current === controller) stop(); };
      synth.speak(utterance);
    });
    return true;
  }
  async function speak(text: string) {
    stopListening(); stop();
    const parts = splitText(text);
    if (!parts.length) return;
    const controller = new AbortController(); speechRequest.current = controller;
    const current = () => speechRequest.current === controller;
    setSpeaking(true);
    let started = 0;
    try {
      // Déverrouiller la sortie audio pendant le clic, avant l'attente de Qwen3-TTS.
      const context = new AudioContext(); audioContext.current = context;
      const ready = context.resume();
      const gain = context.createGain();
      gain.gain.value = 2;
      const node = context.createAnalyser(); node.fftSize = 256;
      gain.connect(node); node.connect(context.destination);
      const load = async (part: string) => {
        const response = await fetch('/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: part, voice: prefs.voice }), signal: controller.signal });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || 'Qwen3-TTS est indisponible.');
        }
        return context.decodeAudioData(await response.arrayBuffer());
      };
      let next = load(parts[0]);
      for (let i = 0; i < parts.length; i++) {
        const buffer = await next;
        await ready;
        if (!current()) return;
        if (context.state !== 'running') throw new Error('Le navigateur a bloqué la sortie audio. Clique de nouveau sur Écouter.');
        const source = context.createBufferSource(); audioSource.current = source;
        source.buffer = buffer; source.playbackRate.value = prefs.rate; source.connect(gain);
        const ended = new Promise<void>(resolve => { source.onended = () => resolve(); });
        analyser.current = node; source.start(); started++;
        // Préparer la suite pendant la lecture du morceau en cours.
        if (i + 1 < parts.length) { next = load(parts[i + 1]); next.catch(() => undefined); }
        await ended;
        analyser.current = null;
        if (!current()) return;
      }
      stop();
    } catch (error) {
      if (!current()) return;
      if (!started && browserSpeak(parts, controller)) { notify('Qwen3-TTS indisponible : voix du navigateur utilisée.'); return; }
      notify((error as Error).message || 'Lecture impossible.');
      stop();
    }
  }
  function dictate(onText: (text: string) => void, onError?: () => void) {
    if (recognition.current) { stopListening(); return; }
    const Constructor = (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) { notify('La dictée est indisponible dans ce navigateur.'); onError?.(); return; }
    const session = new Constructor();
    if (!prefs.online) {
      if (!('processLocally' in session)) { notify('Autorisez le service vocal du navigateur dans les réglages pour utiliser la dictée.'); onError?.(); return; }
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
      if (recognition.current !== session) return;
      recognition.current = null; setListening(false);
      // En conversation, un silence n'est pas une erreur : on réécoutera.
      if (onError && event.error === 'no-speech') return;
      notify('Dictée indisponible : ' + event.error); onError?.();
    };
    recognition.current = session; setListening(true);
    try { session.start(); } catch { stopListening(); notify('Impossible de démarrer la dictée.'); onError?.(); }
  }
  return { prefs, setPrefs, listening, speaking, speak, stop, dictate, stopListening, getLevel };
}
