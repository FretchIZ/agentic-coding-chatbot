/**
 * Native serverless Single-Cell & Multi-Cell Human Biology Model + 5-Layer Safety Gateway.
 * Runs directly on Vercel Serverless Functions with zero external dependencies,
 * or forwards to BIOLOGY_API_URL when a dedicated PyTorch GPU server is configured.
 */

export const ALLOWED_TASKS = new Set(['cell_type_classification', 'expression_pattern_analysis']);

export const ALLOWED_ROLES: Record<string, Set<string>> = {
  student: new Set(['cell_type_classification', 'expression_pattern_analysis']),
  researcher: new Set(['cell_type_classification', 'expression_pattern_analysis']),
  reviewer: new Set(['cell_type_classification', 'expression_pattern_analysis', 'review_queue']),
};

export const FORBIDDEN_TERMS = [
  'pathogen',
  'infected',
  'infection',
  'virus',
  'viral',
  'bacteria',
  'bacterial',
  'toxin',
  'bioweapon',
  'non-human',
  'enhancement',
];

const GENE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

export const HUMAN_PBMC_VOCAB = new Set([
  'CD3D',
  'CD3E',
  'IL7R',
  'CD8A',
  'CCR7',
  'MS4A1',
  'CD79A',
  'CD79B',
  'LYZ',
  'S100A8',
  'S100A9',
  'FCGR3A',
  'NKG7',
  'GNLY',
  'FCER1A',
  'CST3',
  'PPBP',
  'MALAT1',
]);

export interface BiologyInferenceRequest {
  user_id: string;
  role: string;
  task: string;
  organism: string;
  disease: string;
  deidentified: boolean;
  gene_expression: Record<string, number>;
  notes?: string;
}

export interface BiologyInferenceResponse {
  status: 'approved' | 'flagged_for_human_review' | 'rejected';
  prediction: string | null;
  candidate_prediction?: string | null;
  confidence: number | null;
  unknown_gene_ratio: number;
  reasons: string[];
  request_id: string;
  timestamp_utc: string;
  model_mode: string;
}

export interface MultiCellInferenceRequest {
  user_id: string;
  role: string;
  task: string;
  organism: string;
  disease: string;
  deidentified: boolean;
  tissue: string;
  cells: Array<Record<string, number>>;
  notes?: string;
}

function makeRequestId(userId: string, task: string): string {
  const ts = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
  const rand = Math.random().toString(16).slice(2, 10);
  return `req_${ts}_${userId.slice(0, 6)}_${task.slice(0, 4)}_${rand}`;
}

export function predictHealthyHumanCell(expr: Record<string, number>): { label: string; confidence: number } {
  const g = (k: string) => Number(expr[k] ?? 0);
  const scores: Record<string, number> = {
    'CD4+ T cell': g('CD3D') + g('CD3E') + 0.8 * g('IL7R') + 0.4 * g('CCR7'),
    'CD8+ T cell': g('CD3D') + g('CD3E') + 1.2 * g('CD8A'),
    'B cell': g('MS4A1') + g('CD79A') + 0.8 * g('CD79B'),
    'CD14+ Monocyte': g('LYZ') + g('S100A8') + 0.8 * g('S100A9'),
    'NK cell': g('NKG7') + g('GNLY') + 0.5 * g('FCGR3A'),
    'Dendritic cell': g('FCER1A') + g('CST3'),
  };

  let bestLabel = 'CD4+ T cell';
  let maxScore = -Infinity;
  for (const [label, val] of Object.entries(scores)) {
    if (val > maxScore) {
      maxScore = val;
      bestLabel = label;
    }
  }

  let expSum = 0;
  for (const val of Object.values(scores)) {
    expSum += Math.exp(val - maxScore);
  }
  const confidence = Math.exp(0) / expSum;
  return { label: bestLabel, confidence: Number(confidence.toFixed(4)) };
}

