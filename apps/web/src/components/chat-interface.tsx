'use client';

import { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Paperclip,
  Share2,
  Terminal,
  X,
} from 'lucide-react';
import Link from 'next/link';
import Markdown from './markdown';
import type { Conversation, Message } from '@/lib/use-conversations';
import { BIOLOGY_STARTER_PROMPTS } from '@/lib/biology-safety';

interface Props {
  conversation: Conversation | null;
  requiresAuth?: boolean;
  onEnsureConversation?: () => Promise<string | null>;
  onAddMessage: (msg: Message, targetId?: string) => void;
}

const IMAGE_EXT = /\.(png|jpg|jpeg|gif|webp|svg)$/i;

export default function ChatInterface({
  conversation,
  requiresAuth = false,
  onEnsureConversation,
  onAddMessage,
}: Props) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [agentMode, setAgentMode] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (conversation) setMessages(conversation.messages);
    else setMessages([]);
  }, [conversation?.id, conversation?.messages?.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing]);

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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const newFiles = Array.from(e.target.files);
    const images = newFiles.filter((f) => IMAGE_EXT.test(f.name));
    if (images.length > 0 && images[0]) {
      setPreviewUrl(URL.createObjectURL(images[0]));
    }
    setFiles((prev) => [...prev, ...newFiles]);
    e.target.value = '';
  };

  const removeFile = (index: number) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const handleSend = async (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || isProcessing) return;

    if (requiresAuth) {
      toast.error('Please sign in to start a private biology conversation.');
      return;
    }

    let convId = conversation?.id || null;
    if (!convId && onEnsureConversation) {
      convId = await onEnsureConversation();
    }
    if (!convId) {
      toast.error('Please sign in to save and restore private conversations.');
      return;
    }

    const userMsg: Message = { role: 'user', content: textToSend };
    setMessages((prev) => [...prev, userMsg]);
    onAddMessage(userMsg, convId);
    setInput('');
    setIsProcessing(true);

    try {
      const res = await fetch('/api/bioscholar/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: convId,
          question: textToSend,
          level: agentMode ? 'advanced' : 'intermediate',
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        const msgText = data.safeAlternative
          ? `${data.error}\n\n**${data.safeAlternative}**`
          : data.error || 'Request failed.';
        const errMsg: Message = { role: 'assistant', content: msgText };
        setMessages((prev) => [...prev, errMsg]);
        return;
      }

      const assistantMsg: Message = {
        id: data.assistantMessage?.id,
        role: 'assistant',
        content: data.assistantMessage?.content || '(no response)',
        citations: data.verifiedCitations || [],
        uncertaintyNote: data.uncertaintyNote,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      onAddMessage(assistantMsg, convId);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send biology query.');
    } finally {
      setIsProcessing(false);
    }
  };

  const isEmpty = messages.length === 0 && !isProcessing;

  const composer = (
    <div className="w-full">
      {files.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {files.map((file, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] px-2.5 py-1 text-xs text-[var(--sb-text-primary)]"
            >
              {IMAGE_EXT.test(file.name) ? (
                <img
                  src={URL.createObjectURL(file)}
                  className="h-5 w-5 rounded object-cover cursor-pointer"
                  onClick={() => setPreviewUrl(URL.createObjectURL(file))}
                  alt={file.name}
                />
              ) : null}
              <span className="max-w-[140px] truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => removeFile(i)}
                className="text-[var(--sb-text-secondary)] hover:text-[var(--sb-text-primary)]"
                aria-label={`Remove ${file.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-[20px] border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-4 pt-3.5 pb-3 shadow-sm transition-colors focus-within:border-[var(--sb-text-secondary)]/60">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="*"
          onChange={handleFileSelect}
          className="hidden"
        />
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
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach file"
              aria-label="Attach file"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--sb-text-secondary)] transition-colors hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAgentMode((a) => !a)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                agentMode
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              {agentMode ? 'Advanced ON' : 'Advanced'}
            </button>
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
                Your scientific research assistant
              </p>
            </div>

            {composer}

            {requiresAuth && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--sb-text-secondary)]">
                <span>Sign in to save private research sessions:</span>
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
          <div
            ref={scrollAreaRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto px-4 py-6 sm:px-8"
          >
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl bg-[var(--sb-bg-hover)] px-4 py-2.5 text-sm leading-relaxed text-[var(--sb-text-primary)] sm:max-w-[75%]">
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ) : (
                    <div className="w-full rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)]/70 px-5 py-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sb-border)] pb-2.5">
                        <div className="flex items-center gap-1.5">
                          {msg.citations && msg.citations.length > 0 ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Verified Literature • {msg.citations.length}{' '}
                              {msg.citations.length === 1 ? 'Source' : 'Sources'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sb-bg-hover)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--sb-text-secondary)]">
                              Educational Synthesis
                            </span>
                          )}
                        </div>
                        {agentMode && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                            <Terminal className="h-3 w-3" />
                            Advanced Mode
                          </span>
                        )}
                      </div>

                      <div className="prose-sm max-w-none leading-relaxed">
                        <Markdown content={msg.content} />
                      </div>

                      {msg.citations && msg.citations.length > 0 && (
                        <div className="mt-4 space-y-2 border-t border-[var(--sb-border)] pt-3">
                          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--sb-text-secondary)]">
                            <span>Trusted Scientific Sources ({msg.citations.length})</span>
                            <span className="font-normal normal-case">Click to inspect record</span>
                          </div>
                          <div className="grid grid-cols-1 gap-2">
                            {msg.citations.map((cit, idx) => (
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
                                    {cit.pmid ? `PMID:${cit.pmid}` : `DOI:${cit.doi}`}
                                  </span>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--sb-text-secondary)]">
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
                                </div>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {msg.uncertaintyNote && (
                        <div className="mt-3 rounded-xl border-l-2 border-emerald-500 bg-[var(--sb-bg-secondary)] px-3 py-2 text-[11px] leading-relaxed text-[var(--sb-text-secondary)]">
                          <span className="font-semibold text-[var(--sb-text-primary)]">
                            Verification Note:{' '}
                          </span>
                          {msg.uncertaintyNote}
                        </div>
                      )}

                      <div className="mt-3 flex items-center gap-1 border-t border-[var(--sb-border)] pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(msg.content);
                            toast.success('Copied');
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
                          title="Copy"
                        >
                          <svg
                            className="h-3.5 w-3.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const blob = new Blob([msg.content], { type: 'text/plain' });
                            const a = document.createElement('a');
                            a.href = URL.createObjectURL(blob);
                            a.download = 'bioscholar-response.txt';
                            a.click();
                            URL.revokeObjectURL(a.href);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
                          title="Download"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (navigator.share) navigator.share({ text: msg.content });
                            else navigator.clipboard.writeText(msg.content);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
                          title="Share"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isProcessing && (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] px-5 py-3.5">
                    <div className="flex gap-1.5">
                      <div className="h-2 w-2 animate-bounce rounded-full bg-[var(--sb-accent)]" />
                      <div className="h-2 w-2 animate-bounce rounded-full bg-[var(--sb-accent)] [animation-delay:0.15s]" />
                      <div className="h-2 w-2 animate-bounce rounded-full bg-[var(--sb-accent)] [animation-delay:0.3s]" />
                    </div>
                  </div>
                </div>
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

      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => {
            setPreviewUrl(null);
            URL.revokeObjectURL(previewUrl);
          }}
        >
          <div className="relative max-h-[85vh] max-w-[90vw]">
            <img
              src={previewUrl}
              alt="Preview"
              className="max-h-[85vh] max-w-[90vw] rounded-2xl shadow-2xl object-contain"
            />
            <button
              onClick={() => {
                setPreviewUrl(null);
                URL.revokeObjectURL(previewUrl);
              }}
              className="absolute -top-3 -right-3 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sb-bg-primary)] shadow-md text-[var(--sb-text-secondary)] hover:text-[var(--sb-text-primary)]"
              type="button"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
