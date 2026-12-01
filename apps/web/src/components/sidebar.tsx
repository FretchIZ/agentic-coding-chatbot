'use client';

import Link from 'next/link';
import {
  PanelLeftClose,
  PanelLeft,
  Plus,
  MessageSquare,
  Trash2,
  FlaskConical,
  ShieldCheck,
} from 'lucide-react';
import type { Conversation } from '@/lib/use-conversations';

interface Props {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}

export default function Sidebar({
  conversations,
  activeId,
  onSelect,
  onCreate,
  onDelete,
  collapsed,
  onToggle,
}: Props) {
  return (
    <>
      <button
        onClick={onToggle}
        className="absolute -right-3 top-3.5 z-10 hidden h-6 w-6 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground sm:flex"
        type="button"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <PanelLeft className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
      </button>
      <aside
        className={`relative flex h-full flex-col border-r bg-[hsl(var(--sidebar-background))] transition-all duration-200 ${
          collapsed ? 'sm:w-0 sm:overflow-hidden sm:border-r-0' : 'w-72'
        }`}
      >
        <div className="flex h-full min-w-72 flex-col">
          <div className="border-b px-4 py-4">
            <Link href="/" className="mb-4 flex items-center gap-2.5 px-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold tracking-tight">
                N
              </div>
              <div className="leading-tight">
                <div className="text-sm font-semibold tracking-tight text-foreground">Nesteir</div>
                <div className="text-[11px] text-muted-foreground">Human Biology Research</div>
              </div>
            </Link>
            <div className="space-y-1.5">
              <button
                onClick={onCreate}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                type="button"
              >
                <Plus className="h-4 w-4" />
                New Session
              </button>
              <Link
                href="/biology"
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border bg-card px-3 text-xs font-medium text-foreground/85 transition-colors hover:bg-muted"
              >
                <FlaskConical className="h-3.5 w-3.5 text-primary" />
                Open Biology Lab
              </Link>
            </div>
          </div>

          <div className="px-4 pt-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
            Sessions
          </div>
          <nav className="flex-1 overflow-y-auto px-2 pb-2">
            {conversations.length === 0 && (
              <div className="px-3 py-8 text-center">
                <MessageSquare className="mx-auto mb-2 h-5 w-5 text-muted-foreground/35" />
                <p className="text-xs text-muted-foreground">Start a biology research session</p>
              </div>
            )}
            {[...conversations].reverse().map((conv) => (
              <div
                key={conv.id}
                onClick={() => onSelect(conv.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelect(conv.id);
                }}
                className={`group mb-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  conv.id === activeId
                    ? 'bg-accent text-accent-foreground font-medium'
                    : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span className="flex-1 truncate text-xs">{conv.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(conv.id);
                  }}
                  className="hidden shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-destructive group-hover:block"
                  type="button"
                  aria-label="Delete session"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </nav>

          <div className="border-t px-4 py-3">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>5-Layer Safety • Healthy Human Scope</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
