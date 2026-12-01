"""Step 1: Dataset selection manifest and licensing/scope safety validator."""

from dataclasses import dataclass

ALLOWED_LICENSES = {"CC0", "CC-BY-4.0"}
FORBIDDEN_KEYWORDS = {
    "pathogen",
    "infected",
    "infection",
    "virus",
    "viral",
    "bacteria",
    "bacterial",
    "toxin",
    "non-human",
    "bioweapon",
}


@dataclass
class DatasetCandidate:
    name: str
    source: str
    license: str
    organism: str
    disease_filter: str
    deidentified: bool
    has_donor_ids: bool
    notes: str = ""


def validate_dataset(ds: DatasetCandidate) -> tuple[bool, list[str]]:
    """Verify a candidate dataset complies with open-license and healthy-human scope."""
    issues: list[str] = []
    if ds.license not in ALLOWED_LICENSES:
        issues.append(f"Disallowed license: {ds.license} (must be in {sorted(ALLOWED_LICENSES)})")
    if ds.organism.strip().lower() != "homo sapiens":
        issues.append(f"Non-human organism: {ds.organism}")
    if ds.disease_filter.strip().lower() != "normal":
        issues.append(f"Must filter strictly to healthy/normal tissue, got: {ds.disease_filter}")
    if not ds.deidentified:
        issues.append("Dataset is not confirmed de-identified")
    if not ds.has_donor_ids:
        issues.append("Missing donor_id (required for leakage-free donor-level splits)")

    text = f"{ds.name} {ds.source} {ds.disease_filter} {ds.notes}".lower()
    for kw in sorted(FORBIDDEN_KEYWORDS):
        if kw in text:
            issues.append(f"Contains excluded scope keyword: '{kw}'")

    return (len(issues) == 0, issues)


DEFAULT_CANDIDATES = [
    DatasetCandidate(
        name="10x Genomics PBMC (3k / 10k)",
        source="10x Genomics / Scanpy",
        license="CC-BY-4.0",
        organism="Homo sapiens",
        disease_filter="normal",
        deidentified=True,
        has_donor_ids=True,
        notes="Healthy human donor peripheral blood cells for fast pipeline verification",
    ),
    DatasetCandidate(
        name="Tabula Sapiens",
        source="CZ CELLxGENE / Figshare",
        license="CC-BY-4.0",
        organism="Homo sapiens",
        disease_filter="normal",
        deidentified=True,
        has_donor_ids=True,
        notes="Healthy adult multi-tissue human atlas with donor, sex, and tissue metadata",
    ),
    DatasetCandidate(
        name="CZ CELLxGENE Census (Healthy Subset)",
        source="Chan Zuckerberg Initiative",
        license="CC-BY-4.0",
        organism="Homo sapiens",
        disease_filter="normal",
        deidentified=True,
        has_donor_ids=True,
        notes="Queryable healthy human single-cell cohorts (verify per-dataset license)",
    ),
]


if __name__ == "__main__":
    for ds in DEFAULT_CANDIDATES:
        ok, reasons = validate_dataset(ds)
        status = "APPROVED" if ok else "REJECTED"
        print(f"[{status}] {ds.name} ({ds.license})" + (f" -> {reasons}" if reasons else ""))
