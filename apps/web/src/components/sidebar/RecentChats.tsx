'use client';

import { MessageSquare } from 'lucide-react';
import { filterConversations, groupConversationsByDate, type SidebarConversation } from './types';
import { ConversationGroup } from './ConversationGroup';

interface RecentChatsProps {
  conversations: SidebarConversation[];
  activeId: string | null;
  searchQuery: string;
  collapsed: boolean;
  onSelect: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function RecentChats({
  conversations,
  activeId,
  searchQuery,
  collapsed,
  onSelect,
  onDelete,
}: RecentChatsProps) {
  if (collapsed) return null;

  const filtered = filterConversations(conversations, searchQuery);
  const groups = groupConversationsByDate(filtered);

  if (groups.length === 0) {
    return (
      <div className="px-4 py-8 text-center">
        <MessageSquare className="mx-auto mb-2 h-5 w-5 text-[var(--sb-text-secondary)]/50" />
        <p className="text-xs text-[var(--sb-text-secondary)]">
          {searchQuery ? 'No matching conversations' : 'No conversations yet'}
        </p>
      </div>
    );
  }

  return (
    <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2 py-2">
      {groups.map((group) => (
        <ConversationGroup
          key={group.label}
          group={group}
          activeId={activeId}
          onSelect={onSelect}
          onDelete={onDelete}
        />
      ))}
    </nav>
  );
}
