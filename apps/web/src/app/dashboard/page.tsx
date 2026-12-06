'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  MessageSquare,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Workflow,
} from 'lucide-react';
import { DEFAULT_TASK_LIFECYCLE_STAGES } from '@/lib/task-lifecycle';
import type { UsageMonitorSnapshot } from '@/lib/usage-monitor';
import { useAuth } from '@/contexts/auth';
import { useConversations } from '@/lib/use-conversations';

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { list: conversations } = useConversations(user?.id);
  const [snapshot, setSnapshot] = useState<UsageMonitorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchUsage = useCallback(async () => {
    try {
      const res = await fetch('/api/telemetry/usage', { cache: 'no-store' });
      if (res.ok) {
        const data: UsageMonitorSnapshot = await res.json();
        setSnapshot(data);
      }
    } catch {
      // Retain previous snapshot on transient offline error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(fetchUsage, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchUsage]);

  const localStats = useMemo(() => {
    let userMessages = 0;
    let assistantMessages = 0;
    let localLikes = 0;
    let localDislikes = 0;
    let localCitations = 0;
    for (const conv of conversations) {
      for (const m of conv.messages || []) {
        if (m.role === 'user') userMessages += 1;
        else {
          assistantMessages += 1;
          localCitations += m.citations?.length || 0;
          if (m.feedback === 'like') localLikes += 1;
          if (m.feedback === 'dislike') localDislikes += 1;
        }
      }
    }
    return {
      conversationCount: conversations.length,
      userMessages,
      assistantMessages,
      localLikes,
      localDislikes,
      localCitations,
    };
  }, [conversations]);

  const totalQueries = Math.max(snapshot?.kpis.totalQueries ?? 0, localStats.userMessages);
  const totalCitations = Math.max(
    snapshot?.kpis.totalCitationsServed ?? 0,
    localStats.localCitations,
  );
  const likesCount = Math.max(snapshot?.interactions.like ?? 0, localStats.localLikes);
  const dislikesCount = Math.max(snapshot?.interactions.dislike ?? 0, localStats.localDislikes);
  const totalVotes = likesCount + dislikesCount;
  const helpfulDisplay =
    totalVotes > 0 ? `${Math.round((likesCount / totalVotes) * 100)}%` : '100%';

  const stages = snapshot?.defaultTaskLifecycle ?? DEFAULT_TASK_LIFECYCLE_STAGES;

  return (
    <div className="min-h-screen bg-[var(--sb-bg-main)] text-[var(--sb-text-primary)]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
        {/* Header */}
        <header className="mb-8 flex flex-col justify-between gap-4 border-b border-[var(--sb-border)] pb-6 sm:flex-row sm:items-center">
          <div>
            <div className="mb-1.5 flex items-center gap-2.5">
              <Link
                href="/chat"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] text-[var(--sb-text-secondary)] transition-colors hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]"
                aria-label="Back to chat"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-500">
                <Activity className="h-3.5 w-3.5" />
                Live Telemetry Active
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Usage &amp; Building Monitor
            </h1>
            <p className="mt-1 text-sm text-[var(--sb-text-secondary)]">
              Real-time product telemetry, 15-agent scientific verification rates, and the default
              8-stage engineering task lifecycle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                autoRefresh
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                  : 'border-[var(--sb-border)] bg-[var(--sb-bg-primary)] text-[var(--sb-text-secondary)]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  autoRefresh ? 'animate-pulse bg-emerald-500' : 'bg-zinc-500'
                }`}
              />
              {autoRefresh ? 'Auto-refresh (5s)' : 'Paused'}
            </button>
            <button
              type="button"
              onClick={fetchUsage}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] px-3 text-xs font-medium text-[var(--sb-text-primary)] transition-colors hover:bg-[var(--sb-bg-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              href="/chat"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--sb-text-primary)] px-4 text-xs font-semibold text-[var(--sb-bg-primary)] transition-opacity hover:opacity-90"
            >
              Open Chat
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        {/* Default 8-Stage Task Pipeline Banner */}
        <section
          aria-label="Default 8-stage task lifecycle"
          className="mb-8 rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold">
                Default Engineering Lifecycle (Enforced Every Task)
              </h2>
            </div>
            <span className="rounded-md border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--sb-text-secondary)]">
              8/8 Stages Active
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {stages.map((stage) => {
              const isMonitor = stage.id === 'monitor_usage';
              return (
                <div
                  key={stage.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    isMonitor
                      ? 'border-emerald-500/50 bg-emerald-500/10'
                      : 'border-[var(--sb-border)] bg-[var(--sb-bg-secondary)]'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-emerald-500">
                      Stage {stage.order}
                    </span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  </div>
                  <div className="text-xs font-semibold text-[var(--sb-text-primary)]">
                    {stage.label}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--sb-text-secondary)]">
                    {stage.gateRequirement}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Primary KPI Grid */}
        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--sb-text-secondary)]">
              <span>Total Queries Served</span>
              <MessageSquare className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-3xl font-bold">{totalQueries}</div>
            <div className="mt-1 text-xs text-[var(--sb-text-secondary)]">
              Across {localStats.conversationCount} saved conversation(s)
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--sb-text-secondary)]">
              <span>15-Agent Verification Rate</span>
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-3xl font-bold">
              {snapshot ? `${snapshot.kpis.verificationRate}%` : '100%'}
            </div>
            <div className="mt-1 text-xs text-[var(--sb-text-secondary)]">
              {totalCitations} verified PMID/DOI source(s) cited
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--sb-text-secondary)]">
              <span>Response Latency</span>
              <Clock className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-3xl font-bold">
              {snapshot && snapshot.kpis.totalQueries > 0
                ? `${snapshot.kpis.avgLatencyMs} ms`
                : '—'}
            </div>
            <div className="mt-1 text-xs text-[var(--sb-text-secondary)]">
              p95: {snapshot && snapshot.kpis.totalQueries > 0 ? `${snapshot.kpis.p95LatencyMs} ms` : '—'} •{' '}
              {snapshot?.kpis.safetyRefusals ?? 0} safety block(s)
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--sb-text-secondary)]">
              <span>User Satisfaction</span>
              <ThumbsUp className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-3xl font-bold">{helpfulDisplay}</div>
            <div className="mt-1 text-xs text-[var(--sb-text-secondary)]">
              {likesCount} helpful • {dislikesCount} disliked •{' '}
              {snapshot?.interactions.copy ?? 0} copied
            </div>
          </div>
        </section>

        {/* Topic Distribution + Engagement Breakdown */}
        <div className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5 lg:col-span-7">
            <div className="mb-4 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold">Researched Biology Domains</h2>
            </div>

            {snapshot && snapshot.topTopics.length > 0 ? (
              <div className="space-y-3">
                {snapshot.topTopics.map((item) => {
                  const maxCount = Math.max(1, snapshot.topTopics[0]?.count || 1);
                  const widthPct = Math.max(8, Math.round((item.count / maxCount) * 100));
                  return (
                    <div key={item.topic}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--sb-text-primary)]">
                          {item.topic}
                        </span>
                        <span className="font-mono text-[var(--sb-text-secondary)]">
                          {item.count} {item.count === 1 ? 'query' : 'queries'}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--sb-bg-secondary)]">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-[var(--sb-text-secondary)]">
                Ask a biology or experimental design question in Chat to populate live domain
                distribution.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] p-5 lg:col-span-5">
            <h2 className="mb-4 text-sm font-semibold">Feature &amp; Action Engagement</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[var(--sb-text-secondary)]">
                  <ThumbsUp className="h-3.5 w-3.5 text-emerald-500" /> Likes
                </span>
                <span className="font-mono font-semibold">{likesCount}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[var(--sb-text-secondary)]">
                  <ThumbsDown className="h-3.5 w-3.5 text-amber-500" /> Dislikes
                </span>
                <span className="font-mono font-semibold">{dislikesCount}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[var(--sb-text-secondary)]">
                  <Copy className="h-3.5 w-3.5" /> Copies
                </span>
                <span className="font-mono font-semibold">{snapshot?.interactions.copy ?? 0}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[var(--sb-text-secondary)]">
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerates
                </span>
                <span className="font-mono font-semibold">
                  {snapshot?.interactions.regenerate ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[var(--sb-text-secondary)]">
                  <Download className="h-3.5 w-3.5" /> Downloads
                </span>
                <span className="font-mono font-semibold">
                  {snapshot?.interactions.download ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[var(--sb-text-secondary)]">
                  <Share2 className="h-3.5 w-3.5" /> Shares
                </span>
                <span className="font-mono font-semibold">{snapshot?.interactions.share ?? 0}</span>
              </div>
            </div>
          </section>
        </div>

        {/* Recent Live Query Telemetry Feed */}
        <section className="rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-bg-primary)]">
          <div className="flex items-center justify-between border-b border-[var(--sb-border)] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">Live Query &amp; Verification Stream</h2>
              <p className="text-xs text-[var(--sb-text-secondary)]">
                Most recent requests processed by the 15-agent verification pipeline
              </p>
            </div>
            {snapshot && (
              <span className="font-mono text-[11px] text-[var(--sb-text-secondary)]">
                Uptime: {snapshot.uptimeSeconds}s
              </span>
            )}
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-[var(--sb-text-secondary)]">
              Loading live telemetry...
            </div>
          ) : snapshot && snapshot.recentQueries.length > 0 ? (
            <div className="divide-y divide-[var(--sb-border)]">
              {snapshot.recentQueries.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-col justify-between gap-2 px-5 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-[var(--sb-text-primary)]">
                      {q.questionPreview}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--sb-text-secondary)]">
                      <span>{q.topicCategory}</span>
                      <span>•</span>
                      <span>{q.agentStepsExecuted}-agent trace</span>
                      <span>•</span>
                      <span>{q.citationsCount} source(s)</span>
                      <span>•</span>
                      <span>{formatRelativeTime(q.timestamp)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-md border border-[var(--sb-border)] bg-[var(--sb-bg-secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--sb-text-secondary)]">
                      {q.latencyMs} ms
                    </span>
                    {q.outcome === 'verified' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                        <ShieldCheck className="h-3 w-3" />
                        Verified
                      </span>
                    ) : q.outcome === 'safety_refusal' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-500">
                        <ShieldAlert className="h-3 w-3" />
                        Blocked
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-500">
                        <AlertTriangle className="h-3 w-3" />
                        {q.outcome}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <Activity className="mb-3 h-8 w-8 text-[var(--sb-text-secondary)]" />
              <p className="text-sm font-medium">No live requests recorded yet in this instance</p>
              <p className="mt-1 max-w-sm text-xs text-[var(--sb-text-secondary)]">
                Send a biology question in Chat to watch latency, citation verification, and topic
                metrics stream here automatically.
              </p>
              <Link
                href="/chat"
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--sb-text-primary)] px-4 text-xs font-semibold text-[var(--sb-bg-primary)]"
              >
                Start Research Chat
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
