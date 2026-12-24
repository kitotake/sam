import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterWakeWord, useConversation } from '../src/useConversation';

function setup() {
  let deliver: (text: string) => void = () => undefined;
  const voice = { listening: false, speaking: false, stop: vi.fn(), stopListening: vi.fn(),
    dictate: vi.fn((onText: (text: string) => void) => { deliver = onText; }) };
  const send = vi.fn(), notify = vi.fn();
  const hook = renderHook(() => useConversation(voice, { send, notify, busy: false, visible: true }));
  const wait = () => act(() => { vi.advanceTimersByTime(500); });
  return { hook, voice, send, wait, say: (text: string) => act(() => deliver(text)) };
}

describe('conversation vocale', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reconnaît le mot d’activation seulement', () => {
    expect(afterWakeWord('Hey Sam, quelle heure est-il ?')).toBe('quelle heure est-il ?');
    expect(afterWakeWord('hé sam')).toBe('');
    for (const text of ['Samedi je sors', 'hey samuel', 'bonjour']) expect(afterWakeWord(text)).toBeNull();
  });
  it('n’écoute rien par défaut', () => {
    const { voice, wait } = setup();
    wait();
    expect(voice.dictate).not.toHaveBeenCalled();
  });
  it('ignore les paroles avant « Hey SAM », puis converse', () => {
    const { hook, send, wait, say } = setup();
    act(() => hook.result.current.setWake(true));
    wait(); say('une discussion privée');
    expect(send).not.toHaveBeenCalled();
    say('Hey Sam raconte une histoire');
    expect(hook.result.current.talking).toBe(true);
    expect(send).toHaveBeenCalledWith('raconte une histoire');
  });
  it('le bouton démarre et arrête la conversation', () => {
    const { hook, voice, send, wait, say } = setup();
    act(() => hook.result.current.toggle());
    wait(); say('bonjour');
    expect(send).toHaveBeenCalledWith('bonjour');
    act(() => hook.result.current.toggle());
    expect(hook.result.current.talking).toBe(false);
    expect(voice.stop).toHaveBeenCalled();
  });
});
