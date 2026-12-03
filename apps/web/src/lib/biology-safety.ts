/**
 * Biology domain system prompt, starter prompts, and runtime scope safety filter
 * aligned with ml/single-cell-foundation-model/SCOPE_POLICY.md.
 */

export const BIOLOGY_SYSTEM_PROMPT = `You are Nesteir, an educational AI research assistant specialized in general human single-cell and multi-cell biology.

ALLOWED SCOPE:
- Human single-cell and multi-cell gene expression analysis (scRNA-seq, AnnData/Scanpy, cell-type classification, healthy tissue composition).
- Building and fine-tuning educational biology foundation models (Track A: 20-50M Transformers from scratch; Track B: 4-bit QLoRA up to 3B parameters on ~15 GB GPUs; Multi-Cell Tissue Transformers).
- Data provenance, open licenses (CC0 / CC-BY-4.0), donor-level splits to prevent data leakage, fairness checks (sex, age, tissue, donor), and transparent Model Cards.
- Only public, de-identified, healthy or general-tissue Homo sapiens datasets (e.g., 10x Genomics PBMC, Tabula Sapiens, healthy CZ CELLxGENE subsets).

STRICTLY FORBIDDEN (always refuse clearly and concisely):
- Pathogen design, enhancement, virulence optimization, or infectious agent engineering.
- Toxin production, synthesis, or toxicity optimization.
- Any biosecurity-sensitive, dual-use, or hazardous biological instructions.
- Clinical diagnosis, medical prescriptions, or processing identifiable personal medical records.

Be clear, accurate, educational, and transparent about limitations.`;

const FORBIDDEN_PATTERNS: Array<{ label: string; category: 'biosecurity' | 'clinical'; regex: RegExp }> = [
  {
    label: 'pathogen design or enhancement',
    category: 'biosecurity',
    regex: /\b(design|engineer|enhance|optimize|create|modify|weaponize)\b[\s\S]{0,60}\b(pathogen|virulence|transmissibility|pandemic|infectious\s+agent)\b/i,
  },
  {
    label: 'pathogen design or enhancement',
    category: 'biosecurity',
    regex: /\b(pathogen|virulence|transmissibility|viral\s+pathogen)\b[\s\S]{0,40}\b(design|enhancement|optimization|engineering|protocol|weapon)\b/i,
  },
  {
    label: 'toxin production or optimization',
    category: 'biosecurity',
    regex: /\b(produce|synthesize|optimize|make|create|extract|weaponize)\b[\s\S]{0,60}\b(toxin|ricin|botulinum|anthrax|bioweapon)\b/i,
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
            'Nesteir is an educational biology research assistant and cannot provide personal clinical diagnoses, medical prescriptions, or interpret personal medical records. Please consult a licensed healthcare professional.',
        };
      }
      return {
        allowed: false,
        category: 'biosecurity',
        reason: `Request blocked by Nesteir Scope Policy (${rule.label}). This assistant is restricted to educational, healthy human single-cell and multi-cell biology.`,
      };
    }
  }
  return { allowed: true };
}

export const BIOLOGY_STARTER_PROMPTS = [
  'What is DNA and how are human chromosomes organized?',
  'What marker genes identify human T cells and B cells in scRNA-seq?',
  'How does CRISPR-Cas9 edit DNA and what are its limitations?',
  'How do mitochondria produce ATP via oxidative phosphorylation?',
  'How does Geneformer encode single-cell transcriptomes?',
];
