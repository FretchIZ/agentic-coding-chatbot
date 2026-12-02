'use client';

import { useState } from 'react';
import { BookOpen, FlaskConical, Settings } from 'lucide-react';
import { SidebarHeader } from './SidebarHeader';
import { NewChatButton } from './NewChatButton';
import { SearchChatsButton } from './SearchChatsButton';
import { NavigationItem } from './NavigationItem';
import { RecentChats } from './RecentChats';
import { UserProfile } from './UserProfile';
import { SettingsMenu } from './SettingsMenu';
import type { SidebarConversation, SidebarUser } from './types';

export interface AppSidebarProps {
  brandName?: string;
  brandInitial?: string;
  conversations: SidebarConversation[];
  activeId: string | null;
  user: SidebarUser | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onExpand?: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onSignOut?: () => void;
  onNavigate?: () => void;
}

export function AppSidebar({
  brandName = 'Nesteir',
  brandInitial = 'N',
  conversations,
  activeId,
  user,
  collapsed,
  onToggleCollapsed,
  onExpand,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onSignOut,
  onNavigate,
}: AppSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <aside
      aria-label="Primary sidebar navigation"
      style={{
        width: collapsed ? 'var(--sb-width-collapsed)' : 'var(--sb-width-expanded)',
        transition: 'width var(--sb-transition)',
      }}
      className="relative flex h-full shrink-0 flex-col border-r border-[var(--sb-border)] bg-[var(--sb-bg-primary)] text-[var(--sb-text-primary)] select-none"
    >
      <SidebarHeader
        brandName={brandName}
        brandInitial={brandInitial}
        collapsed={collapsed}
        onToggle={onToggleCollapsed}
      />

      <div className="space-y-1.5 p-3">
        <NewChatButton
          collapsed={collapsed}
          onClick={() => {
            onNewChat();
            onNavigate?.();
          }}
        />
        <SearchChatsButton
          collapsed={collapsed}
          query={searchQuery}
          onChangeQuery={setSearchQuery}
          onExpandForSearch={onExpand}
        />
      </div>

      <div className="space-y-0.5 px-3 pb-2">
        <NavigationItem
          icon={FlaskConical}
          label="Biology Lab"
          href="/biology"
          collapsed={collapsed}
          onClick={onNavigate}
        />
        <NavigationItem
          icon={BookOpen}
          label="Explore Demo"
          href="/sidebar-demo"
          collapsed={collapsed}
          onClick={onNavigate}
        />
        <NavigationItem
          icon={Settings}
          label="Settings"
          collapsed={collapsed}
          active={settingsOpen}
          onClick={() => setSettingsOpen((o) => !o)}
        />
      </div>

      <div className="mx-3 border-t border-[var(--sb-border)]" />

      <div className="flex min-h-0 flex-1 flex-col">
        <RecentChats
          conversations={conversations}
          activeId={activeId}
          searchQuery={searchQuery}
          collapsed={collapsed}
          onSelect={(id) => {
            onSelectConversation(id);
            onNavigate?.();
          }}
          onDelete={onDeleteConversation}
        />
      </div>

      <SettingsMenu
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSignOut={onSignOut}
        isAuthenticated={Boolean(user)}
      />

      <div className="shrink-0 border-t border-[var(--sb-border)] p-2.5">
        <UserProfile
          user={user}
          collapsed={collapsed}
          onOpenSettings={() => setSettingsOpen((o) => !o)}
        />
      </div>
    </aside>
  );
}
