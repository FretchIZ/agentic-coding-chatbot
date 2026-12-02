/**
 * Verified catalog of open-license biological foundation models supported by Nesteir.
 * Distinguishes permissive commercial/research licenses (MIT, Apache-2.0, CC-BY-4.0)
 * from non-commercial educational licenses (CC-BY-NC-SA-4.0).
 */

export interface BioFoundationModelSpec {
  id: string;
  name: string;
  modality: 'single_cell' | 'multi_cell' | 'protein' | 'structure' | 'dna';
  repoOrApi: string;
  license: string;
  commercialAllowed: boolean;
  paramsApprox: string;
  inferenceVramGb: string;
  qloraVramGb: string;
  runtimeStatus: 'live_serverless' | 'live_public_api' | 'colab_gpu_pipeline';
  intendedUse: string;
}

export const BIO_MODEL_REGISTRY: BioFoundationModelSpec[] = [
  {
    id: 'nesteir-single-cell-track-a',
    name: 'Nesteir Single-Cell Transformer (Track A)',
    modality: 'single_cell',
    repoOrApi: 'ml/single-cell-foundation-model/step4_model.py',
    license: 'MIT',
    commercialAllowed: true,
    paramsApprox: '20M–50M',
    inferenceVramGb: '0 GB (serverless marker fallback) / 1 GB (PyTorch)',
    qloraVramGb: '4–8 GB (FP16 + grad accum)',
    runtimeStatus: 'live_serverless',
    intendedUse: 'Healthy human single-cell RNA-seq cell-type classification & masked gene modeling.',
  },
  {
    id: 'nesteir-multicell-tissue',
    name: 'Nesteir Multi-Cell Tissue Transformer',
    modality: 'multi_cell',
    repoOrApi: 'ml/single-cell-foundation-model/multicell/multicell_model.py',
    license: 'MIT',
    commercialAllowed: true,
    paramsApprox: '25M–55M',
    inferenceVramGb: '0 GB (serverless composition) / 2 GB (PyTorch)',
    qloraVramGb: '6–10 GB (chunked encoding)',
    runtimeStatus: 'live_serverless',
    intendedUse: 'Healthy human tissue cell-type composition and hierarchical multi-cell representation.',
  },
  {
    id: 'alphafold-db',
    name: 'AlphaFold Protein Structure Database + UniProtKB',
    modality: 'structure',
    repoOrApi: 'https://alphafold.ebi.ac.uk/api/prediction/{uniprotId}',
    license: 'CC-BY-4.0',
    commercialAllowed: true,
    paramsApprox: 'Precomputed DB',
    inferenceVramGb: '0 GB (REST lookup)',
    qloraVramGb: 'N/A (retrieval)',
    runtimeStatus: 'live_public_api',
    intendedUse: 'Verified human protein function, GO terms, and 3D structure pLDDT confidence lookup.',
  },
  {
    id: 'esm2-650m',
    name: 'ESM-2 (35M / 650M)',
    modality: 'protein',
    repoOrApi: 'facebook/esm2_t33_650M_UR50D',
    license: 'MIT',
    commercialAllowed: true,
    paramsApprox: '35M–650M',
    inferenceVramGb: '0.5–3 GB',
    qloraVramGb: '2–8 GB (4-bit QLoRA)',
    runtimeStatus: 'colab_gpu_pipeline',
    intendedUse: 'Protein sequence embeddings, family classification, and evolutionary conservation analysis.',
  },
  {
    id: 'geneformer',
    name: 'Geneformer',
    modality: 'single_cell',
    repoOrApi: 'ctheodoris/Geneformer',
    license: 'Apache-2.0',
    commercialAllowed: true,
    paramsApprox: '10M–316M',
    inferenceVramGb: '1–3 GB',
    qloraVramGb: '3–6 GB (4-bit QLoRA)',
    runtimeStatus: 'colab_gpu_pipeline',
    intendedUse: 'Rank-ordered human single-cell transcriptomic modeling and cell-type annotation.',
  },
  {
    id: 'scgpt',
    name: 'scGPT',
    modality: 'single_cell',
    repoOrApi: 'bowang-lab/scGPT',
    license: 'MIT',
    commercialAllowed: true,
    paramsApprox: '51M',
    inferenceVramGb: '~2 GB',
    qloraVramGb: '~4–6 GB (4-bit QLoRA)',
    runtimeStatus: 'colab_gpu_pipeline',
    intendedUse: 'Multi-tissue human single-cell expression representation and cell-type classification.',
  },
  {
    id: 'dnabert-2',
    name: 'DNABERT-2',
    modality: 'dna',
    repoOrApi: 'zhihan1996/DNABERT-2-117M',
    license: 'Apache-2.0',
    commercialAllowed: true,
    paramsApprox: '117M',
    inferenceVramGb: '~1.5 GB',
    qloraVramGb: '~4 GB (4-bit QLoRA)',
    runtimeStatus: 'colab_gpu_pipeline',
    intendedUse: 'Promoter, enhancer, and regulatory genomic DNA element classification.',
  },
  {
    id: 'nucleotide-transformer-v2',
    name: 'Nucleotide Transformer v2 (500M)',
    modality: 'dna',
    repoOrApi: 'InstaDeepAI/nucleotide-transformer-v2-500m-multi-species',
    license: 'CC-BY-NC-SA-4.0',
    commercialAllowed: false,
    paramsApprox: '500M',
    inferenceVramGb: '2–4 GB',
    qloraVramGb: '6–9 GB (4-bit QLoRA)',
    runtimeStatus: 'colab_gpu_pipeline',
    intendedUse: 'Non-commercial educational genomic sequence analysis only (verify NC license terms).',
  },
];

export function listModelsByModality(modality?: BioFoundationModelSpec['modality']): BioFoundationModelSpec[] {
  if (!modality) return BIO_MODEL_REGISTRY;
  return BIO_MODEL_REGISTRY.filter((m) => m.modality === modality);
}
