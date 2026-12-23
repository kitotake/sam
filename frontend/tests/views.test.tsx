import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ChatView } from '../src/ChatView';
import { MemoryView } from '../src/MemoryView';
import { batches } from '../src/transfer';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('conversation', () => {
  it('envoie le texte et propose la dictée', () => {
    const send = vi.fn(), dictate = vi.fn();
    function Harness() { const [draft, setDraft] = useState(''); return <ChatView draft={draft} setDraft={setDraft} send={send} remember={vi.fn()} speak={vi.fn()} stop={vi.fn()}
      speaking={false} dictate={dictate} listening={false} />; }
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Votre message'), { target: { value: 'Bonjour SAM' } });
    fireEvent.click(screen.getByLabelText('Envoyer le message'));
    expect(send).toHaveBeenCalledWith('Bonjour SAM');
    fireEvent.click(screen.getByLabelText('Commencer la dictée'));
    expect(dictate).toHaveBeenCalledOnce();
  });

  it('affiche les réponses et leurs actions', () => {
    const speak = vi.fn(), remember = vi.fn();
    render(<ChatView draft='' setDraft={vi.fn()} chat={{ id: 'a', title: 'Test', pinned: false, messages: [
      { role: 'user', content: 'Salut' }, { role: 'assistant', content: 'Bonjour' }] }}
      send={vi.fn()} remember={remember} speak={speak} stop={vi.fn()} speaking={false} dictate={vi.fn()} listening={false} />);
    fireEvent.click(screen.getByText('Écouter'));
    fireEvent.click(screen.getByText('Ajouter à la mémoire'));
    expect(speak).toHaveBeenCalledWith('Bonjour');
    expect(remember).toHaveBeenCalledWith('Salut');
  });
});

it('enregistre un souvenir après validation', async () => {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ id: 'test' }) }));
  vi.stubGlobal('fetch', fetchMock);
  const reload = vi.fn(async () => {});
  render(<MemoryView memories={[]} initial="" reload={reload} notify={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Ajouter un souvenir'), { target: { value: 'Je préfère le français' } });
  fireEvent.click(screen.getByText('Enregistrer ce souvenir'));
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(fetchMock).toHaveBeenCalledWith('/api/memories', expect.objectContaining({ method: 'POST' }));
  vi.unstubAllGlobals();
});

it('découpe les conversations en conservant leur ordre', () => {
  const messages = Array.from({ length: 10 }, (_, i) => ({ role: 'user' as const, content: 'é'.repeat(30) + i }));
  const parts = [...batches({ id: 'id', title: 'Test', pinned: false, messages }, 250)];
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.flatMap(p => p.messages)).toEqual(messages);
  expect(parts[1].offset).toBe(parts[0].messages.length);
});
