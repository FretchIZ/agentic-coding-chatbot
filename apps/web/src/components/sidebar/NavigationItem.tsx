'use client';

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { SidebarTooltip } from './SidebarTooltip';

interface NavigationItemProps {
  icon: LucideIcon;
  label: string;
  collapsed: boolean;
  active?: boolean;
  disabled?: boolean;
  href?: string;
  shortcut?: string;
  onClick?: () => void;
}

export function NavigationItem({
  icon: Icon,
  label,
  collapsed,
  active = false,
  disabled = false,
  href,
  shortcut,
  onClick,
}: NavigationItemProps) {
  const baseClasses = [
    'flex h-[var(--sb-item-height)] w-full items-center rounded-[var(--sb-radius)] text-sm font-medium transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]',
    collapsed ? 'justify-center px-0' : 'gap-3 px-3',
    disabled
      ? 'cursor-not-allowed opacity-45 text-[var(--sb-text-secondary)]'
      : active
        ? 'bg-[var(--sb-bg-active)] text-[var(--sb-text-primary)]'
        : 'text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]',
  ].join(' ');

  const inner = (
    <>
      <Icon className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {!collapsed && shortcut && (
        <kbd className="rounded border border-[var(--sb-border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--sb-text-secondary)]">
          {shortcut}
        </kbd>
      )}
    </>
  );

  if (href && !disabled) {
    return (
      <SidebarTooltip label={label} show={collapsed}>
        <Link href={href} onClick={onClick} aria-label={label} className={baseClasses}>
          {inner}
        </Link>
      </SidebarTooltip>
    );
  }

  return (
    <SidebarTooltip label={label} show={collapsed}>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={baseClasses}
      >
        {inner}
      </button>
    </SidebarTooltip>
  );
}
