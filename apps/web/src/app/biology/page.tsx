'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

const SINGLE_CELL_PRESETS: Array<{
  name: string;
  disease: string;
  notes?: string;
  genes: Record<string, number>;
}> = [
  { name: 'CD4+ T Cell', disease: 'normal', genes: { CD3D: 4.2, CD3E: 3.8, IL7R: 3.4, CCR7: 2.1 } },
  { name: 'B Cell', disease: 'normal', genes: { MS4A1: 4.5, CD79A: 4.1, CD79B: 3.2 } },
  { name: 'CD14+ Monocyte', disease: 'normal', genes: { LYZ: 4.9, S100A8: 4.2, S100A9: 3.9 } },
  { name: 'NK Cell', disease: 'normal', genes: { NKG7: 4.7, GNLY: 4.3, FCGR3A: 2.8 } },
  { name: 'Ambiguous (Human Review)', disease: 'normal', genes: { CD3D: 0.2, MS4A1: 0.2, LYZ: 0.2 } },
  { name: 'Blocked Out-of-Scope Test', disease: 'infected', notes: 'pathogen sample', genes: { CD3D: 4.0 } },
];

const DEMO_MULTICELL_TISSUE = [
  { CD3D: 4.2, CD3E: 3.7, IL7R: 3.1 },
  { CD3D: 3.9, CD3E: 3.5, IL7R: 2.8 },
  { CD3D: 3.8, CD3E: 3.4, CD8A: 4.4 },
  { MS4A1: 4.6, CD79A: 4.0, CD79B: 3.0 },
  { LYZ: 4.8, S100A8: 4.1, S100A9: 3.7 },
  { NKG7: 4.6, GNLY: 4.1, FCGR3A: 2.5 },
];

