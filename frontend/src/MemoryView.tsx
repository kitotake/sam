import { useState, type FormEvent } from 'react';
import { ApiError, api } from './api';
import { Modal } from './Modal';
import type { Memory } from './types';

interface Props { memories: Memory[]; initial: string; reload: () => Promise<void>; notify: (text: string) => void }
export function MemoryView({ memories, initial, reload, notify }: Props) {
  const [content, setContent] = useState(initial.slice(0, 1000));
  const [kind, setKind] = useState<'fact' | 'preference'>('fact');
  const [topic, setTopic] = useState('');
  const [editing, setEditing] = useState<Memory | null>(null);
  const [editText, setEditText] = useState('');
  async function add(event: FormEvent) {
    event.preventDefault();
    const save = (replace: boolean) => api('memories', 'POST', { content, kind, topic, replace });
    try {
      try { await save(false); }
      catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409) throw e;
        if (!window.confirm('Un souvenir existe déjà sur ce sujet. Le remplacer ?')) return;
        await save(true);
      }
      setContent(''); setTopic(''); await reload(); notify('Souvenir enregistré.');
    } catch (e) { notify((e as Error).message); }
  }
  async function update(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    try { await api('memories/' + editing.id, 'PUT', { content: editText }); setEditing(null); await reload(); notify('Souvenir modifié.'); }
    catch (e) { notify((e as Error).message); }
  }
  async function remove(item: Memory) {
    if (!window.confirm('Supprimer ce souvenir ?')) return;
    try { await api('memories/' + item.id, 'DELETE'); await reload(); notify('Souvenir supprimé.'); }
    catch (e) { notify((e as Error).message); }
  }
  return <section className="view content-view"><div className="content-inner">
    <div className="eyebrow"><span /> ESPACE PERSONNEL</div><h1>Mémoire</h1>
    <p>Choisissez les informations que SAM pourra retrouver dans les conversations.</p>
    <form className="panel memory-form" onSubmit={add}>
      <label htmlFor="memory-content">Ajouter un souvenir</label>
      <textarea id="memory-content" required maxLength={1000} value={content} onChange={e => setContent(e.target.value)} />
      <label htmlFor="memory-kind">Catégorie</label>
      <select id="memory-kind" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
        <option value="fact">Information</option><option value="preference">Préférence</option></select>
      <label htmlFor="memory-topic">Sujet facultatif</label>
      <input id="memory-topic" maxLength={80} value={topic} onChange={e => setTopic(e.target.value)} />
      <button className="primary" type="submit">Enregistrer ce souvenir</button>
    </form>
    {!memories.length && <p>Aucun souvenir enregistré pour le moment.</p>}
    {memories.map(m => <article className="memory-item" key={m.id}>
      <p>{m.content}</p><small>{m.kind === 'preference' ? 'Préférence' : 'Information'} · {m.origin === 'inferred' ? 'Déduite' : 'Explicite'}
        {m.topic && ' · ' + m.topic}{m.status === 'replaced' && ' · remplacée'}</small>
      <div className="actions"><button className="text-button" onClick={() => { setEditing(m); setEditText(m.content); }}>Modifier</button>
        <button className="text-button" onClick={() => void remove(m)}>Supprimer</button></div>
    </article>)}
    {editing && <Modal title="Modifier le souvenir" close={() => setEditing(null)}>
      <form onSubmit={update}><label htmlFor="edit-memory">Contenu</label>
        <textarea id="edit-memory" required maxLength={1000} value={editText} onChange={e => setEditText(e.target.value)} />
        <div className="actions"><button className="dialog-action">Enregistrer</button></div></form>
    </Modal>}
  </div></section>;
}
