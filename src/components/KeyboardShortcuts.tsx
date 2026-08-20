'use client';

import { useEffect, useState } from 'react';
import { Keyboard, X } from 'lucide-react';

export const SHORTCUTS = [
  { key: 'F', desc: '切换全屏' },
  { key: 'R', desc: '地图复位' },
  { key: 'ESC', desc: '关闭面板' },
  { key: '?', desc: '显示快捷键帮助' },
] as const;

export default function KeyboardShortcuts() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(
          (event.target as Element)?.tagName,
        )
      ) {
        return;
      }
      if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
        setIsOpen((current) => !current);
      }
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  if (!isOpen) return null;

  return (
    <div
      className="situation-shortcuts"
      role="dialog"
      aria-modal="true"
      aria-label="快捷键帮助"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="situation-shortcuts__panel"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="situation-shortcuts__heading">
          <div>
            <Keyboard size={15} aria-hidden="true" />
            <strong>快捷键帮助</strong>
          </div>
          <button
            type="button"
            title="关闭快捷键帮助"
            aria-label="关闭快捷键帮助"
            onClick={() => setIsOpen(false)}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </header>
        <div className="situation-shortcuts__list">
          {SHORTCUTS.map((shortcut) => (
            <div key={shortcut.key}>
              <span>{shortcut.desc}</span>
              <kbd>{shortcut.key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
