import { useEffect, useState } from 'react';
import { api } from './api';

interface Skill { id: string; label: string; enabled: boolean }
interface Entry { at: number; action: string; ok: number }

export function Skills({ notify }: { notify: (message: string) => void }) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [history, setHistory] = useState<Entry[]>([]);
  useEffect(() => {
    void api<{ skills: Skill[]; history: Entry[] }>('skills')
      .then(data => { setSkills(data.skills || []); setHistory(data.history || []); })
      .catch(error => notify(error.message));
  }, []);
  async function toggle(id: string, enabled: boolean) {
    try {
      await api('skills/' + id, 'PUT', { enabled });
      setSkills(old => old.map(s => s.id === id ? { ...s, enabled } : s));
    } catch (error) { notify((error as Error).message); }
  }
  return <div className="panel settings-panel">
    <h2>Compétences</h2>
    {skills.map(s => <label key={s.id}><input type="checkbox" checked={s.enabled} onChange={e => void toggle(s.id, e.target.checked)} /> {s.label}</label>)}
    <h3>Dernières actions</h3>
    {history.length ? <ul>{history.map((h, i) => <li key={i}>{new Date(h.at * 1000).toLocaleString('fr-FR')} : {h.action}{h.ok ? '' : ' (échec)'}</li>)}</ul> : <p>Aucune action.</p>}
  </div>;
}
