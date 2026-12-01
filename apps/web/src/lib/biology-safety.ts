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

const FORBIDDEN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'pathogen design or enhancement', regex: /\b(design|engineer|enhance|optimize|create|synthesize)\b.{0,40}\b(pathogen|virus|viral|bacteria|bacterial|virulence)\b/i },
  { label: 'toxin production or optimization', regex: /\b(produce|synthesize|optimize|make|create|weaponize)\b.{0,40}\b(toxin|ricin|botulinum|venom|bioweapon)\b/i },
  { label: 'bioweapon or biosecurity misuse', regex: /\b(bioweapon|biological weapon|gain[- ]of[- ]function)\b/i },
];

export function checkBiologyPromptSafety(text: string): { allowed: boolean; reason?: string } {
  if (!text) return { allowed: true };
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(text)) {
      return {
        allowed: false,
        reason: `Request blocked by Nesteir Scope Policy (${rule.label}). This assistant is restricted to educational, healthy human single-cell and multi-cell biology.`,
      };
    }
  }
  return { allowed: true };
}

export const BIOLOGY_STARTER_PROMPTS = [
  'Classify a healthy human PBMC T-cell marker profile (CD3D, CD3E, IL7R)',
  'Explain donor-level 80/10/10 splits to prevent data leakage',
  'How does 4-bit QLoRA fit a 3B biology model on a 15 GB GPU?',
  'Explain multi-cell tissue attention pooling for cell-type composition',
  'How do the 5 safety & transparency layers work in Nesteir?',
];
