import { Icon } from './Icons';
import type { Chat, View } from './types';

interface Props {
  collapsed: boolean; toggle: () => void; view: View; navigate: (view: View) => void; newChat: () => void;
  search: () => void; chats: Chat[]; active: string | null; open: (id: string) => void;
  pin: (chat: Chat) => void; remove: (chat: Chat) => void;
}
const items: { view: View; label: string; icon: string }[] = [
  { view: 'chat', label: 'Conversations', icon: 'chat' }, { view: 'pinned', label: 'Épinglées', icon: 'pin' },
  { view: 'memories', label: 'Mémoire', icon: 'book' }, { view: 'settings', label: 'Réglages', icon: 'settings' }
];
export function Sidebar(p: Props) {
  return <>
    <button className="scrim" aria-label="Fermer la barre latérale" onClick={p.toggle} />
    <aside className="sidebar">
      <div className="sidebar-expanded">
        <div className="sidebar-heading">
          <div className="brand"><div className="brand-mark"><Icon name="spark" /></div><strong>SAM</strong></div>
          <div className="sidebar-tools">
            <button className="sidebar-search" aria-label="Rechercher" onClick={p.search}><Icon name="search" /></button>
            <button className="toolbar-button" aria-label="Réduire la barre latérale" onClick={p.toggle}><Icon name="sidebar" /></button>
          </div>
        </div>
        <button className="new-chat" onClick={p.newChat}><Icon name="plus" /> Nouvelle conversation</button>
        <div className="section-label">ESPACE DE TRAVAIL</div>
        <nav className="nav" aria-label="Navigation principale">
          {items.map(i => <button key={i.view} className={'nav-item' + (p.view === i.view ? ' active' : '')}
            onClick={() => p.navigate(i.view)}><Icon name={i.icon} />{i.label}</button>)}
        </nav>
        <div className="section-label recent-label">HISTORIQUE</div>
        <div className="recent">
          {!p.chats.length && <p className="empty-recent">Vos conversations apparaîtront ici.</p>}
          {p.chats.map(c => <div key={c.id} className="recent-row">
            <button className={p.active === c.id ? 'selected' : ''} onClick={() => p.open(c.id)}>{c.title}</button>
            <button className={'recent-pin' + (c.pinned ? ' is-pinned' : '')} onClick={() => p.pin(c)}>{c.pinned ? 'Désépingler' : 'Épingler'}</button>
            <button className="recent-pin" aria-label={'Supprimer ' + c.title} disabled={c.pending} onClick={() => p.remove(c)}>×</button>
          </div>)}
        </div>
        <div className="sidebar-footer"><div className="profile-icon">S</div><div><strong>Espace personnel</strong><span>Version locale</span></div></div>
      </div>
      <nav className="sidebar-rail" aria-label="Navigation réduite">
        <button className="rail-button rail-toggle" aria-label="Afficher la barre latérale" onClick={p.toggle}><Icon name="sidebar" /></button>
        <button className="rail-button" aria-label="Nouvelle conversation" onClick={p.newChat}><Icon name="plus" /></button>
        <button className="rail-button" aria-label="Rechercher" onClick={p.search}><Icon name="search" /></button>
        {items.map(i => <button key={i.view} title={i.label} aria-label={i.label} className={'rail-button' + (p.view === i.view ? ' active' : '')}
          onClick={() => p.navigate(i.view)}><Icon name={i.icon} /></button>)}
      </nav>
    </aside>
  </>;
}
