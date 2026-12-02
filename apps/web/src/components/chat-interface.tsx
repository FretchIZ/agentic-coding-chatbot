'use client';

import { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { Plus, X, Send, Sparkles, Share2, Download, Terminal, ImageIcon } from 'lucide-react';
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
  const [streamingContent, setStreamingContent] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [agentMode, setAgentMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (conversation) setMessages(conversation.messages);
    else setMessages([]);
  }, [conversation?.id, conversation?.messages?.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
    }
  }, [input]);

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

  const handleSend = async () => {
    if (!input.trim() || isProcessing) return;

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

    const question = input.trim();
    const userMsg: Message = { role: 'user', content: question };
    const updated = [...messages, userMsg];
    setMessages(updated);
    onAddMessage(userMsg, convId);
    setInput('');
    setIsProcessing(true);
    setStreamingContent('');

    try {
      const res = await fetch('/api/bioscholar/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: convId,
          question,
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
      setStreamingContent('');
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className={`h-5 w-5 ${agentMode ? 'text-emerald-500' : 'text-primary'}`} />
            <h1 className="text-lg font-semibold">{agentMode ? 'Nesteir Bio Agent' : 'Nesteir'}</h1>
          </div>
          <button
            onClick={() => setAgentMode((a) => !a)}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all ${
              agentMode
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm'
                : 'text-muted-foreground hover:bg-muted'
            }`}
            type="button"
          >
            <Terminal className="h-3.5 w-3.5" />
            {agentMode ? 'Bio Agent ON' : 'Bio Agent'}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        {messages.length === 0 && !isProcessing && (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center">
            <div className="animate-fade-in w-full text-center">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                {agentMode ? 'Autonomous Pipeline Mode' : 'Human-Cell Biology Research'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {agentMode ? 'Nesteir Biology Pipeline Agent' : 'What would you like to explore?'}
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
                {agentMode
                  ? 'Inspect datasets, verify leakage-free donor splits, run 4-bit QLoRA configs, or audit safety layers.'
                  : 'Classify healthy human single-cell and multi-cell profiles, inspect marker genes, or review model safety.'}
              </p>
              {requiresAuth && (
                <div className="mt-5 inline-flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-xs">
                  <span className="text-muted-foreground">Sign in to save private biology sessions:</span>
                  <Link href="/sign-in" className="font-medium text-primary hover:underline">Sign In</Link>
                  <Link href="/sign-up" className="rounded-lg bg-primary px-2.5 py-1 font-medium text-primary-foreground">
                    Create Account
                  </Link>
                </div>
              )}
              <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {BIOLOGY_STARTER_PROMPTS.slice(0, 4).map((hint) => (
                  <button
                    key={hint}
                    onClick={() => {
                      setInput(hint);
                    }}
                    className="rounded-xl border bg-card px-4 py-3 text-xs leading-relaxed text-foreground/85 transition-colors hover:bg-muted/70 hover:text-foreground"
                    type="button"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`animate-fade-in mb-4 flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-4 py-2.5 sm:max-w-[75%] ${
                msg.role === 'user'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : agentMode
                    ? 'bg-emerald-500/5 border border-emerald-500/10 shadow-sm'
                    : 'bg-muted/80 shadow-sm backdrop-blur-sm'
              }`}
            >
              {msg.role === 'user' ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
              ) : (
                <>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <div className="flex items-center gap-1.5">
                      {msg.citations && msg.citations.length > 0 ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Verified Literature • {msg.citations.length} {msg.citations.length === 1 ? 'Source' : 'Sources'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Educational Synthesis
                        </span>
                      )}
                    </div>
                    {agentMode && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                        <Terminal className="h-3 w-3" />
                        Advanced Mode
                      </span>
                    )}
                  </div>
                  <div className="prose-sm max-w-none leading-relaxed">
                    <Markdown content={msg.content} />
                  </div>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-border/50 pt-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span>Trusted Scientific Sources ({msg.citations.length})</span>
                        <span className="font-normal normal-case">Click to inspect original record</span>
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {msg.citations.map((cit, idx) => (
                          <a
                            key={cit.pmid || cit.doi || idx}
                            href={cit.url}
                            target="_blank"
                            rel="noreferrer"
                            className="group block rounded-xl border border-border/70 bg-background/85 p-3 text-xs transition-all hover:border-primary/50 hover:bg-background"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-foreground group-hover:text-primary transition-colors">
                                {cit.title}
                              </div>
                              <span className="shrink-0 rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-foreground">
                                {cit.pmid ? `PMID:${cit.pmid}` : `DOI:${cit.doi}`}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              <span>{cit.journal}</span>
                              <span>•</span>
                              <span>{cit.year ?? 'n.d.'}</span>
                              <span>•</span>
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase">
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
                    <div className="mt-3 rounded-xl border-l-2 border-primary bg-background/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                      <span className="font-semibold text-foreground">Verification Note: </span>
                      {msg.uncertaintyNote}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1 border-t border-border/40 pt-1.5">
                    <button
                      onClick={() => { navigator.clipboard.writeText(msg.content); toast.success('Copied'); }}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      title="Copy"
                    >
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    </button>
                    <button
                      onClick={() => { const blob = new Blob([msg.content], { type: 'text/plain' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `sai-response.txt`; a.click(); URL.revokeObjectURL(a.href); }}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      title="Download"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => { if (navigator.share) navigator.share({ text: msg.content }); else navigator.clipboard.writeText(msg.content); }}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      title="Share"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
        {streamingContent && (
          <div className="animate-fade-in mb-4 flex justify-start">
            <div className={`max-w-[90%] rounded-2xl px-4 py-2.5 sm:max-w-[75%] ${
              agentMode
                ? 'bg-emerald-500/5 border border-emerald-500/10 shadow-sm'
                : 'bg-muted/80 shadow-sm backdrop-blur-sm'
            }`}>
              {agentMode && (
                <div className="mb-1.5 flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-xs font-medium text-emerald-500">Agent</span>
                </div>
              )}
              <Markdown content={streamingContent} />
            </div>
          </div>
        )}
        {isProcessing && !streamingContent && (
          <div className="animate-fade-in mb-4 flex justify-start">
            <div className="rounded-2xl bg-muted/80 px-5 py-4 shadow-sm backdrop-blur-sm">
              <div className="flex gap-1.5">
                <div className="h-2 w-2 animate-bounce rounded-full bg-primary/60" />
                <div className="h-2 w-2 animate-bounce rounded-full bg-primary/60 [animation-delay:0.15s]" />
                <div className="h-2 w-2 animate-bounce rounded-full bg-primary/60 [animation-delay:0.3s]" />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t bg-background/95 backdrop-blur-sm">
        <div className="mx-auto max-w-4xl px-3 pb-3 pt-2 sm:px-6">
          {files.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {files.map((file, i) => (
                <div
                  key={i}
                  className="animate-fade-in flex items-center gap-1.5 rounded-xl border bg-muted/50 px-2 py-1 text-xs shadow-sm"
                >
                  {IMAGE_EXT.test(file.name) ? (
                    <img
                      src={URL.createObjectURL(file)}
                      className="h-6 w-6 rounded object-cover cursor-pointer"
                      onClick={() => setPreviewUrl(URL.createObjectURL(file))}
                      alt={file.name}
                    />
                  ) : null}
                  <span className="max-w-[120px] truncate">{file.name}</span>
                  <button onClick={() => removeFile(i)} className="text-muted-foreground hover:text-foreground">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-input bg-background p-2 shadow-sm transition-shadow focus-within:shadow-md focus-within:ring-2 focus-within:ring-ring/30">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="*"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors hover:bg-primary/20"
              type="button"
              title="Attach file"
            >
              <Plus className="h-4 w-4" />
            </button>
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
              placeholder={agentMode ? 'Ask the biology pipeline agent to inspect, train, or evaluate...' : 'Ask a human single-cell or multi-cell biology question...'}
              rows={1}
              className="min-h-[36px] flex-1 resize-none bg-transparent px-1 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
              disabled={isProcessing}
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || isProcessing}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed"
              type="button"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in"
          onClick={() => { setPreviewUrl(null); URL.revokeObjectURL(previewUrl); }}
        >
          <div className="relative max-h-[85vh] max-w-[90vw] animate-fade-in-scale">
            <img src={previewUrl} alt="Preview" className="max-h-[85vh] max-w-[90vw] rounded-2xl shadow-2xl object-contain" />
            <button
              onClick={() => { setPreviewUrl(null); URL.revokeObjectURL(previewUrl); }}
              className="absolute -top-3 -right-3 flex h-8 w-8 items-center justify-center rounded-full bg-background shadow-md text-muted-foreground hover:text-foreground"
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
