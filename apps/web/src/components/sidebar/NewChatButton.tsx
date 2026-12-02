'use client';

import { SquarePen } from 'lucide-react';
import { SidebarTooltip } from './SidebarTooltip';

interface NewChatButtonProps {
  collapsed: boolean;
  onClick: () => void;
  label?: string;
}

export function NewChatButton({ collapsed, onClick, label = 'New Chat' }: NewChatButtonProps) {
  return (
    <SidebarTooltip label={label} show={collapsed}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`flex h-[var(--sb-item-height)] w-full items-center rounded-[var(--sb-radius)] bg-[var(--sb-accent)] text-sm font-medium text-[var(--sb-accent-foreground)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sb-bg-primary)] ${
          collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
        }`}
      >
        <SquarePen className="h-[18px] w-[18px] shrink-0" />
        {!collapsed && <span className="truncate">{label}</span>}
      </button>
    </SidebarTooltip>
  );
}
