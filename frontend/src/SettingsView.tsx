import { useState } from 'react';
import { api } from './api';
import { importSnapshot } from './transfer';
import type { Snapshot, Status } from './types';
import type { useVoice } from './useVoice';

interface Props {
  wake: boolean; setWake: (on: boolean) => void;
  voice: ReturnType<typeof useVoice>; status: Status | null; refreshStatus: () => Promise<void>;
  history: boolean; setHistory: (value: boolean) => void; clearHistory: () => Promise<void>;
  refreshData: () => Promise<void>; notify: (message: string) => void; busy: boolean;
}
export function SettingsView(p: Props) {
  const [includeHistory, setIncludeHistory] = useState(false);
  const [working, setWorking] = useState(false);
  const { prefs, setPrefs } = p.voice;
  async function history(value: boolean) {
    try { await api('history', 'PUT', { enabled: value }); p.setHistory(value); p.notify('Réglage enregistré.'); }
    catch (e) { p.notify((e as Error).message); }
  }
  async function exportData() {
    try {
      const data = await api<Snapshot>('transfer');
      if (!includeHistory) data.conversations = [];
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'sam-transfer-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); p.notify('Fichier de transfert préparé.');
    } catch (e) { p.notify((e as Error).message); }
  }
  async function importData(file?: File) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as Snapshot;
      if (!data || data.version !== 1 || !Array.isArray(data.memories) || !Array.isArray(data.conversations)) throw new Error('Fichier SAM non reconnu.');
      if (p.busy) { p.notify('Attendez la fin de la réponse en cours.'); return; }
      if (!window.confirm('Importer ' + data.memories.length + ' souvenir(s) et ' + data.conversations.length + ' conversation(s) ? Les conflits seront ignorés.')) return;
      setWorking(true);
      const result = await importSnapshot(data);
      await p.refreshData();
      p.notify('Import terminé. Ajouts : ' + result.added + ', fusions : ' + result.merged + ', conflits : ' + result.conflict + '.');
    } catch (e) { p.notify('Import interrompu : ' + (e as Error).message + ' Certains éléments peuvent déjà être importés.'); }
    finally { setWorking(false); }
  }
  return <section className="view content-view"><div className="content-inner">
    <div className="eyebrow"><span /> ESPACE PERSONNEL</div><h1>Réglages</h1>
    <div className="panel settings-panel"><h2>Moteur de conversation</h2>
      <p>{p.status ? p.status.label + ' · ' + p.status.model : 'Serveur indisponible'}</p>
      <button className="secondary" onClick={() => void p.refreshStatus()}>Actualiser l’état</button></div>
    <div className="panel settings-panel"><h2>Historique</h2><p>Choisissez si les prochains échanges sont enregistrés.</p>
      <label><input type="checkbox" checked={p.history} onChange={e => void history(e.target.checked)} /> Enregistrer les prochaines conversations</label>
      <button className="secondary" disabled={p.busy} onClick={() => void p.clearHistory()}>Supprimer tout l’historique</button></div>
    <div className="panel settings-panel"><h2>Transfert entre appareils</h2>
      <label><input type="checkbox" checked={includeHistory} onChange={e => setIncludeHistory(e.target.checked)} /> Inclure aussi les conversations</label>
      <button className="secondary" disabled={working} onClick={() => void exportData()}>Exporter</button>
      <label>Importer un fichier SAM <input type="file" accept=".json,application/json" disabled={working}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void importData(file); }} /></label>
      <p>Les suppressions et modifications de souvenirs ne sont pas propagées. Gardez les fichiers exportés dans un endroit privé.</p></div>
    <div className="panel settings-panel"><h2>Voix</h2>
      <label htmlFor="voice">Voix de lecture</label>
      <select id="voice" value={prefs.voice} onChange={e => setPrefs({ ...prefs, voice: e.target.value })}>
        <option value="piper">Piper · rapide, sur le processeur</option>
        <option value="Serena">Serena · chaleureuse et douce</option>
        <option value="Vivian">Vivian · claire et vive</option>
        <option value="Ryan">Ryan · masculine, dynamique</option>
        <option value="Aiden">Aiden · masculine, claire</option>
        <option value="Uncle_Fu">Uncle Fu · masculine, grave</option>
      </select>
      <label htmlFor="rate">Vitesse {prefs.rate}×</label>
      <input id="rate" type="range" min="0.7" max="1.5" step="0.1" value={prefs.rate} onChange={e => setPrefs({ ...prefs, rate: +e.target.value })} />
      <label><input type="checkbox" checked={prefs.auto} onChange={e => setPrefs({ ...prefs, auto: e.target.checked })} /> Lire automatiquement les réponses</label>
      <label><input type="checkbox" checked={prefs.online} onChange={e => setPrefs({ ...prefs, online: e.target.checked })} /> Autoriser le service vocal du navigateur (utile seulement sans Whisper)</label>
      <label><input type="checkbox" checked={p.wake} onChange={e => p.setWake(e.target.checked)} /> Activer « Hey SAM » (le micro écoute tant que la page Conversations est ouverte)</label>
      <p>La lecture utilise Piper ou Qwen3-TTS, en local, selon la voix choisie. Le bouton micro dicte une phrase; le bouton avec l’onde démarre une conversation mains libres. « Hey SAM » reste désactivé tant que tu ne coches pas l’option ci-dessus. Si Whisper est installé, la transcription se fait sur ce PC. Sinon, SAM utilise la reconnaissance du navigateur, locale ou en ligne selon l’option ci-dessus.</p>
      <button className="secondary" disabled={p.voice.speaking} aria-busy={p.voice.speaking}
        onClick={() => p.voice.speak('Bonjour, je suis SAM. Voici un exemple de ma voix.')}>{p.voice.speaking ? 'Génération ou lecture en cours…' : 'Écouter un exemple'}</button>{' '}
      <button className="secondary" onClick={p.voice.stop}>Arrêter la lecture</button>
    </div>
  </div></section>;
}
