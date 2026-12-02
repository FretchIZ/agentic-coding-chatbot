# Reusable Hamburger Sidebar Design System

A standalone, accessible, light/dark-theme responsive sidebar system inspired by modern minimalist AI workspaces.

## Included Components (14)
- `AppSidebar` — Complete composable sidebar (`260px` expanded, `68px` collapsed, `200ms` transitions)
- `SidebarHeader` & `SidebarToggle` — Brand monogram + accessible collapse/hamburger toggle (`Ctrl+B`)
- `NewChatButton` & `SearchChatsButton` — New session trigger + live search (`Ctrl+K`)
- `NavigationItem` — Reusable link/button item with default, hover, active, focus, and disabled states
- `RecentChats`, `ConversationGroup`, `ConversationItem` — Date-grouped (`Today`, `Yesterday`, `Previous 7 Days`, `Older`) history with delete action
- `UserProfile`, `SettingsMenu`, `ThemeToggle` — Bottom profile trigger, settings popover, and light/dark switcher
- `MobileSidebarDrawer` — Mobile overlay drawer with backdrop, body scroll lock, and `Escape` close
- `SidebarTooltip` — Hover/focus tooltips shown when collapsed

## Quick Reuse

```tsx
import { AppLayout } from '@/layouts/AppLayout';

export function MyAIWorkspace() {
  return (
    <AppLayout
      brandName="MyBioApp"
      brandInitial="M"
      conversations={conversations}
      activeId={activeId}
      user={user}
      onNewChat={createConversation}
      onSelectConversation={selectConversation}
      onDeleteConversation={deleteConversation}
    >
      <YourMainContent />
    </AppLayout>
  );
}
```

## Design Tokens
All colors, widths, radii, and transitions live in `apps/web/src/styles/tokens.css` (`--sb-bg-primary`, `--sb-bg-secondary`, `--sb-bg-main`, `--sb-bg-hover`, `--sb-text-primary`, `--sb-text-secondary`, `--sb-border`, `--sb-accent`).
