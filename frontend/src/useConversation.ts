import { useEffect, useRef, useState } from 'react';

export interface ConversationVoice {
  listening: boolean; speaking: boolean;
  dictate: (onText: (text: string) => void, onError?: () => void) => void;
  stop: () => void; stopListening: () => void;
}

const WAKE = /(?:^|\s)(?:hey|hé|hè|eh|ok|salut)[\s,]+(?:sam|sâm|same)(?![\p{L}])[\s,.!?]*/iu;
// Renvoie ce qui suit « Hey SAM » (éventuellement vide), ou null sans mot d'activation.
export function afterWakeWord(text: string) {
  const match = WAKE.exec(text);
  return match ? text.slice(match.index + match[0].length).trim() : null;
}

export function useConversation(voice: ConversationVoice, options: { send: (text: string) => void; busy: boolean; visible: boolean; notify: (message: string) => void }) {
  const [talking, setTalking] = useState(false);
  const [wake, setWake] = useState(false); // jamais mémorisé : le micro ne s'arme pas tout seul
  const silent = useRef(0);
  const talkingRef = useRef(talking); talkingRef.current = talking;
  const latest = useRef({ voice, options }); latest.current = { voice, options };

  function end(message?: string) {
    talkingRef.current = false; setTalking(false);
    latest.current.voice.stopListening(); latest.current.voice.stop();
    if (message) latest.current.options.notify(message);
  }
  function begin() { silent.current = 0; talkingRef.current = true; setTalking(true); }

  function heard(text: string) {
    silent.current = 0;
    if (talkingRef.current) { latest.current.options.send(text); return; }
    const rest = afterWakeWord(text);
    if (rest === null) return; // hors conversation, tout le reste est ignoré
    begin();
    if (rest) latest.current.options.send(rest);
  }

  useEffect(() => { if (!options.visible && talkingRef.current) end(); }, [options.visible]);

  // Alternance : on écoute seulement quand SAM ne réfléchit pas et ne parle pas.
  useEffect(() => {
    if ((!talking && !wake) || !options.visible || options.busy || voice.speaking || voice.listening) return;
    const timer = setTimeout(() => {
      if (talking && ++silent.current > 5) { end('Conversation terminée après un silence.'); return; }
      latest.current.voice.dictate(heard, () => { setWake(false); end(); });
    }, 400);
    return () => clearTimeout(timer);
  }, [talking, wake, options.visible, options.busy, voice.speaking, voice.listening]);

  return {
    talking, talkingRef, wake,
    toggle: () => { if (talking) end(); else { latest.current.voice.stopListening(); latest.current.voice.stop(); begin(); } },
    setWake: (on: boolean) => { setWake(on); if (!on && !talkingRef.current) latest.current.voice.stopListening(); }
  };
}
