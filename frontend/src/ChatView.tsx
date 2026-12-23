import { useEffect, useRef, type Dispatch, type SetStateAction, type FormEvent, type KeyboardEvent } from 'react';
import { Icon } from './Icons';
import type { Chat } from './types';

interface Props {
  chat?: Chat; draft: string; setDraft: Dispatch<SetStateAction<string>>; send: (text: string) => void; remember: (text: string) => void;
  speak: (text: string) => void; stop: () => void; speaking: boolean;
  dictate: (callback: (text: string) => void) => void; listening: boolean;
}
export function ChatView(p: Props) {
  const { draft, setDraft } = p;
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; }, [p.chat?.messages, p.chat?.pending]);
  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!draft.trim() || p.chat?.pending) return;
    p.send(draft.trim()); setDraft('');
  }
  function key(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  }
  return <section className="view chat-view">
    <div className="chat-scroll" ref={scroll}>
      {!p.chat?.messages.length ? <div className="welcome">
        <div className="orb"><svg className="orb-lines" viewBox="0 0 144 144" aria-hidden="true">
          <g fill="none" stroke="#fff5"><ellipse cx="72" cy="72" rx="56" ry="22" transform="rotate(-35 72 72)" />
            <ellipse cx="72" cy="72" rx="56" ry="22" transform="rotate(35 72 72)" /></g></svg></div>
        <div className="eyebrow"><span /> VOTRE COMPAGNON IA</div>
        <h1>Bonjour, je suis <em>SAM.</em></h1>
        <p className="intro">Une intelligence artificielle personnelle pour discuter, réfléchir et avancer à vos côtés.</p>
        <div className="suggestions">
          {['Organiser ma journée', 'Comprendre une idée', 'Explorer des idées'].map((s, i) =>
            <button className="suggestion" key={s} onClick={() => p.send(s)}>
              <div className="suggest-icon"><Icon name={['chat', 'book', 'spark'][i]} /></div><strong>{s}</strong>
            </button>)}
        </div>
      </div> : <div className="messages">
        {p.chat.messages.map((m, i) => <div className={'message ' + m.role} key={i}>
          <div className="avatar">{m.role === 'user' ? 'Vous' : 'S'}</div>
          <div className="bubble"><div>{m.content}</div><div className="message-actions">
            {m.role === 'user' ? <button className="text-button" onClick={() => p.remember(m.content)}>Ajouter à la mémoire</button> :
              <button className="text-button" onClick={() => p.speak(m.content)}>Écouter</button>}
          </div></div>
        </div>)}
        {p.chat.pending && <p className="empty-recent">SAM prépare sa réponse…</p>}
      </div>}
    </div>
    <div className="composer-wrap"><form className="composer" onSubmit={submit}>
      <textarea aria-label="Votre message" rows={1} maxLength={6000} placeholder="Écrivez un message à SAM…"
        value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={key} />
      <button type="button" className="voice-control" aria-label={p.listening ? 'Arrêter la dictée' : 'Commencer la dictée'}
        aria-pressed={p.listening} onClick={() => p.dictate(text => setDraft(d => (d.trimEnd() + (d.trim() ? ' ' : '') + text).slice(0, 6000)))}><Icon name="mic" /></button>
      {p.speaking && <button className="voice-control" type="button" aria-label="Arrêter la lecture" onClick={p.stop}>■</button>}
      <button className="send" type="submit" aria-label="Envoyer le message" disabled={p.chat?.pending}><Icon name="send" /></button>
    </form><div className="composer-note">Entrée pour envoyer <span>·</span> Maj + Entrée pour une nouvelle ligne <span>·</span> SAM est une IA</div></div>
  </section>;
}
