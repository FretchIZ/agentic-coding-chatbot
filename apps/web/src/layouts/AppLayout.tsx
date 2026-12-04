'use client';

import type { ReactNode } from 'react';
import { useSidebar } from '@/hooks/useSidebar';
import ThemeToggle from '@/components/theme-toggle';
import {
  AppSidebar,
  MobileSidebarDrawer,
  SidebarToggle,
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
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--sb-bg-main)] text-[var(--sb-text-primary)]">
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
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--sb-border)] bg-[var(--sb-bg-primary)] px-3 md:hidden">
          <div className="flex items-center gap-2">
            <SidebarToggle collapsed={!mobileOpen} onToggle={openMobile} />
            <span className="text-sm font-semibold tracking-tight">{brandName}</span>
          </div>
          <ThemeToggle />
        </div>
        <div className="pointer-events-none absolute right-4 top-3 z-30 hidden md:block">
          <div className="pointer-events-auto">
            <ThemeToggle />
          </div>
        </div>
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>

      {rightPanel}
    </div>
  );
}
