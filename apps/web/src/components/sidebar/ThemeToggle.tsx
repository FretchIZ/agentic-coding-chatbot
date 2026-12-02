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
        {isDark ? <Sun className="h-4 w-4 text-[var(--sb-accent)]" /> : <Moon className="h-4 w-4 text-[var(--sb-accent)]" />}
        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      </span>
      <span className="font-mono text-[10px] uppercase text-[var(--sb-text-secondary)]">
        {resolvedTheme}
      </span>
    </button>
  );
}
