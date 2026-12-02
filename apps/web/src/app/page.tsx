import Link from 'next/link';
import { ArrowRight, FlaskConical, MessageSquare, ShieldCheck, Layers } from 'lucide-react';

export const dynamic = 'force-dynamic';

const capabilities = [
  {
    title: 'Single-Cell & Multi-Cell Models',
    desc: 'Rank-based human gene tokenization, 20–50M Transformers from scratch, 4-bit QLoRA up to 3B parameters, and hierarchical multi-cell tissue attention pooling.',
    icon: FlaskConical,
  },
  {
    title: '5-Layer Safety & Transparency',
    desc: 'Role-based access control, healthy-human metadata filters, strict input validation, append-only audit trails, and human review queues.',
    icon: ShieldCheck,
  },
  {
    title: 'Interactive Research Chat',
    desc: 'Ask biology questions, inspect marker genes, run live single-cell classifications, and verify donor-level leakage prevention.',
    icon: MessageSquare,
  },
  {
    title: 'Reproducible & Open-License',
    desc: 'Built strictly on public, de-identified CC0 / CC-BY-4.0 healthy human cohorts with automated Model Card and subgroup fairness audits.',
    icon: Layers,
  },
];

export default async function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold tracking-tight">
              N
            </div>
            <span className="text-base font-semibold tracking-tight">Nesteir</span>
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3">
            <Link href="/biology" className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
              Biology Lab
            </Link>
            <Link href="/chat" className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
              Chat
            </Link>
            <Link href="/sign-in" className="rounded-lg px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted">
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Get Started
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-4xl px-4 sm:px-8 pt-20 pb-16 sm:pt-28 sm:pb-20 text-center">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            Educational Human-Cell Biology Platform
          </p>
          <h1 className="mb-6 text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.08] text-foreground">
            Single-Cell &amp; Multi-Cell Foundation Models, Built Safely.
          </h1>
          <p className="mx-auto mb-10 max-w-2xl text-base sm:text-lg leading-relaxed text-muted-foreground">
            Explore healthy human gene expression, classify cell types and tissue composition, and inspect every prediction through a transparent 5-layer safety gateway.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/sign-in"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Sign in to Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/biology"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border bg-card px-6 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <FlaskConical className="h-4 w-4 text-primary" />
              Run Live Cell Classifier
            </Link>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 sm:px-8 pb-24">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {capabilities.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border bg-card p-6 transition-colors hover:bg-muted/30"
                >
                  <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h2 className="mb-2 text-base font-semibold tracking-tight">{item.title}</h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Nesteir &mdash; Educational Human Single-Cell &amp; Multi-Cell Biology • Healthy Human Data Scope Only
      </footer>
    </div>
  );
}
