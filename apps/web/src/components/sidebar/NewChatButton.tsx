'use client';

import { Plus, SquarePen } from 'lucide-react';
import { SidebarTooltip } from './SidebarTooltip';

interface NewChatButtonProps {
  collapsed: boolean;
  onClick: () => void;
  label?: string;
}

export function NewChatButton({ collapsed, onClick, label = 'New chat' }: NewChatButtonProps) {
  return (
    <SidebarTooltip label={label} show={collapsed}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`flex h-[var(--sb-item-height)] w-full items-center rounded-[var(--sb-radius)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)] ${
          collapsed
            ? 'justify-center px-0 text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]'
            : 'gap-2.5 border border-[var(--sb-border)] bg-[var(--sb-bg-hover)] px-3.5 text-sm font-medium text-[var(--sb-text-primary)] hover:bg-[var(--sb-bg-active)]'
        }`}
      >
        {collapsed ? (
          <SquarePen className="h-[18px] w-[18px] shrink-0" />
        ) : (
          <>
            <Plus className="h-[17px] w-[17px] shrink-0" />
            <span className="truncate">{label}</span>
          </>
        )}
      </button>
    </SidebarTooltip>
  );
}
