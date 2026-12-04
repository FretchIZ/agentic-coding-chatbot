'use client';

import { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  CopyIcon,
  Download,
  RefreshCcwIcon,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from 'lucide-react';
import Link from 'next/link';
import Markdown from './markdown';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import {
  Message,
  MessageContent,
  MessageFooter,
} from '@/components/ui/message';
import type { Conversation, Message as ChatMessage } from '@/lib/use-conversations';
import { BIOLOGY_STARTER_PROMPTS } from '@/lib/biology-safety';

interface Props {
  conversation: Conversation | null;
  requiresAuth?: boolean;
  onEnsureConversation?: () => Promise<string | null>;
  onAddMessage: (msg: ChatMessage, targetId?: string) => void;
  onUpdateMessages?: (updater: (msgs: ChatMessage[]) => ChatMessage[], targetId?: string) => void;
}

function formatExportText(msg: ChatMessage): string {
  const parts = [msg.content];
  if (msg.citations && msg.citations.length > 0) {
    parts.push(
      '\n---\nTrusted Scientific Sources:\n' +
        msg.citations
          .map((c) => {
            const id = c.pmid ? `PMID:${c.pmid}` : c.doi ? `DOI:${c.doi}` : 'Ref';
            return `- [${id}] ${c.title} (${c.authors}; ${c.journal}, ${c.year ?? 'n.d.'}) ${c.url}`;
          })
          .join('\n'),
    );
  }
  if (msg.uncertaintyNote) {
    parts.push(`\nVerification Note: ${msg.uncertaintyNote}`);
  }
  return parts.join('\n');
}

export default function ChatInterface({
  conversation,
  requiresAuth = false,
  onEnsureConversation,
  onAddMessage,
  onUpdateMessages,
}: Props) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingTrace, setStreamingTrace] = useState<NonNullable<ChatMessage['agentTrace']>>([]);
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [expandedTraces, setExpandedTraces] = useState<Record<number, boolean>>({});
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isProcessing) return;
    if (conversation) setMessages(conversation.messages);
    else setMessages([]);
  }, [conversation?.id, conversation?.updatedAt, isProcessing]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing, streamingText]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 180) + 'px';
    }
  }, [input]);

  const handleScroll = () => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distFromBottom > 120);
  };

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const submitQuery = async (textToSend: string, retryIndex?: number) => {
    if (!textToSend || isProcessing) return;

    // Always ensure a recorded sidebar conversation exists (both signed-in and guest)
    let convId = conversation?.id || null;
    if (!convId && onEnsureConversation) {
      convId = await onEnsureConversation();
    }

    const activeLevel = level;
    const priorHistory = (typeof retryIndex === 'number' ? messages.slice(0, retryIndex) : messages)
      .filter((m) => !m.sendFailed && m.status !== 'error')
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    const targetUserIndex = typeof retryIndex === 'number' ? retryIndex : messages.length;

    if (typeof retryIndex === 'number') {
      setMessages((prev) =>
        prev.map((m, idx) => (idx === retryIndex ? { ...m, sendFailed: false } : m)),
      );
      if (convId && onUpdateMessages) {
        onUpdateMessages(
          (prev) => prev.map((m, idx) => (idx === retryIndex ? { ...m, sendFailed: false } : m)),
          convId,
        );
      }
    } else {
      const userMsg: ChatMessage = { role: 'user', content: textToSend, sendFailed: false };
      setMessages((prev) => [...prev, userMsg]);
      if (convId) onAddMessage(userMsg, convId);
      setInput('');
    }

    setIsProcessing(true);
    setStreamingText('');
    setStreamingTrace([]);

    const markUserSendFailed = () => {
      setMessages((prev) =>
        prev.map((m, idx) => (idx === targetUserIndex ? { ...m, sendFailed: true } : m)),
      );
      if (convId && onUpdateMessages) {
        onUpdateMessages(
          (prev) =>
            prev.map((m, idx) => (idx === targetUserIndex ? { ...m, sendFailed: true } : m)),
          convId,
        );
      }
    };

    try {
      const res = await fetch('/api/bioscholar/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(convId ? { conversationId: convId } : {}),
          question: textToSend,
          level: activeLevel,
          history: priorHistory,
        }),
      });

      if (!res.ok || !res.body) {
        let errPayload: any = null;
        try {
          errPayload = await res.json();
        } catch {
          errPayload = null;
        }
        markUserSendFailed();
        toast.error(errPayload?.error || `Request failed (HTTP ${res.status}).`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let accumulated = '';
      let completed = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (!line.startsWith('data:')) continue;

          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          let payload: any;
          try {
            payload = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (currentEvent === 'trace' && Array.isArray(payload?.agentTrace)) {
            setStreamingTrace(payload.agentTrace);
          } else if (currentEvent === 'token' && typeof payload?.token === 'string') {
            accumulated += payload.token;
            setStreamingText(accumulated);
          } else if (currentEvent === 'refusal') {
            completed = true;
            const msgText = payload?.safeAlternative
              ? `${payload.error}\n\n**${payload.safeAlternative}**`
              : payload?.error || 'Request blocked by scope policy.';
            const refusalMsg: ChatMessage = {
              role: 'assistant',
              content: msgText,
              status: 'safety_refusal',
              agentTrace: payload?.agentTrace,
            };
            setMessages((prev) => [...prev, refusalMsg]);
            if (convId) onAddMessage(refusalMsg, convId);
          } else if (currentEvent === 'done') {
            completed = true;
            const assistantMsg: ChatMessage = {
              id: payload?.assistantMessage?.id,
              role: 'assistant',
              content: payload?.assistantMessage?.content || accumulated || '(no response)',
              citations: payload?.verifiedCitations || [],
              uncertaintyNote: payload?.uncertaintyNote,
              status: 'ok',
              level: payload?.level || activeLevel,
              usedFallbackSynthesis: Boolean(payload?.usedFallbackSynthesis),
              unverifiedCitationIds: payload?.unverifiedCitationIds || [],
              trustLevel: payload?.trustLevel,
              agentTrace: payload?.agentTrace || [],
              feedback: null,
            };
            setMessages((prev) => [...prev, assistantMsg]);
            if (convId) onAddMessage(assistantMsg, convId);
          } else if (currentEvent === 'error') {
            completed = true;
            markUserSendFailed();
            toast.error(payload?.error || 'Streaming failed. Click Retry to resend.');
          }
        }
      }

      if (!completed) {
        markUserSendFailed();
        toast.error('Stream ended unexpectedly. Click Retry to resend.');
      }
    } catch {
      markUserSendFailed();
      toast.error('Failed to send message. Click Retry to resend.');
    } finally {
      setIsProcessing(false);
      setStreamingText('');
      setStreamingTrace([]);
    }
  };

  const handleSend = (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend) return;
    submitQuery(textToSend);
  };

  const handleRegenerate = (assistantIndex: number) => {
    if (isProcessing) return;
    for (let j = assistantIndex - 1; j >= 0; j--) {
      if (messages[j]?.role === 'user') {
        const question = messages[j].content;
        setMessages((prev) => prev.filter((_, idx) => idx !== assistantIndex));
        if (conversation?.id && onUpdateMessages) {
          onUpdateMessages(
            (prev) => prev.filter((_, idx) => idx !== assistantIndex),
            conversation.id,
          );
        }
        submitQuery(question, j);
        return;
      }
    }
  };

  const toggleFeedback = (index: number, value: 'like' | 'dislike') => {
    const applyToggle = (prev: ChatMessage[]) =>
      prev.map((m, idx) => {
        if (idx !== index) return m;
        const next = m.feedback === value ? null : value;
        return { ...m, feedback: next };
      });

    const current = messages[index]?.feedback;
    const next = current === value ? null : value;
    if (next === 'like') toast.success('Marked as helpful');
    else if (next === 'dislike') toast('Feedback recorded');

    setMessages(applyToggle);
    if (conversation?.id && onUpdateMessages) {
      onUpdateMessages(applyToggle, conversation.id);
    }
  };

  const isEmpty = messages.length === 0 && !isProcessing;

  const composer = (
    <div className="w-full">
      <div className="rounded-[20px] border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-4 pt-3.5 pb-3 shadow-sm transition-colors focus-within:border-[var(--sb-text-secondary)]/60">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Ask anything about biology..."
          rows={1}
          disabled={isProcessing}
          className="min-h-[28px] max-h-[180px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--sb-text-primary)] outline-none placeholder:text-[var(--sb-text-secondary)]"
        />
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium capitalize transition-colors ${
                  level === lvl
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]'
                }`}
              >
                {lvl === 'advanced' && <Terminal className="h-3 w-3" />}
                {lvl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleSend()}
            disabled={!input.trim() || isProcessing}
            aria-label="Send message"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sb-text-primary)] text-[var(--sb-bg-primary)] transition-opacity hover:opacity-90 disabled:opacity-25 disabled:cursor-not-allowed"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-full flex-col bg-[var(--sb-bg-main)] text-[var(--sb-text-primary)]">
      {isEmpty ? (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-[680px]">
            <div className="mb-7 text-center">
              <h1 className="text-2xl sm:text-[30px] font-semibold tracking-tight text-[var(--sb-text-primary)]">
                What are you researching?
              </h1>
              <p className="mt-2 text-sm text-[var(--sb-text-secondary)]">
                4-agent verified scientific research assistant
              </p>
            </div>

            {composer}

            {requiresAuth && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--sb-text-secondary)]">
                <span>Chats are recorded in your sidebar on this device. Sign in to sync to your account:</span>
                <Link href="/sign-in" className="font-medium text-[var(--sb-accent)] hover:underline">
                  Sign in
                </Link>
                <Link
                  href="/sign-up"
                  className="rounded-lg border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] px-2.5 py-1 font-medium text-[var(--sb-text-primary)] hover:bg-[var(--sb-bg-hover)]"
                >
                  Create account
                </Link>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              {BIOLOGY_STARTER_PROMPTS.slice(0, 3).map((hint) => (
                <button
                  key={hint}
                  type="button"
                  onClick={() => setInput(hint)}
                  className="rounded-full border border-[var(--sb-border)] bg-[var(--sb-bg-primary)]/60 px-3.5 py-1.5 text-xs text-[var(--sb-text-secondary)] transition-colors hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
                >
                  {hint.length > 52 ? `${hint.slice(0, 52)}...` : hint}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {requiresAuth && (
            <div className="flex items-center justify-between border-b border-[var(--sb-border)] bg-[var(--sb-bg-primary)]/70 px-4 py-1.5 text-[11px] text-[var(--sb-text-secondary)] sm:px-8">
              <span>Recorded in sidebar on this device — sign in to sync across devices.</span>
              <Link href="/sign-in" className="font-medium text-[var(--sb-accent)] hover:underline">
                Sign in
              </Link>
            </div>
          )}

          <div
            ref={scrollAreaRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto px-4 py-8 sm:px-8"
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
              {messages.map((msg, i) => {
                if (msg.role === 'user') {
                  return (
                    <Message key={i} align="end">
                      <MessageContent className="max-w-[85%] sm:max-w-[75%]">
                        <Bubble>
                          <BubbleContent>
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                          </BubbleContent>
                        </Bubble>
                        {msg.sendFailed && (
                          <MessageFooter className="gap-2">
                            <span className="font-normal text-destructive">Failed to send</span>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              title="Retry"
                              aria-label="Retry"
                              onClick={() => submitQuery(msg.content, i)}
                            >
                              <RefreshCcwIcon />
                            </Button>
                          </MessageFooter>
                        )}
                      </MessageContent>
                    </Message>
                  );
                }

                const hasRetracted = Boolean(msg.citations?.some((c) => c.retracted));
                const hasUnverified = Boolean(
                  msg.unverifiedCitationIds && msg.unverifiedCitationIds.length > 0,
                );
                const isCaution = msg.trustLevel === 'caution' || hasRetracted || hasUnverified;
                const isVerified = !isCaution && Boolean(msg.citations && msg.citations.length > 0);
                const isRefusalOrError =
                  msg.status === 'safety_refusal' || msg.status === 'error';

                return (
                  <Message key={i}>
                    <MessageContent className="w-full">
                      <Bubble
                        variant={
                          msg.status === 'safety_refusal'
                            ? 'warning'
                            : msg.status === 'error'
                              ? 'destructive'
                              : 'muted'
                        }
                        className="w-full"
                      >
                        <BubbleContent className="px-5 py-4">
                          {isRefusalOrError ? (
                            <>
                              <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
                                {msg.status === 'safety_refusal' ? (
                                  <>
                                    <ShieldAlert className="h-4 w-4 text-amber-500" />
                                    <span className="text-amber-500">Safety &amp; Scope Policy</span>
                                  </>
                                ) : (
                                  <>
                                    <AlertTriangle className="h-4 w-4 text-red-400" />
                                    <span className="text-red-400">Request Error</span>
                                  </>
                                )}
                              </div>
                              <div className="prose-sm max-w-none leading-relaxed">
                                <Markdown content={msg.content} />
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sb-border)] pb-2.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {isCaution ? (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-500">
                                      <AlertTriangle className="h-3 w-3" />
                                      Verification Caution
                                    </span>
                                  ) : isVerified ? (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                      Verified Literature • {msg.citations!.length}{' '}
                                      {msg.citations!.length === 1 ? 'Source' : 'Sources'}
                                    </span>
                                  ) : msg.trustLevel === 'verified' ? (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                      Nesteir Scope Verified
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sb-bg-hover)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--sb-text-secondary)]">
                                      No Peer-Reviewed Match
                                    </span>
                                  )}

                                  {msg.usedFallbackSynthesis && (
                                    <span className="rounded-full border border-[var(--sb-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--sb-text-secondary)]">
                                      Evidence-Grounded Synthesis
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  {msg.level && (
                                    <span className="text-[11px] font-medium capitalize text-[var(--sb-text-secondary)]">
                                      {msg.level}
                                    </span>
                                  )}
                                  {msg.agentTrace && msg.agentTrace.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedTraces((prev) => ({ ...prev, [i]: !prev[i] }))
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-[var(--sb-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
                                    >
                                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                      <span>{msg.agentTrace.length}-Agent Check</span>
                                      <ChevronDown
                                        className={`h-3 w-3 transition-transform ${
                                          expandedTraces[i] ? 'rotate-180' : ''
                                        }`}
                                      />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {expandedTraces[i] && msg.agentTrace && (
                                <div className="mb-3 grid grid-cols-1 gap-1.5 rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] p-3 text-[11px] sm:grid-cols-2">
                                  {msg.agentTrace.map((step) => (
                                    <div key={step.agent} className="flex items-start gap-2">
                                      <span
                                        className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                                          step.status === 'passed'
                                            ? 'bg-emerald-500'
                                            : step.status === 'caution'
                                              ? 'bg-amber-500'
                                              : 'bg-red-500'
                                        }`}
                                      />
                                      <div className="min-w-0">
                                        <div className="font-semibold text-[var(--sb-text-primary)]">
                                          {step.label}
                                        </div>
                                        <div className="text-[var(--sb-text-secondary)]">
                                          {step.detail}
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="prose-sm max-w-none leading-relaxed">
                                <Markdown content={msg.content} />
                              </div>

                              {msg.citations && msg.citations.length > 0 && (
                                <div className="mt-4 space-y-2 border-t border-[var(--sb-border)] pt-3">
                                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--sb-text-secondary)]">
                                    <span>Trusted Scientific Sources ({msg.citations.length})</span>
                                    <span className="font-normal normal-case">
                                      Click to inspect record
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 gap-2">
                                    {msg.citations.map((cit, idx) => {
                                      const badgeId = cit.pmid
                                        ? `PMID:${cit.pmid}`
                                        : cit.doi
                                          ? `DOI:${cit.doi}`
                                          : 'Reference';
                                      return (
                                        <a
                                          key={cit.pmid || cit.doi || idx}
                                          href={cit.url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="group block rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] p-3 text-xs transition-colors hover:border-emerald-500/50"
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="font-semibold text-[var(--sb-text-primary)] group-hover:text-emerald-500 transition-colors">
                                              {cit.title}
                                            </div>
                                            <span className="shrink-0 rounded-md bg-[var(--sb-bg-hover)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--sb-text-primary)]">
                                              {badgeId}
                                            </span>
                                          </div>
                                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--sb-text-secondary)]">
                                            {cit.authors && <span>{cit.authors}</span>}
                                            {cit.authors && <span>•</span>}
                                            <span>{cit.journal}</span>
                                            <span>•</span>
                                            <span>{cit.year ?? 'n.d.'}</span>
                                            <span>•</span>
                                            <span className="rounded bg-[var(--sb-bg-hover)] px-1.5 py-0.5 text-[10px] font-medium uppercase">
                                              {cit.publicationType === 'primary_research'
                                                ? 'Primary Study'
                                                : cit.publicationType === 'review'
                                                  ? 'Review'
                                                  : 'Reference'}
                                            </span>
                                            {cit.retracted && (
                                              <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-red-400">
                                                Retracted
                                              </span>
                                            )}
                                          </div>
                                        </a>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {msg.uncertaintyNote && (
                                <div
                                  className={`mt-3 rounded-xl border-l-2 bg-[var(--sb-bg-secondary)] px-3 py-2 text-[11px] leading-relaxed text-[var(--sb-text-secondary)] ${
                                    isCaution ? 'border-amber-500' : 'border-emerald-500'
                                  }`}
                                >
                                  <span className="font-semibold text-[var(--sb-text-primary)]">
                                    Verification Note:{' '}
                                  </span>
                                  {msg.uncertaintyNote}
                                </div>
                              )}
                            </>
                          )}
                        </BubbleContent>
                      </Bubble>

                      {!isRefusalOrError && (
                        <MessageFooter>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Copy"
                            title="Copy"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(formatExportText(msg));
                                toast.success('Copied with citations');
                              } catch {
                                toast.error('Unable to copy to clipboard.');
                              }
                            }}
                          >
                            <CopyIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Like"
                            title="Like"
                            onClick={() => toggleFeedback(i, 'like')}
                            className={
                              msg.feedback === 'like'
                                ? 'text-emerald-500 hover:text-emerald-500'
                                : undefined
                            }
                          >
                            <ThumbsUpIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Dislike"
                            title="Dislike"
                            onClick={() => toggleFeedback(i, 'dislike')}
                            className={
                              msg.feedback === 'dislike'
                                ? 'text-amber-500 hover:text-amber-500'
                                : undefined
                            }
                          >
                            <ThumbsDownIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Regenerate"
                            title="Regenerate"
                            onClick={() => handleRegenerate(i)}
                          >
                            <RefreshCcwIcon />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Download"
                            title="Download"
                            onClick={() => {
                              const blob = new Blob([formatExportText(msg)], {
                                type: 'text/plain',
                              });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = 'nesteir-response.txt';
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                          >
                            <Download />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Share"
                            title="Share"
                            onClick={async () => {
                              const text = formatExportText(msg);
                              try {
                                if (navigator.share) await navigator.share({ text });
                                else {
                                  await navigator.clipboard.writeText(text);
                                  toast.success('Copied with citations');
                                }
                              } catch {
                                // User cancelled share sheet
                              }
                            }}
                          >
                            <Share2 />
                          </Button>
                        </MessageFooter>
                      )}
                    </MessageContent>
                  </Message>
                );
              })}

              {isProcessing && (
                <Message>
                  <MessageContent className="w-full">
                    <Bubble variant="muted" className="w-full">
                      <BubbleContent className="px-5 py-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sb-border)] pb-2">
                          <div className="flex items-center gap-2 text-xs text-[var(--sb-text-secondary)]">
                            <div className="flex gap-1">
                              <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--sb-accent)]" />
                              <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--sb-accent)] [animation-delay:0.15s]" />
                              <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--sb-accent)] [animation-delay:0.3s]" />
                            </div>
                            <span>
                              {streamingTrace.length > 0
                                ? streamingTrace[streamingTrace.length - 1].label
                                : 'Starting 4-agent verification...'}
                            </span>
                          </div>
                          {streamingTrace.length > 0 && (
                            <span className="text-[11px] font-medium text-emerald-500">
                              Step {streamingTrace.length}/4
                            </span>
                          )}
                        </div>
                        {streamingText ? (
                          <div className="prose-sm max-w-none leading-relaxed">
                            <Markdown content={streamingText} />
                          </div>
                        ) : (
                          <p className="text-xs text-[var(--sb-text-secondary)]">
                            Retrieving peer-reviewed literature &amp; streaming verified output...
                          </p>
                        )}
                      </BubbleContent>
                    </Bubble>
                  </MessageContent>
                </Message>
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          {showScrollDown && (
            <button
              type="button"
              onClick={scrollToBottom}
              aria-label="Scroll to latest message"
              className="absolute bottom-28 left-1/2 -translate-x-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] text-[var(--sb-text-primary)] shadow-md transition-transform hover:scale-105"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          )}

          <div className="px-4 pb-4 pt-2 sm:px-8">
            <div className="mx-auto max-w-3xl">{composer}</div>
          </div>
        </>
      )}
    </div>
  );
}
