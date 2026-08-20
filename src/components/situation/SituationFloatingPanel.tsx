'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface Props {
  title: string;
  children: ReactNode;
  onClose: () => void;
}

export default function SituationFloatingPanel({
  title,
  children,
  onClose,
}: Props) {
  return (
    <aside className="situation-floating-panel" aria-label={title}>
      <header className="situation-floating-panel__header">
        <h2>{title}</h2>
        <button
          type="button"
          onClick={onClose}
          title={`关闭${title}`}
          aria-label={`关闭${title}`}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <div className="situation-floating-panel__body">{children}</div>
    </aside>
  );
}
