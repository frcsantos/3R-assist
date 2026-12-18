"""Build the case list for the reviewer page (frontend /reviewer-demo).

Reads the case rows (case_id, source_file, procedure_to_extract, domain_area) from
docs/planilha_extração.xlsx (sheets Extraction_*); the hyperlink on the source_file cell
(Drive) becomes pdf_url, converted to its embeddable /preview form and copies each article from
expert_package/sources (PDFs as they are, TXT as text).

Output: frontend/public/reviewer-cases/index.json, the PDF itself for PDF cases and
a <case_id>.txt for TXT cases.
Duplicates (same source file bytes) get dup_mark "*" on the first case and "**" on the
second. Optional docs/protocol/reference/reviewer_pdf_links.csv (columns case_id,url) overrides
pdf_url. Cases without a link fall back to a local copy of the file.
Run: python -I -X utf8 docs/protocol/reference/make_reviewer_cases.py
"""

import csv
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[3]
SHEET = next((ROOT / "docs").glob("planilha_extra*.xlsx"))
SOURCES = Path(__file__).resolve().parent / "expert_package" / "sources"
OUT = ROOT / "frontend" / "public" / "reviewer-cases"


def embed_url(url):
    """Drive 'view' links do not allow framing; the '/preview' form does."""
    return re.sub(r"/view(\?.*)?$", "/preview", url) if "drive.google.com/file/" in url else url


def read_cases():
    wb = openpyxl.load_workbook(SHEET)
    cases = []
    for ws in wb:
        if not ws.title.startswith("Extraction"):
            continue
        for row in ws.iter_rows(min_row=2, max_col=4):
            if not row[0].value:
                continue
            case = {
                "case_id": str(row[0].value).strip(),
                "source_file": str(row[1].value or "").strip(),
                "procedure_to_extract": str(row[2].value or "").strip(),
                "domain_area": str(row[3].value or "").strip(),
            }
            if row[1].hyperlink and row[1].hyperlink.target:
                case["pdf_url"] = embed_url(row[1].hyperlink.target)
            cases.append(case)
    return cases


def add_duplicate_marks(cases):
    seen = {}
    for case in cases:
        digest = hashlib.md5((SOURCES / case["source_file"]).read_bytes()).hexdigest()
        seen.setdefault(digest, []).append(case)
    for group in seen.values():
        for position, case in enumerate(group[:2]):
            if len(group) > 1:
                case["dup_mark"] = "*" * (position + 1)


def add_pdf_links(cases):
    links_file = Path(__file__).resolve().parent / "reviewer_pdf_links.csv"
    if not links_file.exists():
        return
    with links_file.open(encoding="utf-8-sig", newline="") as handle:
        links = {row["case_id"].strip(): row["url"].strip() for row in csv.DictReader(handle)}
    for case in cases:
        if links.get(case["case_id"]):
            case["pdf_url"] = links[case["case_id"]]


def source_text(source_file):
    path = SOURCES / source_file
    if path.suffix.lower() == ".pdf":
        result = subprocess.run(
            ["pdftotext", "-enc", "UTF-8", str(path), "-"],
            capture_output=True,
            check=True,
        )
        return result.stdout.decode("utf-8", errors="replace")
    return path.read_text(encoding="utf-8", errors="replace")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cases = read_cases()
    add_duplicate_marks(cases)
    add_pdf_links(cases)
    for case in cases:
        if case.get("pdf_url"):
            # Shown from the linked file (Drive); no local copy is kept.
            for local in (f"{case['case_id']}.txt", case["source_file"]):
                (OUT / local).unlink(missing_ok=True)
        elif case["source_file"].lower().endswith(".pdf"):
            # PDFs are shown as-is in the page's viewer (or via pdf_url when set).
            shutil.copyfile(SOURCES / case["source_file"], OUT / case["source_file"])
            (OUT / f"{case['case_id']}.txt").unlink(missing_ok=True)
        else:
            text = source_text(case["source_file"]).replace("\r\n", "\n")
            (OUT / f"{case['case_id']}.txt").write_text(text, encoding="utf-8", newline="\n")
    (OUT / "index.json").write_text(
        json.dumps(cases, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    print(f"{len(cases)} cases -> {OUT}")


if __name__ == "__main__":
    main()
