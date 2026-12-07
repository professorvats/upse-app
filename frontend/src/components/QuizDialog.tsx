import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

export function QuizDialog({ title, subtitle, onClose, children, busy }: {
  title: string; subtitle?: string; onClose: () => void; children: ReactNode; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog className="dialog quiz-dialog" ref={dialog} aria-labelledby={id} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="card quiz-dialog-frame">
      <header className="quiz-dialog-heading">
        <div><h2 className="hero__title" id={id} ref={heading} tabIndex={-1}>{title}</h2>
          {subtitle && <p className="small">{subtitle}</p>}
        </div>
        <button className="btn btn--secondary quiz-dialog-close" disabled={busy} aria-label="Close" onClick={onClose}><Icon name="x" size={19} /></button>
      </header>
      <div className="quiz-dialog-body panel-scroll">{children}</div>
    </div>
  </dialog>;
}
