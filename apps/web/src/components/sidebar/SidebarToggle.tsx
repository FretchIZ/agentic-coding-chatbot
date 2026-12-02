'use client';

import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { SidebarTooltip } from './SidebarTooltip';

interface SidebarToggleProps {
  collapsed: boolean;
  onToggle: () => void;
  variant?: 'hamburger' | 'panel';
}

export function SidebarToggle({ collapsed, onToggle, variant = 'panel' }: SidebarToggleProps) {
  const label = collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)';

  return (
    <SidebarTooltip label={label} show={collapsed}>
      <button
        type="button"
        onClick={onToggle}
        aria-label={label}
        aria-expanded={!collapsed}
        className="flex h-9 w-9 items-center justify-center rounded-[var(--sb-radius)] text-[var(--sb-text-secondary)] transition-colors duration-150 hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]"
      >
        {variant === 'hamburger' ? (
          <Menu className="h-5 w-5" />
        ) : collapsed ? (
          <PanelLeftOpen className="h-4 w-4" />
        ) : (
          <PanelLeftClose className="h-4 w-4" />
        )}
      </button>
    </SidebarTooltip>
  );
}
