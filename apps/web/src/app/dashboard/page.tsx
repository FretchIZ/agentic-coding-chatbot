'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getAccessToken, getAuthHeaders } from '@/lib/supabase';
import type { Conversation } from '@/lib/use-conversations';

interface HealthData {
  status: 'ok' | 'degraded';
  timestamp: string;
  model: {
    provider: string;
    primary: string;
    fallback: string;
    configured: boolean;
  };
  services: {
    database: { configured: boolean; status: 'connected' | 'unconfigured' | 'error' };
    auth: { configured: boolean };
    rateLimit: { backend: 'upstash' | 'memory' };
    localExecution: { enabled: boolean };
    webSearch: { enabled: boolean };
  };
}

const LOCAL_STORAGE_KEY = 'sai-conversations';

function loadLocalConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function DashboardPage() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationSource, setConversationSource] = useState<'database' | 'local'>('local');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const [healthRes, convResult] = await Promise.all([
          fetch('/api/health', { cache: 'no-store' }).catch(() => null),
          (async () => {
            if (!getAccessToken()) {
              return { list: loadLocalConversations(), source: 'local' as const };
            }
            try {
              const res = await fetch('/api/conversations', {
                cache: 'no-store',
                headers: getAuthHeaders(),
              });
              if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) {
                  return { list: data as Conversation[], source: 'database' as const };
                }
              }
            } catch {}
            return { list: loadLocalConversations(), source: 'local' as const };
          })(),
        ]);

        if (!active) return;

        if (healthRes) {
          const data = await healthRes.json().catch(() => null);
          if (data) setHealth(data);
        }

        setConversations(convResult.list);
        setConversationSource(convResult.source);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const statusLabel = loading
    ? 'Checking...'
    : !health
      ? 'Unavailable'
      : health.status === 'ok'
        ? 'Ready'
        : 'Degraded';

  const statusDetail = loading
    ? 'checking services'
    : !health
      ? 'health endpoint unreachable'
      : `db: ${health.services.database.status} · rate-limit: ${health.services.rateLimit.backend}`;

  const modelProvider = health?.model.provider || 'Mistral AI';
  const modelDetail = loading
    ? 'loading model config...'
    : health
      ? `${health.model.primary} (fallback: ${health.model.fallback})`
      : 'mistral-small-latest';

  const stats = [
    {
      label: 'Conversations',
      value: loading ? '—' : String(conversations.length),
      change: conversationSource === 'database' ? 'synced to database' : 'local browser storage',
      icon: '💬',
      color: 'from-blue-500/20 to-blue-600/10',
    },
    {
      label: 'Model',
      value: modelProvider,
      change: modelDetail,
      icon: '🧠',
      color: 'from-purple-500/20 to-purple-600/10',
    },
    {
      label: 'Web Search',
      value: health?.services.webSearch.enabled === false ? 'Disabled' : 'Always On',
      change: health?.services.localExecution.enabled
        ? 'web search + local execution enabled'
        : 'built-in for every chat',
      icon: '🌐',
      color: 'from-green-500/20 to-green-600/10',
    },
    {
      label: 'Status',
      value: statusLabel,
      change: statusDetail,
      icon: '⚡',
      color: 'from-amber-500/20 to-amber-600/10',
    },
  ];

  const recentConversations = [...conversations]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 10);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl p-4 sm:p-8">
        <header className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="animate-fade-in">
            <div className="flex items-center gap-3 mb-1">
              <Link href="/" className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:scale-105 transition-transform">S</Link>
              <h1 className="text-2xl font-bold">Dashboard</h1>
            </div>
            <p className="text-sm text-muted-foreground ml-11">Your chat activity and live system overview</p>
          </div>
          <Link href="/chat" className="btn-primary h-10 px-5 text-sm gap-2 animate-fade-in">
            Open Chat
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </Link>
        </header>

        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className="card-hover rounded-2xl border bg-card p-5 animate-fade-in-up"
              style={{ animationDelay: `${i * 0.1}s` }}
            >
              <div className="flex items-start justify-between mb-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${s.color}`}>
                  <span className="text-lg">{s.icon}</span>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <p className="mt-0.5 text-2xl font-bold">{s.value}</p>
              <p className="mt-1 text-xs text-muted-foreground truncate" title={s.change}>{s.change}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border bg-card animate-fade-in-up" style={{ animationDelay: '0.3s' }}>
          <div className="border-b px-5 py-4 flex items-center justify-between">
            <h2 className="font-semibold">Recent Activity</h2>
            {!loading && conversations.length > 0 && (
              <span className="text-xs text-muted-foreground">{conversations.length} total</span>
            )}
          </div>
          {loading ? (
            <div className="p-12 text-center text-sm text-muted-foreground">Loading live activity...</div>
          ) : recentConversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                <svg className="h-7 w-7 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              </div>
              <p className="text-sm font-medium text-foreground/80">No activity yet</p>
              <p className="mt-1 text-xs text-muted-foreground max-w-xs">Start a chat to see your conversation history and usage stats here.</p>
              <Link href="/chat" className="btn-primary mt-4 h-9 px-5 text-sm">Start Chatting</Link>
            </div>
          ) : (
            <ul className="divide-y">
              {recentConversations.map((conv) => (
                <li key={conv.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-muted/40 transition-colors">
                  <div className="min-w-0 pr-4">
                    <p className="truncate text-sm font-medium">{conv.title || 'New Chat'}</p>
                    <p className="text-xs text-muted-foreground">
                      Updated {new Date(conv.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <Link href="/chat" className="btn-ghost h-8 px-3 text-xs shrink-0">
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
