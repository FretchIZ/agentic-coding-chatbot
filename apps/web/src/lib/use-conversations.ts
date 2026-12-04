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
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: string;
  updatedAt: string;
}

export function useConversations() {
  const [list, setList] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await fetch('/api/conversations', { cache: 'no-store' });
      if (res.status === 401) {
        setRequiresAuth(true);
        setList([]);
        setActiveId(null);
        return;
      }
      if (res.ok) {
        setRequiresAuth(false);
        const data: Conversation[] = await res.json();
        setList(data);
        if (data.length > 0) {
          setActiveId((prev) => prev ?? data[0].id);
        }
      }
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const active = list.find((c) => c.id === activeId) || null;

  const ensureLoaded = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/conversations/${id}`, { cache: 'no-store' });
      if (res.status === 401) {
        setRequiresAuth(true);
        return;
      }
      if (res.ok) {
        const data: Conversation = await res.json();
        setList((prev) =>
          prev.map((c) => (c.id === id ? { ...c, title: data.title, messages: data.messages || [] } : c)),
        );
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (activeId) {
      ensureLoaded(activeId);
    }
  }, [activeId, ensureLoaded]);

  const create = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New Biology Session' }),
      });
      if (res.status === 401) {
        setRequiresAuth(true);
        return null;
      }
      if (!res.ok) return null;
      const conv: Conversation = await res.json();
      setList((prev) => [conv, ...prev]);
      setActiveId(conv.id);
      return conv.id;
    } catch {
      return null;
    }
  }, []);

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
      setList((prev) =>
        prev.map((c) => {
          if (c.id !== cid) return c;
          const nextMsgs = [...c.messages, msg];
          const nextTitle =
            c.title === 'New Biology Session' || c.title === 'New Chat'
              ? msg.role === 'user'
                ? msg.content.slice(0, 60)
                : c.title
              : c.title;
          return { ...c, title: nextTitle, messages: nextMsgs, updatedAt: new Date().toISOString() };
        }),
      );
    },
    [activeId],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
        if (!res.ok) return;
        setList((prev) => {
          const next = prev.filter((c) => c.id !== id);
          if (activeId === id) setActiveId(next[0]?.id || null);
          return next;
        });
      } catch {
        // Ignore transient network errors
      }
    },
    [activeId],
  );

  return { list, activeId, active, ready, requiresAuth, create, select, addMessage, remove, reload: loadList };
}
