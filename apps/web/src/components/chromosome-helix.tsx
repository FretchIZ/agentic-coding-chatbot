'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCw } from 'lucide-react';

interface HelixNode {
  x: number;
  y: number;
  z: number;
  strand: 0 | 1;
  index: number;
  isCentromere: boolean;
}

export default function ChromosomeHelix() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const pausedRef = useRef(false);
  const speedRef = useRef(1);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setPaused(true);
      pausedRef.current = true;
    }

    let animationId = 0;
    let angle = 0.4;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle architectural grid dots
      ctx.fillStyle = 'rgba(15, 110, 110, 0.08)';
      const step = 28;
      for (let gx = step; gx < w; gx += step) {
        for (let gy = step; gy < h; gy += step) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const cx = w * 0.5;
      const cy = h * 0.5;
      const totalPairs = 34;
      const span = Math.min(w, h) * 0.78;
      const tilt = -0.34; // Diagonal rotated chromosome orientation
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      const pairs: Array<{ a: HelixNode; b: HelixNode; midZ: number }> = [];

      for (let i = 0; i < totalPairs; i++) {
        const t = i / (totalPairs - 1); // 0..1 along chromosome axis
        const axisPos = (t - 0.5) * span;

        // Chromosome profile: subtle constriction at the centromere (~0.42), rounded telomeres at ends
        const centromereDist = Math.abs(t - 0.42);
        const centromerePinch = 1 - 0.46 * Math.exp(-Math.pow(centromereDist / 0.1, 2));
        const telomereTaper = Math.sin(Math.PI * Math.min(1, Math.max(0.04, t))) ** 0.35;
        const radius = Math.min(w, h) * 0.175 * centromerePinch * telomereTaper;

        const theta = t * Math.PI * 5.2 + angle;
        const isCentromere = centromereDist < 0.065;

        const makeNode = (strand: 0 | 1): HelixNode => {
          const phi = theta + strand * Math.PI;
          const localX = Math.cos(phi) * radius;
          const localY = axisPos;
          const localZ = Math.sin(phi) * radius;

          // Rotate in 2D plane for diagonal chromosome angle
          const rx = localX * cosT - localY * sinT;
          const ry = localX * sinT + localY * cosT;
          return {
            x: cx + rx,
            y: cy + ry,
            z: localZ,
            strand,
            index: i,
            isCentromere,
          };
        };

        const a = makeNode(0);
        const b = makeNode(1);
        pairs.push({ a, b, midZ: (a.z + b.z) * 0.5 });
      }

      // Draw continuous helical chromatin backbones first
      for (const strand of [0, 1] as const) {
        ctx.beginPath();
        pairs.forEach((p, idx) => {
          const n = strand === 0 ? p.a : p.b;
          if (idx === 0) ctx.moveTo(n.x, n.y);
          else ctx.lineTo(n.x, n.y);
        });
        ctx.strokeStyle =
          strand === 0 ? 'rgba(15, 110, 110, 0.36)' : 'rgba(20, 32, 43, 0.24)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Sort rungs & nodes back-to-front by Z for clean 3D depth
      const sortedPairs = [...pairs].sort((p1, p2) => p1.midZ - p2.midZ);

      for (const { a, b } of sortedPairs) {
        const depthA = (a.z + 90) / 180;
        const depthB = (b.z + 90) / 180;
        const avgDepth = Math.max(0.18, Math.min(1, (depthA + depthB) * 0.5));

        // Base-pair rung connecting sister strands
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        if (a.isCentromere) {
          grad.addColorStop(0, `rgba(15, 110, 110, ${0.85 * avgDepth})`);
          grad.addColorStop(0.5, `rgba(13, 148, 136, ${0.95 * avgDepth})`);
          grad.addColorStop(1, `rgba(20, 32, 43, ${0.75 * avgDepth})`);
        } else {
          grad.addColorStop(0, `rgba(15, 110, 110, ${0.65 * avgDepth})`);
          grad.addColorStop(1, `rgba(74, 88, 102, ${0.45 * avgDepth})`);
        }
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = a.isCentromere ? 2.6 : 1.6;
        ctx.stroke();

        // Chromatin nucleosome beads sorted by depth
        const nodes = a.z < b.z ? [a, b] : [b, a];
        for (const n of nodes) {
          const normZ = Math.max(0.25, Math.min(1, (n.z + 90) / 180));
          const r = (n.isCentromere ? 5.6 : 4.2) * (0.65 + 0.55 * normZ);
          ctx.beginPath();
          ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
          if (n.strand === 0) {
            ctx.fillStyle = n.isCentromere
              ? `rgba(13, 148, 136, ${0.55 + 0.45 * normZ})`
              : `rgba(15, 110, 110, ${0.45 + 0.55 * normZ})`;
          } else {
            ctx.fillStyle = `rgba(20, 32, 43, ${0.35 + 0.55 * normZ})`;
          }
          ctx.fill();

          // Subtle specular highlight on front-facing beads
          if (normZ > 0.65) {
            ctx.beginPath();
            ctx.arc(n.x - r * 0.28, n.y - r * 0.28, r * 0.28, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.fill();
          }
        }
      }

      if (!pausedRef.current) {
        angle += 0.014 * speedRef.current;
      }
      animationId = window.requestAnimationFrame(draw);
    };

    animationId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(animationId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      className="relative flex flex-col overflow-hidden rounded-[14px] border bg-white"
      style={{ borderColor: '#D5DDE2' }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-2.5 text-xs"
        style={{ borderColor: '#D5DDE2', color: '#4A5866' }}
      >
        <div className="flex items-center gap-2 font-medium text-[#14202B]">
          <span className="h-2 w-2 rounded-full bg-[#0F6E6E]" />
          <span>Human Chromatin Spiral • Live 3D Rotation</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium text-[#14202B] hover:bg-[#F4F7F9]"
            style={{ borderColor: '#D5DDE2' }}
            aria-label="Toggle rotation speed"
          >
            <RotateCw className="h-3 w-3 text-[#0F6E6E]" />
            {speed}x
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium text-[#14202B] hover:bg-[#F4F7F9]"
            style={{ borderColor: '#D5DDE2' }}
            aria-label={paused ? 'Resume rotation' : 'Pause rotation'}
          >
            {paused ? <Play className="h-3 w-3 text-[#0F6E6E]" /> : <Pause className="h-3 w-3 text-[#0F6E6E]" />}
            {paused ? 'Play' : 'Pause'}
          </button>
        </div>
      </div>

      <div className="relative h-[340px] sm:h-[380px] w-full bg-gradient-to-b from-[#FAFDFE] to-[#F2F6F8]">
        <canvas
          ref={canvasRef}
          className="h-full w-full block"
          aria-label="Animated rotating 3D spiral of a human chromosome and chromatin double helix"
        />

        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span
            className="rounded-md border bg-white/90 px-2.5 py-1 font-mono text-[#14202B] backdrop-blur-sm"
            style={{ borderColor: '#D5DDE2' }}
          >
            p-arm / Centromere / q-arm
          </span>
          <span
            className="rounded-md border bg-white/90 px-2.5 py-1 text-[#4A5866] backdrop-blur-sm"
            style={{ borderColor: '#D5DDE2' }}
          >
            Homo sapiens • Healthy Reference
          </span>
        </div>
      </div>
    </div>
  );
}
