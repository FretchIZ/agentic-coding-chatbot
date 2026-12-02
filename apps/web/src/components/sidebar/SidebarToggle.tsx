'use client';

import { SidebarTooltip } from './SidebarTooltip';

interface SidebarToggleProps {
  collapsed: boolean;
  onToggle: () => void;
  variant?: 'hamburger' | 'panel';
}

function SidebarPaneIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="3"
        width="16"
        height="14"
        rx="2.75"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {filled ? (
        <path
          d="M4.75 3.6H7.6V16.4H4.75C3.56 16.4 2.6 15.44 2.6 14.25V5.75C2.6 4.56 3.56 3.6 4.75 3.6Z"
          fill="currentColor"
        />
      ) : (
        <line
          x1="7.6"
          y1="3.4"
          x2="7.6"
          y2="16.6"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      )}
    </svg>
  );
}

export function SidebarToggle({ collapsed, onToggle }: SidebarToggleProps) {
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
        <SidebarPaneIcon filled={!collapsed} />
      </button>
    </SidebarTooltip>
  );
}
