'use client';

import { useState } from 'react';
import { AppLayout } from '@/layouts/AppLayout';
import type { SidebarConversation } from '@/components/sidebar';

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

const INITIAL_CONVERSATIONS: SidebarConversation[] = [
  {
    id: 'demo-1',
    title: 'CD4+ T-cell marker genes in healthy PBMC',
    updatedAt: new Date(NOW - 10 * 60 * 1000).toISOString(),
    preview: 'CD3D, CD3E, and IL7R distinguish healthy human CD4+ T cells.',
  },
  {
    id: 'demo-2',
    title: 'Tabula Sapiens donor-level 80/10/10 split',
    updatedAt: new Date(NOW - 3 * 60 * 60 * 1000).toISOString(),
    preview: 'GroupShuffleSplit on donor_id prevents donor data leakage.',
  },
  {
    id: 'demo-3',
    title: 'ESM-2 650M 4-bit QLoRA VRAM budget on T4',
    updatedAt: new Date(NOW - DAY - 60 * 60 * 1000).toISOString(),
    preview: 'Estimated 4-bit NF4 + LoRA + gradient checkpointing fits 15 GB.',
  },
  {
    id: 'demo-4',
    title: 'AlphaFold DB pLDDT confidence for human TP53',
    updatedAt: new Date(NOW - 4 * DAY).toISOString(),
    preview: 'UniProt P04637 reviewed entry with AlphaFold v4 structure.',
  },
  {
    id: 'demo-5',
    title: 'Multi-cell tissue attention pooling notes',
    updatedAt: new Date(NOW - 14 * DAY).toISOString(),
    preview: 'Permutation-invariant Level 2 encoder across K healthy cells.',
  },
];

export default function SidebarDemoPage() {
  const [conversations, setConversations] = useState<SidebarConversation[]>(INITIAL_CONVERSATIONS);
  const [activeId, setActiveId] = useState<string | null>(INITIAL_CONVERSATIONS[0].id);

  const active = conversations.find((c) => c.id === activeId) || null;

  const handleNewChat = () => {
    const id = `demo-${Date.now().toString(36)}`;
    const next: SidebarConversation = {
      id,
      title: `New Research Session (${conversations.length + 1})`,
      updatedAt: new Date().toISOString(),
      preview: 'Fresh session created from the reusable NewChatButton.',
    };
    setConversations((prev) => [next, ...prev]);
    setActiveId(id);
  };

  const handleDelete = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeId === id) setActiveId(next[0]?.id || null);
      return next;
    });
  };

  return (
    <AppLayout
      brandName="Nesteir UI"
      brandInitial="N"
      conversations={conversations}
      activeId={activeId}
      user={{ name: 'Dr. Ada Researcher', email: 'ada@bioscholar.edu', role: 'researcher' }}
      onNewChat={handleNewChat}
      onSelectConversation={setActiveId}
      onDeleteConversation={handleDelete}
    >
      <div className="mx-auto flex h-full max-w-3xl flex-col justify-center px-6 py-12">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--sb-accent)]">
          Standalone Sidebar Design System Preview
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">
          {active ? active.title : 'Select or create a session'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--sb-text-secondary)]">
          {active?.preview ||
            'Use the sidebar on the left to toggle expanded (260px) and collapsed (68px) states, search conversations (Ctrl+K), switch light/dark themes in Settings, or test the mobile drawer.'}
        </p>
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] p-4">
            <div className="font-semibold">Toggle Sidebar</div>
            <div className="mt-1 text-[var(--sb-text-secondary)]">Click toggle or press Ctrl+B</div>
          </div>
          <div className="rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] p-4">
            <div className="font-semibold">Search History</div>
            <div className="mt-1 text-[var(--sb-text-secondary)]">Press Ctrl+K to filter chats</div>
          </div>
          <div className="rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] p-4">
            <div className="font-semibold">Theme &amp; Settings</div>
            <div className="mt-1 text-[var(--sb-text-secondary)]">Open bottom profile or Settings</div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
