const paths: Record<string, string> = {
  spark: 'M12 2c1.4 6.2 3.8 8.6 10 10-6.2 1.4-8.6 3.8-10 10-1.4-6.2-3.8-8.6-10-10 6.2-1.4 8.6-3.8 10-10Z',
  chat: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4 3v-6a8 8 0 0 1-1.5-4.5A8.5 8.5 0 0 1 11 3h1a8 8 0 0 1 8 8.5Z',
  book: 'M4 5.5C7 4 9.5 4 12 6v14c-2.5-2-5-2-8-1V5.5Zm16 0C17 4 14.5 4 12 6v14c2.5-2 5-2 8-1V5.5Z',
  search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  settings: 'M12 3l2 3 3-.5 2 3-1.5 2.5 1.5 2.5-2 3-3-.5-2 3-2-3-3 .5-2-3 1.5-2.5L5 8.5l2-3 3 .5 2-3Zm3 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  sidebar: 'M4 5h16v14H4zM10 5v14',
  plus: 'M12 5v14M5 12h14',
  send: 'm4 11 16-7-7 16-2.5-6.5L4 11Zm6.5 2.5L20 4',
  pin: 'm9 3 9 9-4 1-3 4-2-2-5 5 5-5-3-3 4-3 1-4Z',
  wave: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0V5ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8',
};
export function Icon({ name }: { name: string }) {
  return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name] || paths.spark} /></svg>;
}
