import { useEffect, useRef, type ReactNode } from 'react';
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} onCancel={event => { event.preventDefault(); close(); }} aria-label={title}>
    <div className="search-heading"><h2>{title}</h2><button className="close-action" type="button" onClick={close}>Fermer</button></div>
    {children}
  </dialog>;
}
