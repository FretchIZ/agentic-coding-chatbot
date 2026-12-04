# One-Page Scope & Acceptable-Use Policy

**Project:** Nesteir Single-Cell Foundation Model (Human-Cell Biology Research)  
**Version:** 1.0  
**Owner:** Computational Biology ML Research Team  

---

## 1. Purpose & Allowed Uses
This model and codebase are built strictly for **non-clinical scientific research** in general human single-cell biology:
- **Cell-type classification** on healthy or general-tissue human single-cell RNA-seq data.
- **Gene expression pattern analysis** (masked gene modeling and representation analysis).
- **Computational biology research** on Transformer architectures, leakage-free data splits, fairness evaluation, and responsible AI deployment.

## 2. Strictly Forbidden Uses
This system **must not** be used for, adapted to, or evaluated on:
- Pathogen design, optimization, virulence prediction, or biological enhancement.
- Toxin production, synthesis, or toxicity optimization.
- Any biosecurity-sensitive, dual-use, or hazardous biological task.
- Clinical diagnosis, medical decision-making, or processing identifiable patient records.

## 3. Data Provenance & Licensing Requirements
All training, validation, and test datasets must satisfy **all** criteria enforced by `step1_dataset_checklist.py` and `step2_clean_and_split.py`:
- **Open License:** Public `CC0` or `CC-BY-4.0` license with attribution preserved.
- **Organism & Tissue:** Strictly `Homo sapiens` (`NCBITaxon:9606`), healthy/normal general tissues (`disease == "normal"`).
- **Exclusions:** Zero pathogen-related, infected, toxin-exposed, or non-human samples.
- **Privacy:** De-identified public cohorts only; no personally identifiable medical records.

## 4. Mandatory Safety & Transparency Layers
All inference runs must pass through `step8_safety_gateway.py`:
1. **Access Control:** Role-based permissions (`student`, `researcher`, `reviewer`) with a strict task allowlist.
2. **Metadata Safety Filter:** Blocks non-human, non-normal, non-deidentified, or policy-prohibited requests before model execution.
3. **Input Validation:** Verifies gene identifier format, numeric bounds, non-empty payloads, and maximum gene count.
4. **Usage Audit Logging:** Writes an append-only JSONL audit trail (`logs/usage_audit.jsonl`) with UTC timestamps, user role, task, request hash, and decision status (no personal data stored).
5. **Human Review Queue:** Automatically withholds and queues low-confidence (`< 0.60`) or high unknown-gene (`> 50%`) predictions in `logs/human_review_queue.jsonl` for human reviewer sign-off.

## 5. Incident Reporting & Governance
Any suspected policy violation, unexpected out-of-scope dataset entry, or systematic subgroup bias must be logged, reviewed by a designated `reviewer`, and resolved before further model training or weight sharing.
