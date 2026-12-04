'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';

export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      type="button"
      aria-label={label}
      title={label}
      className={`flex h-9 w-9 items-center justify-center rounded-full border shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)] ${
        isDark
          ? 'border-zinc-300 bg-zinc-100 text-zinc-950 hover:bg-white'
          : 'border-zinc-800 bg-zinc-900 text-white hover:bg-zinc-800'
      }`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 stroke-[2.25]" />
      ) : (
        <Moon className="h-4 w-4 fill-current stroke-[2]" />
      )}
    </button>
  );
}
