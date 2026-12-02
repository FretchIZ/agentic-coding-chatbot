'use client';

import type { ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { useSidebar } from '@/hooks/useSidebar';
import {
  AppSidebar,
  MobileSidebarDrawer,
  type SidebarConversation,
  type SidebarUser,
} from '@/components/sidebar';

interface AppLayoutProps {
  brandName?: string;
  brandInitial?: string;
  conversations: SidebarConversation[];
  activeId: string | null;
  user: SidebarUser | null;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onSignOut?: () => void;
  rightPanel?: ReactNode;
  children: ReactNode;
}

export function AppLayout({
  brandName = 'Nesteir',
  brandInitial = 'N',
  conversations,
  activeId,
  user,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onSignOut,
  rightPanel,
  children,
}: AppLayoutProps) {
  const { collapsed, setCollapsed, toggleCollapsed, mobileOpen, openMobile, closeMobile } =
    useSidebar(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--sb-bg-main)] text-[var(--sb-text-primary)]">
      {/* Desktop & Tablet persistent sidebar */}
      <div className="hidden h-full md:flex">
        <AppSidebar
          brandName={brandName}
          brandInitial={brandInitial}
          conversations={conversations}
          activeId={activeId}
          user={user}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onExpand={() => setCollapsed(false)}
          onNewChat={onNewChat}
          onSelectConversation={onSelectConversation}
          onDeleteConversation={onDeleteConversation}
          onSignOut={onSignOut}
        />
      </div>

      {/* Mobile overlay drawer */}
      <MobileSidebarDrawer open={mobileOpen} onClose={closeMobile}>
        <AppSidebar
          brandName={brandName}
          brandInitial={brandInitial}
          conversations={conversations}
          activeId={activeId}
          user={user}
          collapsed={false}
          onToggleCollapsed={closeMobile}
          onNewChat={onNewChat}
          onSelectConversation={onSelectConversation}
          onDeleteConversation={onDeleteConversation}
          onSignOut={onSignOut}
          onNavigate={closeMobile}
        />
      </MobileSidebarDrawer>

      {/* Main flexible content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--sb-border)] bg-[var(--sb-bg-primary)] px-3 md:hidden">
          <button
            type="button"
            onClick={openMobile}
            aria-label="Open navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold tracking-tight">{brandName}</span>
        </div>
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>

      {rightPanel}
    </div>
  );
}
