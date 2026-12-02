'use client';

import type { GroupedConversations } from './types';
import { ConversationItem } from './ConversationItem';

interface ConversationGroupProps {
  group: GroupedConversations;
  activeId: string | null;
  onSelect: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function ConversationGroup({
  group,
  activeId,
  onSelect,
  onDelete,
}: ConversationGroupProps) {
  return (
    <div className="mb-3">
      <div className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--sb-text-secondary)]/80">
        {group.label}
      </div>
      <div className="space-y-0.5">
        {group.items.map((conv) => (
          <ConversationItem
            key={conv.id}
            conversation={conv}
            active={conv.id === activeId}
            onSelect={onSelect}
            onDelete={onDelete}
          />
        ))}
      </div>
    </div>
  );
}
