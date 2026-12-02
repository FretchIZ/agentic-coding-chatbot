/**
 * Authoritative human protein metadata & 3D structure lookup via
 * UniProtKB REST API (strictly Homo sapiens / organism_id:9606) and AlphaFold DB API.
 */

import { sanitizeUntrustedText } from './literature.ts';

export interface HumanProteinRecord {
  accession: string;
  geneName: string;
  proteinName: string;
  organism: string;
  sequenceLength: number;
  functionSummary: string;
  uniprotUrl: string;
  alphafold: {
    available: boolean;
    entryUrl: string;
    pdbUrl: string | null;
    cifUrl: string | null;
    meanPlddt: number | null;
    modelVersion: string | null;
  };
  dataProvenance: 'uniprot_alphafold_public_api';
}

const SAFE_QUERY_RE = /^[A-Za-z0-9._-]{2,32}$/;

export function parseUniProtHumanEntry(payload: any): Omit<HumanProteinRecord, 'alphafold'> | null {
  const entry = Array.isArray(payload?.results) ? payload.results[0] : payload;
  const accession = entry?.primaryAccession ? String(entry.primaryAccession).trim() : '';
  if (!accession) return null;

  const geneName =
    entry?.genes?.[0]?.geneName?.value ||
    entry?.uniProtkbId ||
    accession;
  const proteinName =
    entry?.proteinDescription?.recommendedName?.fullName?.value ||
    entry?.proteinDescription?.submissionNames?.[0]?.fullName?.value ||
    'Human protein';
  const organism = entry?.organism?.scientificName || 'Homo sapiens';
  const sequenceLength = Number(entry?.sequence?.length || 0);

  const functionComment = Array.isArray(entry?.comments)
    ? entry.comments.find((c: any) => c?.commentType === 'FUNCTION')?.texts?.[0]?.value || ''
    : '';

  return {
    accession,
    geneName: sanitizeUntrustedText(String(geneName), 64),
    proteinName: sanitizeUntrustedText(String(proteinName), 200),
    organism: sanitizeUntrustedText(String(organism), 80),
    sequenceLength,
    functionSummary: sanitizeUntrustedText(
      String(functionComment || 'No functional summary provided in UniProt record.'),
      600,
    ),
    uniprotUrl: `https://www.uniprot.org/uniprotkb/${encodeURIComponent(accession)}/entry`,
    dataProvenance: 'uniprot_alphafold_public_api',
  };
}

export function parseAlphaFoldPrediction(accession: string, payload: any): HumanProteinRecord['alphafold'] {
  const item = Array.isArray(payload) ? payload[0] : payload;
  if (!item || (!item.pdbUrl && !item.cifUrl)) {
    return {
      available: false,
      entryUrl: `https://alphafold.ebi.ac.uk/entry/${encodeURIComponent(accession)}`,
      pdbUrl: null,
      cifUrl: null,
      meanPlddt: null,
      modelVersion: null,
    };
  }
  const plddt = typeof item.globalMetricValue === 'number' ? Number(item.globalMetricValue.toFixed(2)) : null;
  return {
    available: true,
    entryUrl: `https://alphafold.ebi.ac.uk/entry/${encodeURIComponent(accession)}`,
    pdbUrl: item.pdbUrl ? String(item.pdbUrl) : null,
    cifUrl: item.cifUrl ? String(item.cifUrl) : null,
    meanPlddt: plddt,
    modelVersion: item.latestVersion ? `v${item.latestVersion}` : null,
  };
}

export async function lookupHumanProtein(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ record: HumanProteinRecord | null; error?: string }> {
  const clean = (query || '').trim();
  if (!SAFE_QUERY_RE.test(clean)) {
    return { record: null, error: 'Provide a valid human gene symbol or UniProt accession (e.g., TP53, CD3D, P04637).' };
  }

  try {
    const uUrl = `https://rest.uniprot.org/uniprotkb/search?query=(gene_exact:${encodeURIComponent(
      clean,
    )}%20OR%20accession:${encodeURIComponent(clean)})%20AND%20organism_id:9606%20AND%20reviewed:true&format=json&size=1`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const uRes = await fetchImpl(uUrl, { headers: { Accept: 'application/json' }, signal: controller.signal });
    clearTimeout(timer);

    if (!uRes.ok) return { record: null, error: `UniProt returned HTTP ${uRes.status}` };
    const uJson = await uRes.json();
    const base = parseUniProtHumanEntry(uJson);
    if (!base) {
      return { record: null, error: `No reviewed Homo sapiens UniProt entry found for '${clean}'.` };
    }

    let alphafold = parseAlphaFoldPrediction(base.accession, null);
    try {
      const afRes = await fetchImpl(
        `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(base.accession)}`,
        { headers: { Accept: 'application/json' } },
      );
      if (afRes.ok) {
        alphafold = parseAlphaFoldPrediction(base.accession, await afRes.json());
      }
    } catch {
      // AlphaFold lookup is best-effort; keep UniProt result
    }

    return { record: { ...base, alphafold } };
  } catch (err: any) {
    return { record: null, error: err?.message || 'Protein lookup unavailable.' };
  }
}
