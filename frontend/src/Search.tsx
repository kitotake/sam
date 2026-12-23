import { useState } from 'react';
import { Modal } from './Modal';
import type { Chat, Memory } from './types';

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function Search(p: { chats: Chat[]; memories: Memory[]; close: () => void; openChat: (id: string) => void; openMemory: () => void }) {
  const [query, setQuery] = useState('');
  const q = normalize(query);
  const chats = p.chats.filter(c => !q || normalize(c.title + ' ' + c.messages.map(m => m.content).join(' ')).includes(q)).slice(0, 8);
  const memories = p.memories.filter(m => m.status === 'active' && (!q || normalize(m.content).includes(q))).slice(0, 8);
  return <Modal title="Rechercher" close={p.close}>
    <label htmlFor="search">Conversations et souvenirs</label>
    <input id="search" autoFocus type="search" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="search-results">
      {!!chats.length && <div className="search-group">Conversations</div>}
      {chats.map(c => <button key={c.id} className="search-result" onClick={() => { p.openChat(c.id); p.close(); }}>{c.title}</button>)}
      {!!memories.length && <div className="search-group">Souvenirs</div>}
      {memories.map(m => <button key={m.id} className="search-result" onClick={() => { p.openMemory(); p.close(); }}>{m.content}</button>)}
      {!chats.length && !memories.length && <p>Aucun résultat.</p>}
    </div>
  </Modal>;
}
