'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Keyboard, LogOut, ShieldCheck, X } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

interface SettingsMenuProps {
  open: boolean;
  onClose: () => void;
  onSignOut?: () => void;
  isAuthenticated?: boolean;
}

export function SettingsMenu({
  open,
  onClose,
  onSignOut,
  isAuthenticated = false,
}: SettingsMenuProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Workspace settings"
      className="absolute bottom-16 left-2 right-2 z-50 rounded-[var(--sb-radius)] border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] p-2 shadow-xl"
    >
      <div className="mb-1 flex items-center justify-between px-2 py-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sb-text-secondary)]">
          Settings
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="rounded p-0.5 text-[var(--sb-text-secondary)] hover:text-[var(--sb-text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-0.5">
        <ThemeToggle />

        <Link
          href="/biology"
          onClick={onClose}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--sb-text-primary)] transition-colors hover:bg-[var(--sb-bg-hover)]"
        >
          <ShieldCheck className="h-4 w-4 text-[var(--sb-accent)]" />
          <span>Safety &amp; Model Card</span>
        </Link>

        <div className="rounded-lg px-2.5 py-2 text-[11px] text-[var(--sb-text-secondary)]">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-[var(--sb-text-primary)]">
            <Keyboard className="h-3.5 w-3.5" />
            <span>Shortcuts</span>
          </div>
          <div className="flex justify-between">
            <span>Toggle sidebar</span>
            <kbd className="font-mono">Ctrl+B</kbd>
          </div>
          <div className="flex justify-between">
            <span>Search chats</span>
            <kbd className="font-mono">Ctrl+K</kbd>
          </div>
        </div>

        {isAuthenticated && onSignOut ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-[var(--sb-bg-hover)]"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        ) : (
          <Link
            href="/sign-in"
            onClick={onClose}
            className="flex w-full items-center justify-center rounded-lg bg-[var(--sb-accent)] px-2.5 py-2 text-xs font-medium text-[var(--sb-accent-foreground)] transition-opacity hover:opacity-90"
          >
            Sign In / Create Account
          </Link>
        )}
      </div>
    </div>
  );
}