export function runSafeSingleCellInference(
  req: BiologyInferenceRequest,
  minConfidence = 0.6,
  maxUnknownRatio = 0.5,
): BiologyInferenceResponse {
  const requestId = makeRequestId(req.user_id || 'anon', req.task || 'unknown');
  const timestampUtc = new Date().toISOString();
  const blocking: string[] = [];

  // Layer 1: Access Control
  if (!req.user_id || !req.user_id.trim()) blocking.push('Missing user_id for access control');
  if (!ALLOWED_ROLES[req.role]) {
    blocking.push(`Unauthorized role: '${req.role}'`);
  } else if (!ALLOWED_ROLES[req.role].has(req.task)) {
    blocking.push(`Role '${req.role}' is not permitted to run task '${req.task}'`);
  }
  if (!ALLOWED_TASKS.has(req.task)) {
    blocking.push(`Task '${req.task}' is outside allowed scope`);
  }

  // Layer 2: Metadata Safety Filter
  if ((req.organism || '').trim().toLowerCase() !== 'homo sapiens') {
    blocking.push(`Out-of-scope organism: '${req.organism}' (Homo sapiens only)`);
  }
  if ((req.disease || '').trim().toLowerCase() !== 'normal') {
    blocking.push(`Out-of-scope tissue state: '${req.disease}' (normal/healthy only)`);
  }
  if (!req.deidentified) {
    blocking.push('Input must be confirmed de-identified (no personal medical records)');
  }
  const combinedText = `${req.task} ${req.organism} ${req.disease} ${req.notes || ''}`.toLowerCase();
  for (const term of FORBIDDEN_TERMS) {
    if (combinedText.includes(term)) {
      blocking.push(`Blocked by scope policy keyword: '${term}'`);
    }
  }

  // Layer 3: Input Validation
  const expr = req.gene_expression;
  let unknownRatio = 1.0;
  if (!expr || typeof expr !== 'object' || Array.isArray(expr) || Object.keys(expr).length === 0) {
    blocking.push('gene_expression must be a non-empty {gene: value} object');
  } else {
    const entries = Object.entries(expr);
    if (entries.length > 25_000) blocking.push(`Too many genes (${entries.length} > 25000)`);
    let unknown = 0;
    for (const [gene, val] of entries) {
      if (!GENE_NAME_RE.test(gene)) {
        blocking.push(`Invalid gene identifier format: '${gene}'`);
        break;
      }
      if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val) || val < 0 || val > 1e6) {
        blocking.push(`Out-of-range expression value for '${gene}': ${val}`);
        break;
      }
      if (!HUMAN_PBMC_VOCAB.has(gene)) unknown++;
    }
    unknownRatio = Number((unknown / entries.length).toFixed(4));
  }

  if (blocking.length > 0) {
    return {
      status: 'rejected',
      prediction: null,
      confidence: null,
      unknown_gene_ratio: unknownRatio,
      reasons: blocking,
      request_id: requestId,
      timestamp_utc: timestampUtc,
      model_mode: 'nesteir_serverless_v1',
    };
  }

  // Inference
  const { label, confidence } = predictHealthyHumanCell(expr);

  // Layer 5: Human Review Flagging
  const flags: string[] = [];
  if (confidence < minConfidence) {
    flags.push(`Low confidence (${confidence.toFixed(2)} < ${minConfidence.toFixed(2)})`);
  }
  if (unknownRatio > maxUnknownRatio) {
    flags.push(`High unknown-gene ratio (${Math.round(unknownRatio * 100)}% > ${Math.round(maxUnknownRatio * 100)}%)`);
  }

  if (flags.length > 0) {
    return {
      status: 'flagged_for_human_review',
      prediction: null,
      candidate_prediction: label,
      confidence,
      unknown_gene_ratio: unknownRatio,
      reasons: flags,
      request_id: requestId,
      timestamp_utc: timestampUtc,
      model_mode: 'nesteir_serverless_v1',
    };
  }

  return {
    status: 'approved',
    prediction: label,
    confidence,
    unknown_gene_ratio: unknownRatio,
    reasons: [],
    request_id: requestId,
    timestamp_utc: timestampUtc,
    model_mode: 'nesteir_serverless_v1',
  };
}

export function runSafeMultiCellInference(req: MultiCellInferenceRequest, maxFlaggedRatio = 0.3) {
  if (!Array.isArray(req.cells) || req.cells.length === 0) {
    return {
      status: 'rejected' as const,
      tissue: req.tissue,
      n_cells: 0,
      approved_cells: 0,
      flagged_cells: 0,
      rejected_cells: 0,
      reasons: ['cells must be a non-empty array of gene expression objects'],
      composition: {} as Record<string, { count: number; proportion: number }>,
      cell_results: [] as Array<BiologyInferenceResponse & { cell_index: number }>,
    };
  }
  if (req.cells.length > 128) {
    return {
      status: 'rejected' as const,
      tissue: req.tissue,
      n_cells: req.cells.length,
      approved_cells: 0,
      flagged_cells: 0,
      rejected_cells: req.cells.length,
      reasons: [`Too many cells in batch (${req.cells.length} > 128)`],
      composition: {},
      cell_results: [],
    };
  }

  const cellResults: Array<BiologyInferenceResponse & { cell_index: number }> = [];
  const counts: Record<string, number> = {};
  let rejected = 0;
  let flagged = 0;

  req.cells.forEach((cellExpr, idx) => {
    const res = runSafeSingleCellInference({
      user_id: req.user_id,
      role: req.role,
      task: req.task,
      organism: req.organism,
      disease: req.disease,
      deidentified: req.deidentified,
      gene_expression: cellExpr,
      notes: `tissue=${req.tissue} ${req.notes || ''}`.trim(),
    });
    cellResults.push({ ...res, cell_index: idx });
    if (res.status === 'rejected') rejected++;
    else if (res.status === 'flagged_for_human_review') flagged++;
    else if (res.prediction) counts[res.prediction] = (counts[res.prediction] || 0) + 1;
  });

  const approvedTotal = Object.values(counts).reduce((a, b) => a + b, 0);
  const composition: Record<string, { count: number; proportion: number }> = {};
  for (const [ct, cnt] of Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))) {
    composition[ct] = { count: cnt, proportion: Number((cnt / Math.max(1, approvedTotal)).toFixed(4)) };
  }

  const status =
    rejected > 0
      ? ('rejected' as const)
      : flagged / req.cells.length > maxFlaggedRatio
        ? ('flagged_for_human_review' as const)
        : ('approved' as const);

  return {
    status,
    tissue: req.tissue,
    n_cells: req.cells.length,
    approved_cells: approvedTotal,
    flagged_cells: flagged,
    rejected_cells: rejected,
    composition,
    cell_results: cellResults,
  };
}
