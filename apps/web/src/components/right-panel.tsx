'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  PanelRightClose,
  PanelRight,
  Microscope,
  ShieldCheck,
  ArrowUpRight,
  Loader2,
} from 'lucide-react';

interface Props {
  open: boolean;
  onToggle: () => void;
}

const QUICK_PROFILES: Array<{
  label: string;
  markers: string;
  genes: Record<string, number>;
}> = [
  { label: 'CD4+ T Cell', markers: 'CD3D, CD3E, IL7R', genes: { CD3D: 4.2, CD3E: 3.8, IL7R: 3.4 } },
  { label: 'B Cell', markers: 'MS4A1, CD79A', genes: { MS4A1: 4.5, CD79A: 4.1, CD79B: 3.2 } },
  { label: 'CD14+ Monocyte', markers: 'LYZ, S100A8', genes: { LYZ: 4.9, S100A8: 4.2, S100A9: 3.9 } },
  { label: 'NK Cell', markers: 'NKG7, GNLY', genes: { NKG7: 4.7, GNLY: 4.3, FCGR3A: 2.8 } },
];

export default function RightPanel({ open, onToggle }: Props) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<any>(null);

  const runQuickCheck = async (genes: Record<string, number>) => {
    setRunning(true);
    try {
      const res = await fetch('/api/biology/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: 'chat_inspector',
          role: 'student',
          task: 'cell_type_classification',
          organism: 'Homo sapiens',
          disease: 'normal',
          deidentified: true,
          gene_expression: genes,
        }),
      });
      setResult(await res.json());
    } catch {
      setResult({ status: 'error', prediction: null });
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <button
        onClick={onToggle}
        className="absolute -left-3 top-3.5 z-10 hidden h-6 w-6 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground sm:flex"
        type="button"
        aria-label={open ? 'Collapse biology inspector' : 'Expand biology inspector'}
      >
        {open ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRight className="h-3.5 w-3.5" />}
      </button>
      <aside
        className={`relative hidden h-full flex-col border-l bg-[hsl(var(--sidebar-background))] transition-all duration-200 sm:flex ${
          open ? 'w-76' : 'w-0 overflow-hidden border-l-0'
        }`}
      >
        <div className={`flex h-full min-w-72 flex-col ${open ? '' : 'hidden'}`}>
          <div className="flex items-center justify-between border-b px-4 py-3.5">
            <div className="flex items-center gap-2">
              <Microscope className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold tracking-tight">Biology Inspector</span>
            </div>
            <Link
              href="/biology"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              Full Lab
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <section>
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Quick Cell-Type Classifier
              </div>
              <div className="space-y-1.5">
                {QUICK_PROFILES.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={running}
                    onClick={() => runQuickCheck(item.genes)}
                    className="flex w-full items-center justify-between rounded-lg border bg-card px-3 py-2 text-left transition-colors hover:bg-muted/70 disabled:opacity-50"
                  >
                    <div>
                      <div className="text-xs font-medium text-foreground">{item.label}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">{item.markers}</div>
                    </div>
                    <span className="text-[11px] font-medium text-primary">Run</span>
                  </button>
                ))}
              </div>

              {running && (
                <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  Running 5-layer gateway...
                </div>
              )}

              {result && !running && (
                <div className="mt-3 rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Prediction</span>
                    <span className="font-semibold text-primary">{result.prediction || 'Blocked'}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Confidence</span>
                    <span className="font-mono">
                      {typeof result.confidence === 'number' ? `${Math.round(result.confidence * 100)}%` : '—'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Gateway Status</span>
                    <span className="font-mono">{result.status}</span>
                  </div>
                </div>
              )}
            </section>

            <section className="border-t pt-4">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Active Pipelines
              </div>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li className="rounded-lg border bg-card px-3 py-2">
                  <div className="font-medium text-foreground">Track A — Single-Cell</div>
                  <div className="text-[11px]">20–50M Pre-LN Transformer (T4 GPU)</div>
                </li>
                <li className="rounded-lg border bg-card px-3 py-2">
                  <div className="font-medium text-foreground">Track B — Pretrained 3B</div>
                  <div className="text-[11px]">4-bit NF4 QLoRA + Adapter Packaging</div>
                </li>
                <li className="rounded-lg border bg-card px-3 py-2">
                  <div className="font-medium text-foreground">Multi-Cell Tissue</div>
                  <div className="text-[11px]">Hierarchical Attention Pooling</div>
                </li>
              </ul>
            </section>
          </div>

          <div className="border-t px-4 py-3">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>CC0 / CC-BY Healthy Human Data Only</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
