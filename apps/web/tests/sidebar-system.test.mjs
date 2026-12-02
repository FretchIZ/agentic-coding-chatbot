/**
 * Automated tests for the Reusable Hamburger Sidebar Design System:
 * - Date grouping (Today, Yesterday, Previous 7 Days, Older)
 * - Live conversation search filtering
 * - All 14 modular component files & centralized design tokens verified
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  filterConversations,
  groupConversationsByDate,
} from '../src/components/sidebar/types.ts';

test('Sidebar date grouping splits conversations into Today, Yesterday, Previous 7 Days, and Older', () => {
  const now = new Date('2026-12-02T15:00:00.000Z');
  const convs = [
    { id: 'c1', title: 'Today Chat', updatedAt: '2026-12-02T12:00:00.000Z' },
    { id: 'c2', title: 'Yesterday Chat', updatedAt: '2026-12-01T14:00:00.000Z' },
    { id: 'c3', title: 'Five Days Ago', updatedAt: '2026-11-27T10:00:00.000Z' },
    { id: 'c4', title: 'Last Month', updatedAt: '2026-10-10T10:00:00.000Z' },
  ];

  const groups = groupConversationsByDate(convs, now);
  assert.deepEqual(
    groups.map((g) => g.label),
    ['Today', 'Yesterday', 'Previous 7 Days', 'Older'],
  );
  assert.equal(groups[0].items[0].id, 'c1');
  assert.equal(groups[3].items[0].id, 'c4');
});

test('Sidebar search filters conversations by title and preview case-insensitively', () => {
  const convs = [
    { id: '1', title: 'Human TP53 AlphaFold', updatedAt: '2026-12-02T10:00:00Z', preview: 'pLDDT score' },
    { id: '2', title: 'PBMC T-cell markers', updatedAt: '2026-12-02T09:00:00Z', preview: 'CD3D expression' },
  ];

  assert.equal(filterConversations(convs, 'alphafold').length, 1);
  assert.equal(filterConversations(convs, 'cd3d').length, 1);
  assert.equal(filterConversations(convs, 'nonexistent').length, 0);
  assert.equal(filterConversations(convs, '   ').length, 2);
});

test('All 14 reusable sidebar components and centralized design tokens exist', () => {
  const base = join(process.cwd(), 'apps/web/src/components/sidebar');
  const requiredFiles = [
    'AppSidebar.tsx',
    'SidebarHeader.tsx',
    'SidebarToggle.tsx',
    'NewChatButton.tsx',
    'SearchChatsButton.tsx',
    'NavigationItem.tsx',
    'RecentChats.tsx',
    'ConversationGroup.tsx',
    'ConversationItem.tsx',
    'UserProfile.tsx',
    'SettingsMenu.tsx',
    'ThemeToggle.tsx',
    'MobileSidebarDrawer.tsx',
    'SidebarTooltip.tsx',
  ];
  for (const f of requiredFiles) {
    assert.ok(existsSync(join(base, f)), `Missing required component: ${f}`);
  }

  const tokensCss = readFileSync(join(process.cwd(), 'apps/web/src/styles/tokens.css'), 'utf8');
  for (const token of ['#171717', '#212121', '#262626', '#303030', '#383838', '--sb-width-expanded: 260px']) {
    assert.ok(tokensCss.includes(token), `Missing design token: ${token}`);
  }
});