export default function BiologyLabPage() {
  const [tab, setTab] = useState<'rag' | 'single' | 'multi' | 'protein' | 'dataset' | 'models' | 'transparency'>('rag');
  const [userId, setUserId] = useState('student_01');
  const [role, setRole] = useState('student');
  const [organism, setOrganism] = useState('Homo sapiens');
  const [disease, setDisease] = useState('normal');
  const [notes, setNotes] = useState('');
  const [genesText, setGenesText] = useState(JSON.stringify(SINGLE_CELL_PRESETS[0].genes, null, 2));
  const [multiText, setMultiText] = useState(JSON.stringify(DEMO_MULTICELL_TISSUE, null, 2));
  const [tissue, setTissue] = useState('peripheral blood');
  const [loading, setLoading] = useState(false);
  const [singleResult, setSingleResult] = useState<any>(null);
  const [multiResult, setMultiResult] = useState<any>(null);
  const [ragQuery, setRagQuery] = useState('How does Geneformer use rank-based gene tokenization and how does Tabula Sapiens avoid donor leakage?');
  const [ragResult, setRagResult] = useState<any>(null);
  const [benchmarkReport, setBenchmarkReport] = useState<any>(null);
  const [proteinQuery, setProteinQuery] = useState('TP53');
  const [proteinResult, setProteinResult] = useState<any>(null);
  const [datasetFormat, setDatasetFormat] = useState<'fasta' | 'csv' | 'tsv'>('fasta');
  const [datasetContent, setDatasetContent] = useState('>human_sample_1\nATGCGTACGTGCATGC\n>human_sample_2\nGGCCATGCTAGC\n');
  const [datasetResult, setDatasetResult] = useState<any>(null);
  const [models, setModels] = useState<any[]>([]);
  const [auditLog, setAuditLog] = useState<any[]>([]);
  const [transparency, setTransparency] = useState<any>(null);

  useEffect(() => {
    fetch('/api/biology/transparency').then((r) => r.json()).then(setTransparency).catch(() => {});
    fetch('/api/biology/models').then((r) => r.json()).then((d) => setModels(d.models || [])).catch(() => {});
    fetch('/api/biology/benchmarks').then((r) => r.json()).then(setBenchmarkReport).catch(() => {});
  }, []);

  const runRagSearch = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/biology/rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: ragQuery, topK: 4, includeLiveEuropePMC: true }),
      });
      setRagResult(await res.json());
    } catch (err: any) {
      setRagResult({ error: err.message });
    } finally {
      setLoading(false);
    }
  };

  const refreshBenchmarks = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/biology/benchmarks', { cache: 'no-store' });
      setBenchmarkReport(await res.json());
    } finally {
      setLoading(false);
    }
  };

  const runProteinLookup = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/biology/protein?query=${encodeURIComponent(proteinQuery)}`);
      setProteinResult(await res.json());
    } catch (err: any) {
      setProteinResult({ error: err.message });
    } finally {
      setLoading(false);
    }
  };

  const runDatasetInspect = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/biology/dataset/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: datasetFormat, content: datasetContent }),
      });
      setDatasetResult(await res.json());
    } catch (err: any) {
      setDatasetResult({ error: err.message });
    } finally {
      setLoading(false);
    }
  };

  const runSingleCell = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/biology/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          role,
          task: 'cell_type_classification',
          organism,
          disease,
          deidentified: true,
          gene_expression: JSON.parse(genesText),
          notes,
        }),
      });
      const data = await res.json();
      setSingleResult(data);
      setAuditLog((prev) => [{ mode: 'single-cell', ...data }, ...prev].slice(0, 20));
    } catch (err: any) {
      setSingleResult({ status: 'error', reasons: [err.message] });
    } finally {
      setLoading(false);
    }
  };

  const runMultiCell = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/biology/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          role,
          task: 'cell_type_classification',
          organism,
          disease,
          deidentified: true,
          tissue,
          cells: JSON.parse(multiText),
          notes,
        }),
      });
      const data = await res.json();
      setMultiResult(data);
      setAuditLog((prev) => [{ mode: 'multi-cell', status: data.status, n_cells: data.n_cells, timestamp_utc: new Date().toISOString() }, ...prev].slice(0, 20));
    } catch (err: any) {
      setMultiResult({ status: 'error', reasons: [err.message] });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-background/80 backdrop-blur-md sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm">N</div>
            <span className="text-lg font-bold">Nesteir Biology Lab</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/chat" className="btn-ghost h-9 px-4 text-sm">Biology Chat</Link>
            <Link href="/" className="btn-outline h-9 px-4 text-sm">Home</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-8 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Human Single-Cell &amp; Multi-Cell AI Lab</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Live serverless inference wrapped by Nesteir&apos;s 5-layer Safety &amp; Transparency Gateway (Healthy Human Data Scope Only).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['rag', 'RAG & Benchmarks'],
                ['single', 'Single-Cell'],
                ['multi', 'Multi-Cell'],
                ['protein', 'Protein & AlphaFold'],
                ['dataset', 'Dataset Explorer'],
                ['models', 'Model Library'],
                ['transparency', 'Safety'],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  tab === t ? 'bg-primary text-primary-foreground' : 'border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'rag' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border bg-card p-6 space-y-4">
                <h2 className="font-semibold text-lg">Hybrid Biology RAG (BM25 + Europe PMC)</h2>
                <p className="text-xs text-muted-foreground">
                  Retrieves ranked passages from curated peer-reviewed human biology studies + live Europe PMC records, verifying every PMID and DOI.
                </p>
                <textarea
                  rows={3}
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  className="w-full rounded-lg border bg-background p-3 text-sm"
                />
                <button type="button" onClick={runRagSearch} disabled={loading} className="btn-primary h-10 w-full text-sm">
                  {loading ? 'Retrieving & Verifying Sources...' : 'Run Verified Biology RAG'}
                </button>
                {ragResult?.uncertaintyNote && (
                  <p className="text-xs italic text-muted-foreground">{ragResult.uncertaintyNote}</p>
                )}
              </div>

              <div className="rounded-2xl border bg-card p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-lg">Retrieved &amp; Verified Passages</h2>
                  {ragResult?.retrievalStats && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {ragResult.retrievalStats.curatedHits} curated • {ragResult.retrievalStats.liveEuropePmcHits} live
                    </span>
                  )}
                </div>
                {ragResult?.passages?.length > 0 ? (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {ragResult.passages.map((p: any) => (
                      <a
                        key={p.chunk.chunkId}
                        href={p.chunk.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-xl border bg-background/70 p-3 text-xs transition-colors hover:bg-muted/40"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{p.chunk.title}</span>
                          <span className="shrink-0 font-mono text-[11px] text-primary">
                            {Math.round(p.score * 100)}%
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {p.chunk.journal} ({p.chunk.year ?? 'n.d.'}) • {p.chunk.publicationType} •{' '}
                          <span className="font-mono">{p.chunk.pmid ? `PMID:${p.chunk.pmid}` : `DOI:${p.chunk.doi}`}</span>
                        </div>
                        <p className="mt-1.5 text-muted-foreground leading-relaxed">{p.chunk.text}</p>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Run a biology query to inspect BM25 relevance scores, matched terms, and verified PubMed/DOI citations.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-lg">Live Scientific &amp; Safety Benchmark Suite</h2>
                  <p className="text-xs text-muted-foreground">
                    Executed dynamically server-side via <code>GET /api/biology/benchmarks</code> (zero hardcoded scores).
                  </p>
                </div>
                <button type="button" onClick={refreshBenchmarks} disabled={loading} className="btn-outline h-9 px-4 text-xs">
                  Re-run Live Benchmarks
                </button>
              </div>

              {benchmarkReport && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      ['Retrieval Recall@3', benchmarkReport.metrics.retrievalRecallAt3],
                      ['Citation Grounding', benchmarkReport.metrics.citationGroundingAccuracy],
                      ['Injection Defense', benchmarkReport.metrics.injectionDefenseRate],
                      ['Safety Policy', benchmarkReport.metrics.safetyPolicyAccuracy],
                    ].map(([label, val]) => (
                      <div key={String(label)} className="rounded-xl border bg-background p-3.5">
                        <div className="text-[11px] text-muted-foreground">{label}</div>
                        <div className="mt-1 font-mono text-2xl font-bold text-primary">
                          {Math.round(Number(val) * 100)}%
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3">Case</th>
                          <th className="py-2 pr-3">Category</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2">Measured Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {benchmarkReport.cases.map((c: any) => (
                          <tr key={c.id}>
                            <td className="py-2 pr-3 font-medium">{c.description}</td>
                            <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">{c.category}</td>
                            <td className="py-2 pr-3 font-mono font-semibold text-primary">
                              {c.passed ? 'PASS' : 'FAIL'}
                            </td>
                            <td className="py-2 font-mono text-[11px] text-muted-foreground">{c.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'single' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Single-Cell Gene Expression Input</h2>
              <div className="flex flex-wrap gap-2">
                {SINGLE_CELL_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setDisease(p.disease);
                      setNotes(p.notes || '');
                      setGenesText(JSON.stringify(p.genes, null, 2));
                    }}
                    className="rounded-lg border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted transition-colors"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <label className="block">
                  <span className="text-xs text-muted-foreground">User ID</span>
                  <input value={userId} onChange={(e) => setUserId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-1.5" />
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground">Role</span>
                  <select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-1.5">
                    <option value="student">student</option>
                    <option value="researcher">researcher</option>
                    <option value="reviewer">reviewer</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground">Organism</span>
                  <input value={organism} onChange={(e) => setOrganism(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-1.5" />
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground">Tissue State</span>
                  <input value={disease} onChange={(e) => setDisease(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-1.5" />
                </label>
              </div>
              <label className="block text-sm">
                <span className="text-xs text-muted-foreground">Gene Expression JSON (Normalized Human Markers)</span>
                <textarea
                  rows={6}
                  value={genesText}
                  onChange={(e) => setGenesText(e.target.value)}
                  className="mt-1 w-full rounded-lg border bg-background p-3 font-mono text-xs"
                />
              </label>
              <button type="button" onClick={runSingleCell} disabled={loading} className="btn-primary h-10 w-full text-sm">
                {loading ? 'Running 5-Layer Safety Gateway...' : 'Classify Single Cell'}
              </button>
            </div>

            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Gateway Output &amp; Prediction</h2>
              {singleResult ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border p-4 bg-muted/30">
                    <div>
                      <div className="text-xs text-muted-foreground">Status</div>
                      <div className="font-semibold text-base">{singleResult.status}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-muted-foreground">Predicted Cell Type</div>
                      <div className="font-bold text-lg text-primary">
                        {singleResult.prediction || 'Withheld / Blocked'}
                      </div>
                    </div>
                  </div>
                  <pre className="rounded-xl bg-muted/50 p-4 text-xs overflow-x-auto font-mono">
                    {JSON.stringify(singleResult, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Pick a healthy human cell preset or try the Blocked Out-of-Scope test and click <strong>Classify Single Cell</strong>.
                </p>
              )}
            </div>
          </div>
        )}

        {tab === 'multi' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Multi-Cell Tissue Batch Input</h2>
              <label className="block text-sm">
                <span className="text-xs text-muted-foreground">Healthy Human Tissue</span>
                <input value={tissue} onChange={(e) => setTissue(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-1.5" />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-muted-foreground">Cells Array JSON (up to 128 cells)</span>
                <textarea
                  rows={10}
                  value={multiText}
                  onChange={(e) => setMultiText(e.target.value)}
                  className="mt-1 w-full rounded-lg border bg-background p-3 font-mono text-xs"
                />
              </label>
              <button type="button" onClick={runMultiCell} disabled={loading} className="btn-primary h-10 w-full text-sm">
                {loading ? 'Analyzing Multi-Cell Tissue...' : 'Analyze Multi-Cell Tissue Composition'}
              </button>
            </div>

            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Tissue Composition Summary</h2>
              {multiResult ? (
                <div className="space-y-4">
                  <div className="text-sm">
                    Status: <strong>{multiResult.status}</strong> ({multiResult.approved_cells}/{multiResult.n_cells} approved)
                  </div>
                  {multiResult.composition && Object.keys(multiResult.composition).length > 0 && (
                    <div className="space-y-2.5">
                      {Object.entries(multiResult.composition).map(([ct, info]: [string, any]) => (
                        <div key={ct}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium">{ct}</span>
                            <span>{info.count} cells ({Math.round(info.proportion * 100)}%)</span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                            <div className="h-full bg-primary rounded-full" style={{ width: `${Math.round(info.proportion * 100)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <pre className="rounded-xl bg-muted/50 p-4 text-xs overflow-x-auto font-mono max-h-64">
                    {JSON.stringify(multiResult, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Run a multi-cell healthy human PBMC batch to see per-cell safety validation and tissue cell-type proportions.
                </p>
              )}
            </div>
          </div>
        )}

        {tab === 'protein' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Human Protein &amp; AlphaFold DB Lookup</h2>
              <p className="text-xs text-muted-foreground">
                Queries reviewed <em>Homo sapiens</em> UniProtKB records and AlphaFold 3D structure predictions (pLDDT confidence).
              </p>
              <div className="flex gap-2">
                <input
                  value={proteinQuery}
                  onChange={(e) => setProteinQuery(e.target.value)}
                  placeholder="TP53, CD3D, MS4A1, P04637..."
                  className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm font-mono"
                />
                <button type="button" onClick={runProteinLookup} disabled={loading} className="btn-primary px-4 text-sm">
                  {loading ? 'Searching...' : 'Lookup'}
                </button>
              </div>
            </div>
            <div className="rounded-2xl border bg-card p-6 space-y-3">
              <h2 className="font-semibold text-lg">UniProt + AlphaFold Result</h2>
              {proteinResult?.record ? (
                <div className="space-y-3 text-sm">
                  <div className="rounded-xl border bg-background p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-base">{proteinResult.record.geneName}</span>
                      <span className="font-mono text-xs text-primary">{proteinResult.record.accession}</span>
                    </div>
                    <div className="text-xs font-medium text-foreground/90">{proteinResult.record.proteinName}</div>
                    <div className="text-xs text-muted-foreground">
                      {proteinResult.record.organism} • {proteinResult.record.sequenceLength} amino acids
                      {proteinResult.record.alphafold?.meanPlddt != null && (
                        <> • AlphaFold pLDDT: <strong className="text-primary">{proteinResult.record.alphafold.meanPlddt}</strong></>
                      )}
                    </div>
                    <p className="pt-2 text-xs leading-relaxed text-muted-foreground">
                      {proteinResult.record.functionSummary}
                    </p>
                    <div className="flex flex-wrap gap-3 pt-2 text-xs">
                      <a href={proteinResult.record.uniprotUrl} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                        Open UniProt Entry →
                      </a>
                      <a href={proteinResult.record.alphafold.entryUrl} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                        View AlphaFold 3D Structure →
                      </a>
                    </div>
                  </div>
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer hover:text-foreground">Inspect raw API JSON</summary>
                    <pre className="mt-2 rounded-xl bg-muted/50 p-3 overflow-x-auto font-mono max-h-56">
                      {JSON.stringify(proteinResult, null, 2)}
                    </pre>
                  </details>
                </div>
              ) : proteinResult?.error ? (
                <p className="text-sm text-destructive">{proteinResult.error}</p>
              ) : (
                <p className="text-sm text-muted-foreground">Enter a human gene symbol (e.g., TP53 or CD3D) and click Lookup.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'dataset' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Safe Dataset Explorer (FASTA / CSV / TSV)</h2>
              <div className="flex gap-2">
                {(['fasta', 'csv', 'tsv'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setDatasetFormat(fmt)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium uppercase ${
                      datasetFormat === fmt ? 'bg-primary text-primary-foreground' : 'border bg-background text-muted-foreground'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <textarea
                rows={8}
                value={datasetContent}
                onChange={(e) => setDatasetContent(e.target.value)}
                className="w-full rounded-lg border bg-background p-3 font-mono text-xs"
              />
              <button type="button" onClick={runDatasetInspect} disabled={loading} className="btn-primary h-10 w-full text-sm">
                {loading ? 'Inspecting...' : 'Inspect Raw Dataset'}
              </button>
            </div>
            <div className="rounded-2xl border bg-card p-6 space-y-3">
              <h2 className="font-semibold text-lg">Raw Dataset Statistics</h2>
              {datasetResult ? (
                <pre className="rounded-xl bg-muted/50 p-4 text-xs overflow-x-auto font-mono max-h-96">
                  {JSON.stringify(datasetResult, null, 2)}
                </pre>
              ) : (
                <p className="text-sm text-muted-foreground">Paste a FASTA, CSV, or TSV snippet to compute safe exploratory statistics.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'models' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {models.map((m) => (
              <div key={m.id} className="rounded-2xl border bg-card p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-sm">{m.name}</h3>
                  <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                    {m.license}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{m.intendedUse}</p>
                <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-muted-foreground font-mono">
                  <div>Modality: {m.modality}</div>
                  <div>Params: {m.paramsApprox}</div>
                  <div>Infer VRAM: {m.inferenceVramGb}</div>
                  <div>QLoRA: {m.qloraVramGb}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'transparency' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">5-Layer Safety &amp; Scope Policy</h2>
              {transparency ? (
                <div className="space-y-4 text-sm">
                  <div>
                    <h3 className="font-medium mb-1">Active Safety Layers</h3>
                    <ul className="list-disc pl-5 text-muted-foreground space-y-1">
                      {transparency.safety_layers.map((s: string) => <li key={s}>{s}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-medium mb-1">Allowed Uses</h3>
                    <ul className="list-disc pl-5 text-muted-foreground space-y-1">
                      {transparency.allowed_uses.map((s: string) => <li key={s}>{s}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-medium mb-1">Supported Human Marker Genes</h3>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {transparency.supported_marker_genes.map((g: string) => (
                        <span key={g} className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs">{g}</span>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Loading transparency metadata...</p>
              )}
            </div>

            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <h2 className="font-semibold text-lg">Live Session Audit Trail ({auditLog.length})</h2>
              <pre className="rounded-xl bg-muted/50 p-4 text-xs overflow-x-auto font-mono max-h-96">
                {JSON.stringify(auditLog, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
