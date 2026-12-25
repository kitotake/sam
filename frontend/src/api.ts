export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const messages = (body as { messages?: { content?: string }[] } | undefined)?.messages;
  const last = messages?.[messages.length - 1]?.content ?? '';
  if (path === 'chat' && last.startsWith('/cle ')) localStorage.setItem('sam-project-key', last.slice(5).trim());
  const key = path === 'chat' ? localStorage.getItem('sam-project-key') : null;
  const response = await fetch('/api/' + path, { method, headers: { 'Content-Type': 'application/json',
    ...(key ? { 'X-SAM-Token': key } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.error || 'Une erreur est survenue.', response.status);
  return data as T;
}
