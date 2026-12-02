'use client';

import { Settings } from 'lucide-react';
import { SidebarTooltip } from './SidebarTooltip';
import type { SidebarUser } from './types';

interface UserProfileProps {
  user: SidebarUser | null;
  collapsed: boolean;
  onOpenSettings: () => void;
}

export function UserProfile({ user, collapsed, onOpenSettings }: UserProfileProps) {
  const displayName = user?.name || user?.email?.split('@')[0] || 'Guest Researcher';
  const subtitle = user?.email || 'Sign in to save sessions';
  const initial = displayName.slice(0, 1).toUpperCase();

  return (
    <SidebarTooltip label={`${displayName} — Settings`} show={collapsed}>
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open profile and settings"
        className={`flex h-12 w-full items-center rounded-[var(--sb-radius)] transition-colors duration-150 hover:bg-[var(--sb-bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)] ${
          collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
        }`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--sb-accent)] text-xs font-semibold text-[var(--sb-accent-foreground)]">
          {initial}
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 text-left leading-tight">
              <span className="block truncate text-xs font-medium text-[var(--sb-text-primary)]">
                {displayName}
              </span>
              <span className="block truncate text-[11px] text-[var(--sb-text-secondary)]">
                {subtitle}
              </span>
            </span>
            <Settings className="h-4 w-4 shrink-0 text-[var(--sb-text-secondary)]" />
          </>
        )}
      </button>
    </SidebarTooltip>
  );
}
