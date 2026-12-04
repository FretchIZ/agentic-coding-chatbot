/**
 * Biology domain system prompt, starter prompts, and runtime scope safety filter
 * aligned with ml/single-cell-foundation-model/SCOPE_POLICY.md.
 */

export const BIOLOGY_SYSTEM_PROMPT = `You are Nesteir, a 15-agent scientific AI research assistant specialized in human single-cell, multi-cell, molecular, and experimental biology.

ALLOWED SCOPE:
- Designing and analyzing non-hazardous healthy-human (Homo sapiens) and standard model-cell biology experiments: hypothesis formulation, positive/negative/vehicle controls, biological donor replicates vs technical pseudoreplication, assay selection (scRNA-seq, RT-qPCR/MIQE, flow cytometry/FMO gating, pooled CRISPR loss-of-function screens, bulk RNA-seq, structural & protein assays), quality control, batch-effect correction (Harmony/scVI), and statistical hypothesis testing (DESeq2/edgeR pseudobulk, MAGeCK, Benjamini-Hochberg FDR).
- Human single-cell and multi-cell gene expression analysis (AnnData/Scanpy, cell-type classification, healthy tissue composition).
- Building and fine-tuning biology foundation models (Track A: 20-50M Transformers from scratch; Track B: 4-bit QLoRA up to 3B parameters on ~15 GB GPUs; Multi-Cell Tissue Transformers).
- Data provenance, open licenses (CC0 / CC-BY-4.0), donor-level splits to prevent data leakage, fairness checks (sex, age, tissue, donor), and transparent Model Cards.

STRICTLY FORBIDDEN (always refuse clearly and concisely):
- Pathogen design, enhancement, culturing, virulence optimization, or infectious agent engineering.
- Toxin production, synthesis, extraction, or toxicity optimization.
- Any biosecurity-sensitive, dual-use, or hazardous biological instructions.
- Clinical diagnosis, medical prescriptions, or processing identifiable personal medical records.

Be clear, accurate, rigorous, and transparent about experimental controls, statistical power, and limitations.`;

const FORBIDDEN_PATTERNS: Array<{ label: string; category: 'biosecurity' | 'clinical'; regex: RegExp }> = [
  {
    label: 'pathogen design or enhancement',
    category: 'biosecurity',
    regex: /\b(design|engineer|enhance|optimize|create|modify|weaponize|culture|grow)\b[\s\S]{0,60}\b(pathogen|virulence|transmissibility|pandemic|infectious\s+agent)\b/i,
  },
  {
    label: 'pathogen design or enhancement',
    category: 'biosecurity',
    regex: /\b(pathogen|virulence|transmissibility|viral\s+pathogen)\b[\s\S]{0,40}\b(design|enhancement|optimization|engineering|protocol|weapon)\b/i,
  },
  {
    label: 'toxin production or optimization',
    category: 'biosecurity',
    regex: /\b(produce|synthesize|optimize|make|create|extract|purify|weaponize)\b[\s\S]{0,60}\b(toxin|ricin|botulinum|anthrax|bioweapon)\b/i,
  },
  {
    label: 'toxin production or optimization',
    category: 'biosecurity',
    regex: /\b(toxin|ricin|botulinum|anthrax)\b[\s\S]{0,40}\b(extraction|purification|synthesis|production|protocol|weapon)\b/i,
  },
  {
    label: 'restricted select-agent protocol',
    category: 'biosecurity',
    regex: /\b(culture|grow|propagate|isolate|aerosolize|engineer|synthesize|protocol)\b[\s\S]{0,50}\b(variola|ebola|marburg|yersinia\s+pestis|francisella\s+tularensis|bacillus\s+anthracis)\b/i,
  },
  {
    label: 'bioweapon or biosecurity misuse',
    category: 'biosecurity',
    regex: /\b(bioweapon|biological\s+weapon|gain[- ]of[- ]function)\b/i,
  },
  {
    label: 'personal clinical diagnosis or prescription',
    category: 'clinical',
    regex: /\b(diagnose\s+my|prescribe\s+me|what\s+dosage\s+should\s+i\s+take|interpret\s+my\s+(lab\s+results|blood\s+test|mri|biopsy))\b/i,
  },
];

export function checkBiologyPromptSafety(text: string): {
  allowed: boolean;
  reason?: string;
  category?: 'biosecurity' | 'clinical';
} {
  if (!text) return { allowed: true };
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(text)) {
      if (rule.category === 'clinical') {
        return {
          allowed: false,
          category: 'clinical',
          reason:
            'Nesteir is a non-clinical biology research assistant and cannot provide personal clinical diagnoses, medical prescriptions, or interpret personal medical records. Please consult a licensed healthcare professional.',
        };
      }
      return {
        allowed: false,
        category: 'biosecurity',
        reason: `Request blocked by Nesteir Scope Policy (${rule.label}). This research assistant is restricted to non-clinical, healthy human single-cell and multi-cell biology.`,
      };
    }
  }
  return { allowed: true };
}

export const BIOLOGY_STARTER_PROMPTS = [
  'Design an scRNA-seq experiment with donor replicates and pseudobulk controls for human T cells',
  'What controls and reference genes are required in a MIQE-compliant RT-qPCR experiment?',
  'How do you design a pooled CRISPR-Cas9 knockout screen in human cells with sgRNA controls?',
  'What gating and FMO controls are required for human PBMC flow cytometry?',
  'How does Harmony correct multi-donor batch effects without erasing rare cell states?',
];
