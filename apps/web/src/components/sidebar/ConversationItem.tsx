'use client';

import { MessageSquare, Trash2 } from 'lucide-react';
import type { SidebarConversation } from './types';

interface ConversationItemProps {
  conversation: SidebarConversation;
  active: boolean;
  onSelect: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function ConversationItem({
  conversation,
  active,
  onSelect,
  onDelete,
}: ConversationItemProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(conversation.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(conversation.id);
        }
      }}
      aria-current={active ? 'page' : undefined}
      className={`group flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[var(--sb-radius)] px-3 text-left text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)] ${
        active
          ? 'bg-[var(--sb-bg-active)] font-medium text-[var(--sb-text-primary)]'
          : 'text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]'
      }`}
    >
      <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
      <span className="flex-1 truncate">{conversation.title}</span>
      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(conversation.id);
          }}
          aria-label={`Delete conversation ${conversation.title}`}
          className="hidden shrink-0 rounded p-1 text-[var(--sb-text-secondary)] transition-colors hover:text-destructive group-hover:flex focus-visible:flex focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--sb-accent)]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
