import Link from 'next/link';
import {
  ArrowRight,
  Dna,
  FlaskConical,
  Layers,
  Microscope,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import ChromosomeHelix from '@/components/chromosome-helix';

export const dynamic = 'force-dynamic';

const biologyTopics = [
  {
    category: 'Genomics & Chromatin',
    title: 'Chromosome & Chromatin Organization',
    desc: 'Explore how human DNA compacts around histones into nucleosomes, topologically associating domains (TADs), centromeres, and telomeres.',
    markers: ['HIST1H1E', 'CTCF', 'TERT'],
    href: '/chat',
    icon: Dna,
  },
  {
    category: 'Transcriptomics',
    title: 'Single-Cell RNA-seq & Cell Atlases',
    desc: 'Inspect rank-based human gene expression across Tabula Sapiens (24 healthy organs) and donor-level leakage-free train/test splits.',
    markers: ['Geneformer', 'scGPT', 'Tabula Sapiens'],
    href: '/biology',
    icon: Microscope,
  },
  {
    category: 'Immunology',
    title: 'Human PBMC Immune Cell Markers',
    desc: 'Classify healthy human CD4+ T cells, CD8+ T cells, B cells, NK cells, monocytes, and dendritic cells with verified peer-reviewed markers.',
    markers: ['CD3D', 'MS4A1', 'NKG7', 'LYZ'],
    href: '/chat',
    icon: Sparkles,
  },
  {
    category: 'Structural Biology',
    title: 'Protein Sequences & AlphaFold 3D',
    desc: 'Look up human proteins in UniProtKB, inspect ESM-2 evolutionary embeddings, and check AlphaFold DB per-residue pLDDT confidence.',
    markers: ['UniProtKB', 'ESM-2', 'pLDDT'],
    href: '/biology',
    icon: FlaskConical,
  },
  {
    category: 'Tissue Biology',
    title: 'Multi-Cell Tissue Microenvironments',
    desc: 'Model cell-cell signaling and tissue-level composition with hierarchical multi-cell attention pooling across healthy human cohorts.',
    markers: ['Attention Pooling', 'Tissue Atlas'],
    href: '/biology',
    icon: Layers,
  },
  {
    category: 'Responsible Bio-AI',
    title: '5-Layer Safety & Verified Citations',
    desc: 'Every answer is checked against a biological scope policy, grounded in Europe PMC / PubMed records, and audited for subgroup fairness.',
    markers: ['Europe PMC', 'PMID/DOI', 'CC-BY-4.0'],
    href: '/chat',
    icon: ShieldCheck,
  },
];

export default async function HomePage() {
  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: '#EEF2F4', color: '#14202B' }}
    >
      <header
        className="sticky top-0 z-40 border-b bg-white/90 backdrop-blur-md"
        style={{ borderColor: '#D5DDE2' }}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-[#14202B] no-underline">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#0F6E6E"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
            <span className="text-[19px] font-semibold tracking-[-0.01em]">Nesteir</span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/biology"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-[#4A5866] transition-colors hover:text-[#14202B]"
            >
              Biology Lab
            </Link>
            <Link
              href="/chat"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-[#4A5866] transition-colors hover:text-[#14202B]"
            >
              Chat
            </Link>
            <Link
              href="/sign-in"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-[#14202B] transition-colors hover:bg-[#EEF2F4]"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex h-9 items-center rounded-[8px] bg-[#0F6E6E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C5A5A]"
            >
              Create account
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero with Spiraling Rotating Chromosome */}
        <section className="mx-auto max-w-6xl px-4 sm:px-8 pt-12 pb-16 sm:pt-20 sm:pb-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div
                className="mb-4 inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1 text-xs font-semibold text-[#0F6E6E]"
                style={{ borderColor: '#D5DDE2' }}
              >
                <Dna className="h-3.5 w-3.5" />
                Educational Human-Cell &amp; Genomics Platform
              </div>
              <h1 className="mb-5 text-4xl sm:text-5xl font-bold tracking-[-0.025em] leading-[1.08] text-[#14202B]">
                Human Chromosomes, Single-Cell &amp; Multi-Cell Biology — Built Safely.
              </h1>
              <p className="mb-8 text-base sm:text-lg leading-relaxed text-[#4A5866]">
                Explore spiraling chromatin structure, human immune marker genes, protein 3D folds, and verified peer-reviewed literature through a transparent 5-layer biosafety gateway.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href="/sign-in"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-[8px] bg-[#0F6E6E] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#0C5A5A]"
                >
                  Sign in to Workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/biology"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-[8px] border bg-white px-6 text-[15px] font-medium text-[#14202B] transition-colors hover:bg-[#F7F9FA]"
                  style={{ borderColor: '#6F7F8B' }}
                >
                  <FlaskConical className="h-4 w-4 text-[#0F6E6E]" />
                  Open Biology Lab
                </Link>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-3 border-t pt-6" style={{ borderColor: '#D5DDE2' }}>
                <div>
                  <div className="text-lg font-bold text-[#14202B]">24 Organs</div>
                  <div className="text-xs text-[#4A5866]">Tabula Sapiens healthy atlas</div>
                </div>
                <div>
                  <div className="text-lg font-bold text-[#14202B]">100% Verified</div>
                  <div className="text-xs text-[#4A5866]">PMID / DOI citation checks</div>
                </div>
                <div>
                  <div className="text-lg font-bold text-[#14202B]">5-Layer Safety</div>
                  <div className="text-xs text-[#4A5866]">Healthy human scope only</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <ChromosomeHelix />
            </div>
          </div>
        </section>

        {/* Biology Topics Grid */}
        <section className="mx-auto max-w-6xl px-4 sm:px-8 pb-24">
          <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#0F6E6E]">
                Biology Topics
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#14202B]">
                Explore Verified Human Biology Domains
              </h2>
            </div>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F6E6E] hover:underline"
            >
              Ask a biology question
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {biologyTopics.map((topic) => {
              const Icon = topic.icon;
              return (
                <Link
                  key={topic.title}
                  href={topic.href}
                  className="group flex flex-col justify-between rounded-[12px] border bg-white p-6 transition-all hover:border-[#0F6E6E]/60 hover:shadow-sm"
                  style={{ borderColor: '#D5DDE2' }}
                >
                  <div>
                    <div className="mb-4 flex items-center justify-between">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F6E6E]/10 text-[#0F6E6E]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4A5866]">
                        {topic.category}
                      </span>
                    </div>
                    <h3 className="mb-2 text-base font-semibold tracking-tight text-[#14202B] group-hover:text-[#0F6E6E] transition-colors">
                      {topic.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#4A5866]">
                      {topic.desc}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-1.5 pt-4 border-t" style={{ borderColor: '#EEF2F4' }}>
                    {topic.markers.map((m) => (
                      <span
                        key={m}
                        className="rounded-md bg-[#EEF2F4] px-2 py-0.5 font-mono text-[11px] font-medium text-[#14202B]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      <footer
        className="border-t bg-white py-6 text-center text-xs text-[#4A5866]"
        style={{ borderColor: '#D5DDE2' }}
      >
        Nesteir &mdash; Educational Human Single-Cell &amp; Multi-Cell Biology • Email verified at signup • Healthy Human Data Scope Only
      </footer>
    </div>
  );
}
