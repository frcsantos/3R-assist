import pytest
from pathlib import Path

from scripts.pilot_eval import compare_pair, dcg, ranking_metrics, run_cases, summarize_scores


def test_ranking_metrics_use_full_catalogue_and_order():
    labels = {1: 3, 2: 2, 3: 1, 4: 0, 5: 0}
    best = ranking_metrics([1, 2, 3, 4, 5], labels, set(labels), success_min_grade=2)
    weak = ranking_metrics([4, 5, 3, 2, 1], labels, set(labels), success_min_grade=2)
    assert best == {"ndcg_at_5": 1.0, "success_at_3": 1}
    assert weak["ndcg_at_5"] < best["ndcg_at_5"]
    assert weak["success_at_3"] == 0
    assert dcg([0, 0, 0], 3) == 0


def test_ranking_metrics_reject_missing_judgments_and_duplicates():
    with pytest.raises(ValueError, match="entire frozen catalogue"):
        ranking_metrics([1, 2], {1: 3}, {1, 2}, success_min_grade=2)
    with pytest.raises(ValueError, match="duplicate"):
        ranking_metrics([1, 1], {1: 3}, {1}, success_min_grade=2)


def test_summary_keeps_strata_and_label_sources_separate():
    rows = [
        dict(case_id="RC01", stratum="A", source_group="11", config_id="v1", path="production",
             label_source="llm", ndcg_at_5=0.5, success_at_3=1),
        dict(case_id="RC02", stratum="B", source_group="22", config_id="v1", path="production",
             label_source="expert", ndcg_at_5=1.0, success_at_3=1),
    ]
    summary = summarize_scores(rows, draws=20)
    assert len(summary) == 2
    by_stratum = {item["stratum"]: item for item in summary}
    assert by_stratum["A"]["provisional"] is True
    assert by_stratum["B"]["provisional"] is False


def test_run_requires_explicit_execution_flag():
    with pytest.raises(ValueError, match="--execute"):
        run_cases(Path("missing.csv"), Path("runs.jsonl"), "http://localhost:8000",
                  "v1", "model", "prompt-hash", "catalogue-hash", "ranking-hash", False)


def test_oracle_comparison_separates_parameter_and_rank_changes():
    production = dict(input_sha256="same", catalogue_sha256="same", ranking_config_sha256="same",
                      params={"route": ["oral", "cutaneous"], "species": "rat"},
                      method_ids=[1, 2, 3, 4, 5])
    oracle = dict(input_sha256="same", catalogue_sha256="same", ranking_config_sha256="same",
                  params={"route": ["cutaneous", "oral"], "species": "mouse"},
                  method_ids=[2, 1, 3, 4, 6])
    result = compare_pair(production, oracle)
    assert result["field_agreement"]["route"] is True
    assert result["field_agreement"]["species"] is False
    assert result["top5_jaccard"] == pytest.approx(4 / 6)
    assert result["top5_same_order"] is False
