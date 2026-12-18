"""Basket 1 evaluation harness. No API call occurs without `run --execute`."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import random
import time
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
KEY = ROOT / "docs/protocol/reference/reference_case_key.csv"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def read_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")


def init_cases(output: Path) -> None:
    if output.exists():
        raise ValueError(f"Refusing to overwrite {output}")
    rows = [row for row in read_csv(KEY) if row["role"] != "duplicate"]
    if len(rows) != 30 or {s: sum(r["stratum"] == s for r in rows) for s in "ABC"} != dict.fromkeys("ABC", 10):
        raise ValueError("Reference key is not the frozen 10+10+10 case set")
    output.parent.mkdir(parents=True, exist_ok=True)
    fields = ["case_id", "stratum", "source_group", "procedure_to_extract", "input_text_path", "experiment_index", "oracle_params_path"]
    with output.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({
                "case_id": row["case_id"], "stratum": row["stratum"],
                "source_group": row["pmid"], "procedure_to_extract": row["procedure_to_extract"],
            })


def post_json(base_url: str, path: str, body: dict) -> tuple[dict, float]:
    request = urllib.request.Request(
        base_url.rstrip("/") + path,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST",
    )
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            result = json.load(response)
    except urllib.error.HTTPError as exc:
        raise ValueError(f"{path}: HTTP {exc.code}: {exc.read(500)!r}") from exc
    return result, round((time.perf_counter() - start) * 1000, 1)


def resolve_input(manifest: Path, relative: str) -> Path:
    path = Path(relative)
    return path if path.is_absolute() else manifest.parent / path


def validate_cases(manifest: Path) -> list[dict[str, str]]:
    rows = read_csv(manifest)
    if len(rows) != 30 or len({r["case_id"] for r in rows}) != 30:
        raise ValueError("Expected exactly 30 unique cases")
    if {s: sum(r["stratum"] == s for r in rows) for s in "ABC"} != dict.fromkeys("ABC", 10):
        raise ValueError("Expected 10 cases in each of A, B and C")
    frozen = {r["case_id"]: r for r in read_csv(KEY) if r["role"] != "duplicate"}
    for row in rows:
        expected = frozen.get(row["case_id"])
        if not expected or row["stratum"] != expected["stratum"] or row["source_group"] != expected["pmid"]:
            raise ValueError(f'{row["case_id"]}: case, stratum or source group differs from frozen key')
        if not row["input_text_path"]:
            raise ValueError(f'{row["case_id"]}: input_text_path is missing')
        source = resolve_input(manifest, row["input_text_path"])
        if not source.is_file():
            raise ValueError(f'{row["case_id"]}: input text missing: {source}')
        length = len(source.read_text(encoding="utf-8"))
        if not 20 <= length <= 40_000:
            raise ValueError(f'{row["case_id"]}: input text must contain 20–40,000 characters: {source}')
    return rows


def run_cases(manifest: Path, output: Path, base_url: str, config_id: str, model_id: str,
              prompt_sha256: str, catalogue_sha256: str, ranking_config_sha256: str,
              execute: bool) -> None:
    if not execute:
        raise ValueError("API calls require the explicit --execute flag")
    if output.exists():
        raise ValueError(f"Refusing to overwrite {output}")
    rows = validate_cases(manifest)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as handle:
      for row in rows:
        source = resolve_input(manifest, row["input_text_path"])
        source_bytes = source.read_bytes()
        text = source_bytes.decode("utf-8")
        analysis, analyze_ms = post_json(base_url, "/api/analyze", {"protocol_text": text})
        experiments = analysis["experiments"]
        index = int(row["experiment_index"]) if row["experiment_index"] else 0
        if not row["experiment_index"] and len(experiments) != 1:
            raise ValueError(f'{row["case_id"]}: {len(experiments)} experiments; set experiment_index explicitly')
        if index < 0 or index >= len(experiments):
            raise ValueError(f'{row["case_id"]}: experiment_index out of range')
        paths = [("production", experiments[index]["params"])]
        if row["oracle_params_path"]:
            oracle_path = resolve_input(manifest, row["oracle_params_path"])
            paths.append(("oracle", json.loads(oracle_path.read_text(encoding="utf-8"))))
        for path_name, params in paths:
            search, search_ms = post_json(base_url, "/api/search", {"params": params})
            ranked = search["results"]
            result = {
                "case_id": row["case_id"], "stratum": row["stratum"],
                "source_group": row["source_group"], "config_id": config_id,
                "model_id": model_id, "prompt_sha256": prompt_sha256,
                "catalogue_sha256": catalogue_sha256,
                "ranking_config_sha256": ranking_config_sha256,
                "path": path_name, "input_sha256": sha256(source_bytes),
                "params": params, "raw_extraction": experiments[index]["raw"] if path_name == "production" else None,
                "method_ids": [item["method"]["id"] for item in ranked],
                "scores": [item["score"] for item in ranked],
                "score_breakdowns": [item.get("score_breakdown", {}) for item in ranked],
                "filter_relaxation": search.get("filter_relaxation"),
                "analyze_ms": analyze_ms if path_name == "production" else None,
                "search_ms": search_ms,
                "prompt_tokens": None, "completion_tokens": None, "cost_usd": None,
            }
            handle.write(json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n")
            handle.flush()


def dcg(grades: list[int], k: int) -> float:
    return sum((2**grade - 1) / math.log2(index + 2) for index, grade in enumerate(grades[:k]))


def ranking_metrics(method_ids: list[int], labels: dict[int, int], catalogue: set[int], *, success_min_grade: int) -> dict:
    if len(method_ids) != len(set(method_ids)) or not set(method_ids) <= catalogue:
        raise ValueError("Ranking has duplicate or non-catalogue method IDs")
    if set(labels) != catalogue:
        raise ValueError(f"Labels must cover the entire frozen catalogue (missing={sorted(catalogue - set(labels))}, extra={sorted(set(labels) - catalogue)})")
    if not method_ids:
        raise ValueError("Ranking is empty")
    ideal = dcg(sorted(labels.values(), reverse=True), 5)
    actual = dcg([labels[method_id] for method_id in method_ids], 5)
    return {
        "ndcg_at_5": actual / ideal if ideal else None,
        "success_at_3": int(any(labels[method_id] >= success_min_grade for method_id in method_ids[:3])),
    }


def summarize_scores(rows: list[dict], seed: int = 20261116, draws: int = 2000) -> list[dict]:
    buckets: dict[tuple[str, str, str, str], list[dict]] = defaultdict(list)
    for row in rows:
        buckets[(row["config_id"], row["path"], row["label_source"], row["stratum"])].append(row)
    summary = []
    for key, subset in sorted(buckets.items()):
        groups: dict[str, list[dict]] = defaultdict(list)
        for row in subset:
            groups[row["source_group"]].append(row)
        group_names = sorted(groups)
        rng = random.Random(seed)
        item = dict(zip(("config_id", "path", "label_source", "stratum"), key))
        item.update(n_cases=len(subset), n_source_groups=len(group_names), provisional=key[2] == "llm")
        for metric in ("ndcg_at_5", "success_at_3"):
            values = [row[metric] for row in subset if row[metric] is not None]
            item[metric] = sum(values) / len(values) if values else None
            samples = []
            if values:
                for _ in range(draws):
                    chosen = [rng.choice(group_names) for _ in group_names]
                    sample = [row[metric] for name in chosen for row in groups[name] if row[metric] is not None]
                    if sample:
                        samples.append(sum(sample) / len(sample))
            samples.sort()
            item[f"{metric}_ci95"] = [samples[int(0.025 * len(samples))], samples[min(len(samples) - 1, int(0.975 * len(samples)))]] if samples else None
        summary.append(item)
    return summary


PARAMETER_FIELDS = (
    "endpoint_category", "route", "application", "species", "n_animals",
    "regulatory", "test_system", "guideline_ref",
)


def compare_pair(production: dict, oracle: dict) -> dict:
    if any(production[name] != oracle[name] for name in ("input_sha256", "catalogue_sha256", "ranking_config_sha256")):
        raise ValueError("Input, catalogue or ranking configuration differs between paths")
    agreement = {}
    for field in PARAMETER_FIELDS:
        left, right = production["params"].get(field), oracle["params"].get(field)
        if field in {"route", "test_system"}:
            left, right = sorted(left or []), sorted(right or [])
        agreement[field] = left == right
    top_production = set(production["method_ids"][:5])
    top_oracle = set(oracle["method_ids"][:5])
    return {
        "field_agreement": agreement,
        "top5_jaccard": len(top_production & top_oracle) / len(top_production | top_oracle) if top_production | top_oracle else None,
        "top5_same_order": production["method_ids"][:5] == oracle["method_ids"][:5],
    }


def compare_paths(runs_path: Path, output: Path) -> None:
    """Compare the selected production experiment with adjudicated oracle parameters."""
    if output.exists():
        raise ValueError(f"Refusing to overwrite {output}")
    pairs: dict[tuple[str, str], dict[str, dict]] = defaultdict(dict)
    for run in read_jsonl(runs_path):
        key = (run["case_id"], run["config_id"])
        if run["path"] in pairs[key]:
            raise ValueError(f"Duplicate {run['path']} run for {key}")
        pairs[key][run["path"]] = run
    rows = []
    for key, paths in sorted(pairs.items()):
        if set(paths) != {"production", "oracle"}:
            raise ValueError(f"Production/oracle pair is incomplete for {key}")
        production, oracle = paths["production"], paths["oracle"]
        rows.append({
            "case_id": key[0], "config_id": key[1], "stratum": production["stratum"],
            "source_group": production["source_group"], **compare_pair(production, oracle),
        })
    write_jsonl(output, rows)


def score_runs(runs_path: Path, labels_path: Path, catalogue_path: Path, output: Path, success_min_grade: int) -> None:
    summary_path = output.with_name(output.stem + ".summary.json")
    if output.exists() or summary_path.exists():
        raise ValueError(f"Refusing to overwrite {output}")
    if success_min_grade not in (1, 2, 3):
        raise ValueError("success_min_grade must be 1, 2 or 3")
    catalogue_rows = read_csv(catalogue_path)
    catalogue = {int(r["method_id"]) for r in catalogue_rows}
    if len(catalogue) != len(catalogue_rows) or not catalogue:
        raise ValueError("Catalogue must contain unique method IDs")
    labels: dict[tuple[str, str], dict[int, int]] = defaultdict(dict)
    for row in read_csv(labels_path):
        key = (row["case_id"], row["label_source"])
        method_id = int(row["method_id"])
        grade = row["grade"].strip()
        if grade not in {"0", "1", "2", "3", "U"}:
            raise ValueError(f"Invalid grade: {grade!r}")
        if grade == "U":
            raise ValueError(f"Unjudgeable label for {key}, method {method_id}; do not score it as zero")
        if method_id in labels[key]:
            raise ValueError(f"Duplicate label for {key}, method {method_id}")
        labels[key][method_id] = int(grade)
    rows = []
    for run in read_jsonl(runs_path):
        matched = False
        for (case_id, label_source), grades in labels.items():
            if case_id != run["case_id"]:
                continue
            matched = True
            metrics = ranking_metrics(run["method_ids"], grades, catalogue, success_min_grade=success_min_grade)
            rows.append({
                "case_id": case_id, "stratum": run["stratum"], "source_group": run["source_group"],
                "config_id": run["config_id"], "path": run["path"], "label_source": label_source,
                "provisional": label_source == "llm", **metrics,
            })
        if not matched:
            raise ValueError(f'{run["case_id"]}: no matching labels')
    if not rows:
        raise ValueError("No run/label pairs matched")
    write_jsonl(output, rows)
    summary_path.write_text(json.dumps({
        "success_min_grade": success_min_grade, "bootstrap_seed": 20261116,
        "bootstrap_draws": 2000, "by_stratum": summarize_scores(rows),
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    init = sub.add_parser("init", help="Create the 30-case input manifest; no model calls")
    init.add_argument("--output", type=Path, required=True)
    run = sub.add_parser("run", help="Call analyze and search for each case")
    run.add_argument("--cases", type=Path, required=True)
    run.add_argument("--output", type=Path, required=True)
    run.add_argument("--base-url", required=True)
    run.add_argument("--config-id", required=True)
    run.add_argument("--model-id", required=True)
    run.add_argument("--prompt-sha256", required=True)
    run.add_argument("--catalogue-sha256", required=True)
    run.add_argument("--ranking-config-sha256", required=True)
    run.add_argument("--execute", action="store_true", help="Required to make API calls")
    score = sub.add_parser("score", help="Score saved rankings offline against complete labels")
    score.add_argument("--runs", type=Path, required=True)
    score.add_argument("--labels", type=Path, required=True)
    score.add_argument("--catalogue", type=Path, required=True)
    score.add_argument("--output", type=Path, required=True)
    score.add_argument("--success-min-grade", type=int, required=True)
    compare = sub.add_parser("compare-paths", help="Compare saved production and oracle results offline")
    compare.add_argument("--runs", type=Path, required=True)
    compare.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "init":
        init_cases(args.output)
    elif args.command == "run":
        run_cases(args.cases, args.output, args.base_url, args.config_id, args.model_id,
                  args.prompt_sha256, args.catalogue_sha256,
                  args.ranking_config_sha256, args.execute)
    elif args.command == "compare-paths":
        compare_paths(args.runs, args.output)
    else:
        score_runs(args.runs, args.labels, args.catalogue, args.output, args.success_min_grade)


if __name__ == "__main__":
    main()
