# Basket 1 evaluation harness — prepared, not run

`backend/scripts/pilot_eval.py` prepares the 30-case manifest, records `/api/analyze` and `/api/search` outputs, and scores saved rankings offline. The live `run` command requires `--execute`; no model calls or scoring runs were made while setting up this harness.

## Inputs to finish before running

1. In `cases.csv`, fill `input_text_path` for each RC01–RC30 with the **exact text to send to `/api/analyze`**. Prepare Methods and relevant legends using one documented extraction/truncation rule; do not rewrite the article to describe only the target procedure. Some articles contain several procedures, so retain the source context and use `experiment_index` below to identify the one named in `procedure_to_extract`. Paths are relative to `cases.csv` unless absolute. The script requires 20–40,000 characters. Keep these texts and their hashes as the frozen input set.
2. Set `experiment_index` (zero based) only if the extraction returns multiple experiments; otherwise the run stops rather than choosing one silently. Set `oracle_params_path` after expert extraction, adjudication, and mapping into the `ProtocolParameters` JSON accepted by `/api/search`. Leave it blank for the initial production-only run. The reference spreadsheet itself is unchanged.
3. Freeze the 47 active method IDs in a CSV with header `method_id`; hash that file for `--catalogue-sha256`. Freeze the prompt and ranking code/configuration and record their SHA-256 values plus the actual model ID. The CLI stores these identifiers but cannot independently prove that the server was configured with them; check the server configuration before each run.
4. Prepare complete pair labels in a CSV with headers `case_id,method_id,grade,label_source`. Grades are `0`–`3` or `U`; `label_source` is `llm` or `expert`. Ranking metrics require a grade for **every** frozen method in each scored case. `U` blocks scoring; it is never treated as grade 0. The 50 expert pairs from the pilot's stratified review do not by themselves cover all 47 methods per case and therefore cannot produce full-catalogue nDCG.
5. Decide and record the minimum relevant grade for Success@3 (`--success-min-grade 1`, `2`, or `3`) before viewing the results. The pilot protocol names the metric but does not define this threshold.

The case manifest contains stratum and source-group information and belongs to the study team. Do not send it, run output, or LLM labels to blinded experts.
`catalogue_template.csv` and `labels_template.csv` contain the required headers but no invented data.

## Commands for the later evaluation

From the repository root:

```powershell
python backend/scripts/pilot_eval.py init --output docs/protocol/evaluation/cases.csv
```

`cases.csv` has already been initialized. `init` refuses to overwrite it. After the inputs above are ready, the live run is:

```powershell
python backend/scripts/pilot_eval.py run --cases docs/protocol/evaluation/cases.csv --output pilot-runs.jsonl --base-url http://localhost:8000 --config-id baseline-v1 --model-id MODEL_ID --prompt-sha256 PROMPT_SHA256 --catalogue-sha256 CATALOGUE_SHA256 --ranking-config-sha256 RANKING_SHA256 --execute
```

Each completed case/path is flushed to the output file. If a later case fails, the partial run remains available for audit; use a new output path for any rerun and check duplicate cases before combining files. The script refuses to overwrite output. It records selected raw extraction, search parameters, ranked method IDs, scores, component breakdowns, filter relaxation, input hash, and wall-clock time. `prompt_tokens`, `completion_tokens`, and `cost_usd` remain `null` because the current API does not return provider usage. Do not compare model prices from those fields until usage capture is added.

Once full-catalogue labels exist, score the saved run without model calls:

```powershell
python backend/scripts/pilot_eval.py score --runs pilot-runs.jsonl --labels labels.csv --catalogue catalogue.csv --success-min-grade 2 --output pilot-scores.jsonl
```

The chosen threshold above is an **example**, not an approved study rule. The scorer writes per-case nDCG@5 and Success@3 plus `pilot-scores.summary.json` with means and 95% source-group bootstrap intervals (2,000 draws, seed 20261116), separately by stratum, path, configuration, and label source. LLM-label summaries are marked provisional. The oracle path supports an extraction-versus-ranking comparison after adjudication. Critical extraction errors, unsafe endorsements, and unsupported display claims still require expert adjudication under pilot protocol §§4–9.

After both paths exist in the same run file, compare them without labels or model calls:

```powershell
python backend/scripts/pilot_eval.py compare-paths --runs pilot-runs.jsonl --output path-comparison.jsonl
```

This records exact agreement for structured search parameters and top-5 Jaccard/order per case. Narrative fields and critical errors need human review; exact parameter agreement is only a diagnostic, not a claim that extraction is correct.
