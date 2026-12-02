'use client';

import type { ReactNode } from 'react';

interface SidebarTooltipProps {
  label: string;
  show: boolean;
  children: ReactNode;
}

export function SidebarTooltip({ label, show, children }: SidebarTooltipProps) {
  if (!show) return <>{children}</>;

  return (
    <div className="group/tip relative flex items-center justify-center">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full z-50 ml-2.5 whitespace-nowrap rounded-lg border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--sb-text-primary)] opacity-0 shadow-md transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
      >
        {label}
      </span>
    </div>
  );
}
