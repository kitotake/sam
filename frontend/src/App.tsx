import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { ChatView } from './ChatView';
import { Icon } from './Icons';
import { MemoryView } from './MemoryView';
import { Search } from './Search';
import { SettingsView } from './SettingsView';
import { Sidebar } from './Sidebar';
import { useVoice } from './useVoice';
import { useConversation } from './useConversation';
import { Demo, isDemoRequest } from './Demo';
import type { Chat, Memory, Status, View } from './types';

export function App() {
  const [view, setView] = useState<View>('chat');
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [chats, setChats] = useState<Chat[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const activeRef = useRef(active);
  activeRef.current = active;
  const [memories, setMemories] = useState<Memory[]>([]);
  const [history, setHistory] = useState(true);
  const [status, setStatus] = useState<Status | null>(null);
  const [search, setSearch] = useState(false);
  const [initialMemory, setInitialMemory] = useState('');
  const [memoryVersion, setMemoryVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [demo, setDemo] = useState(false);
  const [action, setAction] = useState<{ id: string; label: string } | null>(null);
  const [reminder, setReminder] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((message: string) => {
    setNotice(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 4500);
  }, []);
  useEffect(() => {
    const check = () => void api<{ reminders?: { text: string }[] }>('reminders/due', 'POST', {})
      .then(data => { if (data?.reminders?.length) setReminder(old => [old, ...data.reminders!.map(r => r.text)].filter(Boolean).join(' · ')); })
      .catch(() => undefined);
    check();
    const interval = setInterval(check, 20000);
    return () => clearInterval(interval);
  }, []);
  async function answer(accept: boolean) {
    const item = action;
    setAction(null);
    if (!item) return;
    try { notify((await api<{ reply: string }>('actions/' + item.id, 'POST', { accept })).reply); }
    catch (e) { notify((e as Error).message); }
  }
  const voice = useVoice(notify);
  const current = chats.find(c => c.id === active);
  const busy = chats.some(c => c.pending);
  const conversation = useConversation(voice, { send: text => void send(text), busy: !!current?.pending, visible: view === 'chat' && !demo, notify });

  const reloadMemories = useCallback(async () => { setMemories(await api<Memory[]>('memories')); }, []);
  const refreshStatus = useCallback(async () => {
    try { setStatus(await api<Status>('status')); } catch { setStatus(null); }
  }, []);
  const refreshData = useCallback(async () => {
    const data = await api<{ enabled: boolean; conversations: Chat[] }>('conversations');
    setHistory(data.enabled);
    setChats(old => {
      const incoming = data.conversations.map(c => ({ ...c, saved: true }));
      const ids = new Set(incoming.map(c => c.id));
      return [...old.filter(c => !c.saved && !ids.has(c.id)), ...incoming];
    });
    await reloadMemories();
  }, [reloadMemories]);
  useEffect(() => {
    void refreshData().catch(e => notify((e as Error).message));
    void refreshStatus();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [refreshData, refreshStatus, notify]);
  useEffect(() => {
    function key(e: globalThis.KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  function navigate(next: View) {
    if (next !== 'chat') voice.stopListening();
    if (next !== 'memories') setInitialMemory('');
    setView(next);
    if (window.matchMedia('(max-width: 760px)').matches) setCollapsed(true);
  }
  function newChat() { voice.stopListening(); setDraft(''); setActive(null); navigate('chat'); }
  function openChat(id: string) { voice.stopListening(); setDraft(''); setActive(id); navigate('chat'); }
  function remember(text: string) {
    setInitialMemory(text.slice(0, 1000)); setMemoryVersion(v => v + 1); navigate('memories');
  }
  async function send(text: string) {
    if (isDemoRequest(text)) { voice.stop(); setDraft(''); setDemo(true); return; }
    voice.stopListening();
    const id = active || crypto.randomUUID();
    if (current?.pending) return;
    const chat: Chat = current || { id, title: text.slice(0, 32) + (text.length > 32 ? '…' : ''), pinned: false, messages: [] };
    const messages = [...chat.messages, { role: 'user' as const, content: text }];
    const pending = { ...chat, messages, pending: true };
    setActive(id);
    setChats(old => [pending, ...old.filter(c => c.id !== id)]);
    try {
      const result = await api<{ reply: string; saved: boolean; action?: { id: string; label: string } }>('chat', 'POST', {
        conversationId: id, messages: messages.slice(-20).map(m => ({ ...m, content: m.role === 'assistant' ? m.content.slice(-20000) : m.content }))
      });
      setChats(old => old.map(c => c.id === id ? { ...c, saved: result.saved || c.saved, pending: false,
        messages: [...messages, { role: 'assistant', content: result.reply }] } : c));
      setAction(result.action || null);
      if (result.saved && chat.pinned) {
        try { await api('conversations/' + id, 'PUT', { pinned: true }); } catch (e) { notify((e as Error).message); }
      }
      if ((voice.prefs.auto || conversation.talkingRef.current) && activeRef.current === id) voice.speak(result.reply);
    } catch (e) {
      setChats(old => old.map(c => c.id === id ? { ...c, messages: chat.messages, pending: false } : c)
        .filter(c => c.id !== id || c.messages.length > 0));
      if (activeRef.current === id) setDraft(text);
      notify((e as Error).message);
    }
  }
  async function pin(chat: Chat) {
    if (chat.pending) return;
    try {
      if (chat.saved) await api('conversations/' + chat.id, 'PUT', { pinned: !chat.pinned });
      setChats(old => old.map(c => c.id === chat.id ? { ...c, pinned: !chat.pinned } : c));
      notify(chat.pinned ? 'Conversation désépinglée.' : 'Conversation épinglée.');
    } catch (e) { notify((e as Error).message); }
  }
  async function remove(chat: Chat) {
    if (chat.pending || !window.confirm('Supprimer cette conversation ?')) return;
    try {
      if (chat.saved) await api('conversations/' + chat.id, 'DELETE');
      setChats(old => old.filter(c => c.id !== chat.id));
      if (active === chat.id) setActive(null);
    } catch (e) { notify((e as Error).message); }
  }
  async function clearHistory() {
    if (!window.confirm('Supprimer toutes les conversations ?')) return;
    try {
      await api('conversations', 'DELETE');
      setChats([]); setActive(null); notify('Historique supprimé.');
    } catch (e) { notify((e as Error).message); }
  }
  const title = { chat: 'Conversations', pinned: 'Épinglées', memories: 'Mémoire', settings: 'Réglages' }[view];
  return <div className={'shell' + (collapsed ? ' sidebar-collapsed' : '')}>
    <Sidebar collapsed={collapsed} toggle={() => setCollapsed(c => !c)} view={view} navigate={navigate} newChat={newChat}
      search={() => { setSearch(true); if (window.matchMedia('(max-width: 760px)').matches) setCollapsed(true); }}
      chats={chats.filter(c => c.messages.length > 0)} active={active} open={openChat}
      pin={c => void pin(c)} remove={c => void remove(c)} />
    <main className="main">
      <header className="topbar"><div className="breadcrumb">
        <button className="toolbar-button" aria-label="Afficher ou réduire la barre latérale" onClick={() => setCollapsed(c => !c)}><Icon name="sidebar" /></button>
        <strong>{title}</strong></div>
        <div className="header-actions"><button className="toolbar-button" aria-label="Rechercher" onClick={() => setSearch(true)}><Icon name="search" /></button>
          <div className={'status' + (status?.ready && status.mode !== 'demo' ? ' ready' : '')}><span className="status-dot" />{status?.label || 'Hors ligne'}</div></div>
      </header>
      {view === 'chat' && <ChatView chat={current} draft={draft} setDraft={setDraft} send={text => void send(text)} remember={remember}
        speak={voice.speak} stop={voice.stop} speaking={voice.speaking} dictate={voice.dictate} listening={voice.listening} getLevel={voice.getLevel}
        talking={conversation.talking} toggleTalk={conversation.toggle} />}
      {view === 'pinned' && <section className="view content-view"><div className="content-inner">
        <div className="eyebrow"><span /> ESPACE PERSONNEL</div><h1>Conversations épinglées</h1>
        {current && <button className="secondary" onClick={() => void pin(current)}>{current.pinned ? 'Désépingler' : 'Épingler'} la conversation actuelle</button>}
        {!chats.some(c => c.pinned) && <p>Aucune conversation épinglée pour le moment.</p>}
        {chats.filter(c => c.pinned).map(c => <div className="memory-item pinned-row" key={c.id}>
          <button className="text-button" onClick={() => openChat(c.id)}>{c.title}</button>
          <button className="text-button" onClick={() => void pin(c)}>Désépingler</button></div>)}
      </div></section>}
      {view === 'memories' && <MemoryView key={memoryVersion} memories={memories} initial={initialMemory}
        reload={reloadMemories} notify={notify} />}
      {view === 'settings' && <SettingsView wake={conversation.wake} setWake={conversation.setWake} voice={voice} status={status} refreshStatus={refreshStatus}
        history={history} setHistory={setHistory} clearHistory={clearHistory} refreshData={refreshData} notify={notify} busy={busy} />}
    </main>
    {search && <Search chats={chats} memories={memories} close={() => setSearch(false)} openChat={openChat}
      openMemory={() => navigate('memories')} />}
    {action && <div className="action-bar" role="alertdialog" aria-label="Confirmation d’action">
      <span>SAM attend votre accord : {action.label}</span>
      <button type="button" onClick={() => void answer(true)}>Confirmer</button>
      <button type="button" onClick={() => void answer(false)}>Annuler</button>
    </div>}
    {reminder && <div className="action-bar reminder" role="alert"><span>Rappel : {reminder}</span><button type="button" onClick={() => setReminder('')}>Vu</button></div>}
    {demo && <Demo close={() => setDemo(false)} />}
    {notice && <div className="notice" role="status">{notice}</div>}
  </div>;
}
