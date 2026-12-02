'use client';

import Link from 'next/link';
import { SidebarToggle } from './SidebarToggle';

interface SidebarHeaderProps {
  brandName?: string;
  brandInitial?: string;
  brandHref?: string;
  collapsed: boolean;
  onToggle: () => void;
}

export function SidebarHeader({
  brandName = 'Nesteir',
  brandInitial = 'N',
  brandHref = '/',
  collapsed,
  onToggle,
}: SidebarHeaderProps) {
  return (
    <div
      className={`flex h-14 shrink-0 items-center border-b border-[var(--sb-border)] px-3 ${
        collapsed ? 'justify-center' : 'justify-between'
      }`}
    >
      {!collapsed && (
        <Link
          href={brandHref}
          className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-[var(--sb-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--sb-accent)] text-xs font-bold text-[var(--sb-accent-foreground)]">
            {brandInitial}
          </span>
          <span className="text-sm font-semibold tracking-tight">{brandName}</span>
        </Link>
      )}
      <SidebarToggle collapsed={collapsed} onToggle={onToggle} />
    </div>
  );
}
