'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--sb-text-primary)] transition-colors hover:bg-[var(--sb-bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]"
    >
      <span className="flex items-center gap-2">
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full ${
            isDark ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-900 text-white'
          }`}
        >
          {isDark ? (
            <Sun className="h-3.5 w-3.5 stroke-[2.25]" />
          ) : (
            <Moon className="h-3.5 w-3.5 fill-current stroke-[2]" />
          )}
        </span>
        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      </span>
      <span className="font-mono text-[10px] uppercase text-[var(--sb-text-secondary)]">
        {resolvedTheme}
      </span>
    </button>
  );
}
