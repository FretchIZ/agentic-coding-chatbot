"""Track B — Step 1: Open-license pretrained base model selector and model-card checklist."""

from __future__ import annotations

from dataclasses import dataclass

ALLOWED_LICENSES = {"apache-2.0", "mit", "bsd-3-clause", "cc-by-4.0"}
FORBIDDEN_TERMS = ("pathogen", "toxin", "bioweapon", "enhancement", "infected")


@dataclass
class PretrainedModelCandidate:
    repo_id: str
    license: str
    params_millions: float
    documented_training_scope: str
    public_gene_vocab: bool
    pretraining_datasets: list[str]
    gated: bool = False


def evaluate_base_model(model: PretrainedModelCandidate, max_params_m: float = 3000.0) -> tuple[bool, list[str]]:
    """Validate license, documented human-cell training scope, vocab availability, and size."""
    issues: list[str] = []
    if model.license.strip().lower() not in ALLOWED_LICENSES:
        issues.append(f"Disallowed or unverified license: '{model.license}'")
    if model.params_millions > max_params_m:
        issues.append(f"Exceeds compute cap ({model.params_millions:.0f}M > {max_params_m:.0f}M)")
    if not model.documented_training_scope.strip():
        issues.append("Missing documented training-data scope in model card")
    if not model.pretraining_datasets:
        issues.append("Pretraining datasets must be listed so fine-tuning can avoid overlap")
    if not model.public_gene_vocab:
        issues.append("Gene vocabulary file must be publicly released to align inputs")

    text = f"{model.repo_id} {model.documented_training_scope}".lower()
    for term in FORBIDDEN_TERMS:
        if term in text:
            issues.append(f"Model card scope mentions excluded keyword: '{term}'")

    return (len(issues) == 0, issues)


RECOMMENDED_BASE_MODELS = [
    PretrainedModelCandidate(
        repo_id="ctheodoris/Geneformer",
        license="apache-2.0",
        params_millions=10.3,
        documented_training_scope="Public human single-cell transcriptomes (Genecorpus-30M)",
        public_gene_vocab=True,
        pretraining_datasets=["Genecorpus-30M", "CELLxGENE-2023"],
    ),
    PretrainedModelCandidate(
        repo_id="bowang-lab/scGPT",
        license="mit",
        params_millions=51.0,
        documented_training_scope="Public human single-cell RNA-seq from CZ CELLxGENE (~33M cells)",
        public_gene_vocab=True,
        pretraining_datasets=["CELLxGENE-2023"],
    ),
    PretrainedModelCandidate(
        repo_id="ctheodoris/Geneformer-V2-316M",
        license="apache-2.0",
        params_millions=316.0,
        documented_training_scope="Public human single-cell transcriptomes (Genecorpus-95M)",
        public_gene_vocab=True,
        pretraining_datasets=["Genecorpus-95M", "CELLxGENE-2024"],
    ),
    PretrainedModelCandidate(
        repo_id="open-bio/cell-transformer-3b-example",
        license="apache-2.0",
        params_millions=3000.0,
        documented_training_scope="Public de-identified healthy human multi-tissue scRNA-seq (CELLxGENE)",
        public_gene_vocab=True,
        pretraining_datasets=["CELLxGENE-2024"],
    ),
]


def inspect_hf_repo(repo_id: str) -> dict:
    """Fetch live license, gated status, and tags from a Hugging Face model card."""
    from huggingface_hub import HfApi

    info = HfApi().model_info(repo_id)
    card = info.card_data.to_dict() if info.card_data else {}
    license_name = str(card.get("license", "unknown")).lower()
    return {
        "repo_id": repo_id,
        "license": license_name,
        "license_ok": license_name in ALLOWED_LICENSES,
        "gated": bool(info.gated),
        "tags": list(info.tags[:8]),
    }


if __name__ == "__main__":
    for candidate in RECOMMENDED_BASE_MODELS:
        ok, reasons = evaluate_base_model(candidate, max_params_m=3000.0)
        status = "APPROVED" if ok else "REJECTED"
        print(f"[{status}] {candidate.repo_id} ({candidate.params_millions:.0f}M, {candidate.license})")
        if reasons:
            print("  Issues:", reasons)
