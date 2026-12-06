'use client';

import { useState, useCallback, useEffect } from 'react';
import type { CitationMetadata } from '@/lib/bioscholar-store';
import type { AgentStepTrace } from '@/lib/bioscholar-workflow';

export interface Message {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: CitationMetadata[];
  uncertaintyNote?: string;
  status?: 'ok' | 'safety_refusal' | 'error';
  level?: 'beginner' | 'intermediate' | 'advanced';
  usedFallbackSynthesis?: boolean;
  unverifiedCitationIds?: string[];
  trustLevel?: 'verified' | 'caution' | 'ungrounded';
  agentTrace?: AgentStepTrace[];
  sendFailed?: boolean;
  feedback?: 'like' | 'dislike' | null;
  createdAt?: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  preview?: string;
  messageCount?: number;
  createdAt: string;
  updatedAt: string;
}

function getStorageKey(scopeId: string): string {
  return `nesteir_conversations_v2_${scopeId}`;
}

function cleanPreviewText(raw: string): string {
  return (raw || '')
    .replace(/^###\s*Direct Summary\s*$/gim, '')
    .replace(
      /^(Structured summary grounded in verified peer-reviewed literature|Plain-language overview based on verified peer-reviewed sources|Technical evidence synthesis from retrieved primary & review literature):\s*$/gim,
      '',
    )
    .replace(
      /\n*###\s*(?:Experimental Design\s*&\s*Controls|Key Evidence|Limitations\s*&\s*Verification)[\s\S]*$/gi,
      '',
    )
    .replace(/\s*\(\s*(?:PMID|DOI)\s*:[^)]+\)/gi, '')
    .replace(/^#+\s+/gm, '')
    .replace(/[*_`>-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function enrichConversation(conv: Conversation): Conversation {
  const msgs = Array.isArray(conv.messages) ? conv.messages : [];
  const lastMsg = msgs[msgs.length - 1];
  return {
    ...conv,
    messages: msgs,
    messageCount: msgs.length,
    preview: lastMsg ? cleanPreviewText(lastMsg.content) : conv.preview,
  };
}

function readLocalConversations(scopeId: string): Conversation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(enrichConversation);
  } catch {
    return [];
  }
}

function writeLocalConversations(scopeId: string, list: Conversation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(scopeId), JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeServerAndLocal(serverList: Conversation[], localList: Conversation[]): Conversation[] {
  const byId = new Map<string, Conversation>();
  for (const lc of localList) {
    byId.set(lc.id, enrichConversation(lc));
  }
  for (const sc of serverList) {
    const existing = byId.get(sc.id);
    if (!existing) {
      byId.set(sc.id, enrichConversation(sc));
    } else {
      const mergedMessages =
        sc.messages && sc.messages.length >= existing.messages.length
          ? sc.messages
          : existing.messages;
      const mergedTitle =
        sc.title && sc.title !== 'New Biology Session' ? sc.title : existing.title;
      byId.set(
        sc.id,
        enrichConversation({
          ...existing,
          ...sc,
          title: mergedTitle,
          messages: mergedMessages,
          updatedAt:
            new Date(sc.updatedAt).getTime() > new Date(existing.updatedAt).getTime()
              ? sc.updatedAt
              : existing.updatedAt,
        }),
      );
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export function useConversations(userId?: string | null) {
  const scopeId = userId || 'guest';
  const [list, setList] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState(false);

  const persistAndSet = useCallback(
    (updater: (prev: Conversation[]) => Conversation[]) => {
      setList((prev) => {
        const next = updater(prev).map(enrichConversation);
        writeLocalConversations(scopeId, next);
        return next;
      });
    },
    [scopeId],
  );

  const loadList = useCallback(async () => {
    const localCached = readLocalConversations(scopeId);
    if (localCached.length > 0) {
      setList(localCached);
      setActiveId((prev) => prev ?? localCached[0].id);
    }

    try {
      const res = await fetch('/api/conversations', { cache: 'no-store' });
      if (res.status === 401) {
        setRequiresAuth(true);
        const guestCached = readLocalConversations('guest');
        setList(guestCached);
        setActiveId((prev) =>
          prev && guestCached.some((c) => c.id === prev) ? prev : guestCached[0]?.id ?? null,
        );
        return;
      }
      if (res.ok) {
        setRequiresAuth(false);
        const serverData: Conversation[] = await res.json();
        const merged = mergeServerAndLocal(serverData, localCached);
        writeLocalConversations(scopeId, merged);
        setList(merged);
        if (merged.length > 0) {
          setActiveId((prev) =>
            prev && merged.some((c) => c.id === prev) ? prev : merged[0].id,
          );
        } else {
          setActiveId(null);
        }
      }
    } catch {
      // Keep local cached conversations on offline/network error
    } finally {
      setReady(true);
    }
  }, [scopeId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const active = list.find((c) => c.id === activeId) || null;

  const ensureLoaded = useCallback(
    async (id: string) => {
      if (id.startsWith('conv_local_') || requiresAuth) return;
      try {
        const res = await fetch(`/api/conversations/${id}`, { cache: 'no-store' });
        if (res.status === 401) {
          setRequiresAuth(true);
          return;
        }
        if (res.ok) {
          const data: Conversation = await res.json();
          persistAndSet((prev) =>
            prev.map((c) => {
              if (c.id !== id) return c;
              const serverMsgs = Array.isArray(data.messages) ? data.messages : [];
              // Never overwrite locally recorded messages with an empty cold-container response
              const bestMsgs = serverMsgs.length >= c.messages.length ? serverMsgs : c.messages;
              const bestTitle =
                data.title && data.title !== 'New Biology Session' ? data.title : c.title;
              return { ...c, title: bestTitle, messages: bestMsgs };
            }),
          );
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [persistAndSet, requiresAuth],
  );

  useEffect(() => {
    if (activeId) {
      ensureLoaded(activeId);
    }
  }, [activeId, ensureLoaded]);

  const create = useCallback(
    async (initialTitle = 'New Research Chat'): Promise<string> => {
      const existingEmpty = list.find((c) => c.messages.length === 0);
      if (existingEmpty) {
        setActiveId(existingEmpty.id);
        return existingEmpty.id;
      }

      const now = new Date().toISOString();
      const makeLocalFallback = (): Conversation => ({
        id: `conv_local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        title: initialTitle,
        messages: [],
        messageCount: 0,
        createdAt: now,
        updatedAt: now,
      });

      if (!requiresAuth) {
        try {
          const res = await fetch('/api/conversations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: initialTitle }),
          });
          if (res.status === 401) {
            setRequiresAuth(true);
          } else if (res.ok) {
            const conv: Conversation = await res.json();
            const enriched = enrichConversation({ ...conv, messages: conv.messages || [] });
            persistAndSet((prev) => [enriched, ...prev]);
            setActiveId(enriched.id);
            return enriched.id;
          }
        } catch {
          // Fall back to local conversation record
        }
      }

      const localConv = makeLocalFallback();
      persistAndSet((prev) => [localConv, ...prev]);
      setActiveId(localConv.id);
      return localConv.id;
    },
    [list, persistAndSet, requiresAuth],
  );

  const select = useCallback(
    (id: string) => {
      setActiveId(id);
      ensureLoaded(id);
    },
    [ensureLoaded],
  );

  const addMessage = useCallback(
    (msg: Message, targetId?: string) => {
      const cid = targetId || activeId;
      if (!cid) return;
      const stamped: Message = { ...msg, createdAt: msg.createdAt || new Date().toISOString() };
      persistAndSet((prev) =>
        prev.map((c) => {
          if (c.id !== cid) return c;
          const nextMsgs = [...c.messages, stamped];
          const isDefaultTitle =
            c.title === 'New Biology Session' ||
            c.title === 'New Research Chat' ||
            c.title === 'New Chat';
          const nextTitle =
            isDefaultTitle && msg.role === 'user' ? msg.content.slice(0, 60) : c.title;
          return {
            ...c,
            title: nextTitle,
            messages: nextMsgs,
            updatedAt: new Date().toISOString(),
          };
        }),
      );
    },
    [activeId, persistAndSet],
  );

  const updateMessages = useCallback(
    (updater: (msgs: Message[]) => Message[], targetId?: string) => {
      const cid = targetId || activeId;
      if (!cid) return;
      persistAndSet((prev) =>
        prev.map((c) => {
          if (c.id !== cid) return c;
          return {
            ...c,
            messages: updater(c.messages),
            updatedAt: new Date().toISOString(),
          };
        }),
      );
    },
    [activeId, persistAndSet],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!id.startsWith('conv_local_') && !requiresAuth) {
        try {
          await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
        } catch {
          // Proceed with local removal even if container lacked record
        }
      }
      setList((prev) => {
        const next = prev.filter((c) => c.id !== id);
        writeLocalConversations(scopeId, next);
        if (activeId === id) {
          setActiveId(next[0]?.id || null);
        }
        return next;
      });
    },
    [activeId, requiresAuth, scopeId],
  );

  return {
    list,
    activeId,
    active,
    ready,
    requiresAuth,
    create,
    select,
    addMessage,
    updateMessages,
    remove,
    reload: loadList,
  };
}
