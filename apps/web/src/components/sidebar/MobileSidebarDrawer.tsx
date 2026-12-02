'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface MobileSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function MobileSidebarDrawer({ open, onClose, children }: MobileSidebarDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-[var(--sb-width-expanded)] max-w-[85vw] flex-col bg-[var(--sb-bg-primary)] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation drawer"
          className="absolute right-2.5 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
        {children}
      </div>
    </div>
  );
}
