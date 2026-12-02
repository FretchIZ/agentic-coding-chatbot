'use client';

import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { SidebarTooltip } from './SidebarTooltip';

interface SearchChatsButtonProps {
  collapsed: boolean;
  query: string;
  onChangeQuery: (q: string) => void;
  onExpandForSearch?: () => void;
}

export function SearchChatsButton({
  collapsed,
  query,
  onChangeQuery,
  onExpandForSearch,
}: SearchChatsButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Ctrl/Cmd+K focuses search (expanding sidebar if collapsed)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (collapsed && onExpandForSearch) {
          onExpandForSearch();
          setTimeout(() => inputRef.current?.focus(), 60);
        } else {
          inputRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [collapsed, onExpandForSearch]);

  if (collapsed) {
    return (
      <SidebarTooltip label="Search chats (Ctrl+K)" show>
        <button
          type="button"
          onClick={() => {
            onExpandForSearch?.();
            setTimeout(() => inputRef.current?.focus(), 60);
          }}
          aria-label="Search chats"
          className="flex h-[var(--sb-item-height)] w-full items-center justify-center rounded-[var(--sb-radius)] text-[var(--sb-text-secondary)] transition-colors duration-150 hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]"
        >
          <Search className="h-[18px] w-[18px]" />
        </button>
      </SidebarTooltip>
    );
  }

  return (
    <div className="relative flex h-[var(--sb-item-height)] items-center rounded-[var(--sb-radius)] border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 focus-within:ring-2 focus-within:ring-[var(--sb-accent)]">
      <Search className="mr-2 h-4 w-4 shrink-0 text-[var(--sb-text-secondary)]" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
        placeholder="Search chats..."
        aria-label="Search conversations"
        className="w-full bg-transparent text-xs text-[var(--sb-text-primary)] placeholder:text-[var(--sb-text-secondary)] focus:outline-none"
      />
      {query && (
        <button
          type="button"
          onClick={() => onChangeQuery('')}
          aria-label="Clear search"
          className="ml-1 rounded p-0.5 text-[var(--sb-text-secondary)] hover:text-[var(--sb-text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
