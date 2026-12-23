export type Role = 'user' | 'assistant';
export interface Message { role: Role; content: string }
export interface Chat { id: string; title: string; pinned: boolean; messages: Message[]; saved?: boolean; pending?: boolean }
export interface Memory { id: string; content: string; created_at: string; kind: 'fact' | 'preference'; origin: 'explicit' | 'inferred'; topic: string; status: 'active' | 'replaced' }
export interface Status { mode: string; model: string; ready: boolean; label: string }
export interface Snapshot { version: 1; memories: Memory[]; conversations: Chat[] }
export type View = 'chat' | 'pinned' | 'memories' | 'settings';
