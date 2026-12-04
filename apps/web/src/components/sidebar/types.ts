/**
 * Shared TypeScript types and pure conversation grouping/filtering helpers
 * for the standalone reusable Hamburger Sidebar Design System.
 */

export interface SidebarConversation {
  id: string;
  title: string;
  updatedAt: string;
  preview?: string;
  messageCount?: number;
}

export interface SidebarUser {
  id?: string;
  name?: string | null;
  email: string;
  role?: string;
}

export interface GroupedConversations {
  label: 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';
  items: SidebarConversation[];
}

export function filterConversations(
  conversations: SidebarConversation[],
  query: string,
): SidebarConversation[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return conversations;
  return conversations.filter(
    (c) =>
      c.title.toLowerCase().includes(q) ||
      (c.preview && c.preview.toLowerCase().includes(q)),
  );
}

export function groupConversationsByDate(
  conversations: SidebarConversation[],
  now: Date = new Date(),
): GroupedConversations[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDayMs;
  const startOfSevenDays = startOfToday - 7 * oneDayMs;

  const buckets: Record<GroupedConversations['label'], SidebarConversation[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  const sorted = [...conversations].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  for (const conv of sorted) {
    const ts = new Date(conv.updatedAt).getTime();
    if (Number.isNaN(ts) || ts >= startOfToday) {
      buckets.Today.push(conv);
    } else if (ts >= startOfYesterday) {
      buckets.Yesterday.push(conv);
    } else if (ts >= startOfSevenDays) {
      buckets['Previous 7 Days'].push(conv);
    } else {
      buckets.Older.push(conv);
    }
  }

  return (['Today', 'Yesterday', 'Previous 7 Days', 'Older'] as const)
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}
