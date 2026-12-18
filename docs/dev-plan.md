# dev-plan.md — Assist3R

> Status (2026-12-18): core pipeline, Explore, PubMed module and curation tools implemented locally; production deployment and pilot evaluation remain open.
> Input: `spec.md` + `decisions.md` + `patterns.md` + `/design/`
> Detailed status and deviations live in `execution-log.md`; assumptions in `assumption-log.md`.
> `[x]` means implemented or prepared in the working tree, not independently validated in production or in the pilot.

---

## 3.0 Development Prerequisites

- [x] Testing framework selected (pytest; live LLM tests behind `@pytest.mark.live` marker)
- [x] Smoke-test script created (`backend/scripts/smoke_test.py`; CI optional per ADR-001)
- [x] `.env.example` committed with all required keys (`backend/.env.example`, `frontend/.env.example`)
- [x] Secrets management approach confirmed (env vars only; no committed secrets)
- [ ] Environments confirmed accessible (dev + staging/prod) — Neon DB confirmed; Vercel/Render deploy not yet verified end-to-end
- [x] `patterns.md` reviewed before writing implementation code

---

## Phase 1 — Core pipeline — implemented locally

**Goal:** Free-text protocol → extracted parameters → ranked 3R alternatives with sources.
**Status:** Analyze, search and results exist. The frozen Basket 1 spreadsheet contains 47 methods marked active (`docs/protocol/Tabelas.xlsx`), but the last documented application database state shows only GD 129 active; the other methods are not yet visible there (`docs/feedback_checklist.md`). All 47 have `review_status = in_review`. The old 25-method seed and `karynn_review_checklist.md` are superseded.

### Tasks

- [x] `POST /analyze` — LLM extraction (two-stage `study_type` → `endpoint_category`)
- [x] `POST /search` — retrieval with endpoint/route filters + Minimum Results Rule
- [x] S1–S3 frontend: input, parameter review (confidence + evidence), ranked results
- [x] Multi-experiment protocols (tabs on S2/S3, parallel search)
- [x] Explore catalogue (S4) + general feedback (F11b)
- [x] Curation support: admin DB browser + LLM extraction toolchain
- [ ] Complete and record the review of the 47-method catalogue (`docs/feedback_checklist.md`, `docs/decisoes_curadoria.md`); reconcile the frozen pilot spreadsheet with the application database and activate approved methods there.

### Tests

- [x] Unit tests for extraction, retrieval, search, catalogues (`backend/tests/`)
- [x] Live extraction reliability suite (`test_extraction_reliability.py`, `@pytest.mark.live`)
- [ ] Pilot with real researchers and formal H1–H5 checks (`docs/assumption-log.md`); the live extraction fixtures are development evidence, not pilot validation.

### Success Criteria

- [ ] Verify the binary success definition (≥3 relevant, source-backed recommendations in <60s) with real researchers; local end-to-end operation alone does not establish relevance or timing.

---

## Phase 1.5 — Literature search (PubMed) ✅ implemented

**Goal:** For each experiment, surface supporting literature and a necessity verdict.

- [x] PubMed ingestion pipeline (`scripts/run_pubmed_ingestion.py`, pgvector)
- [x] `POST /pubmed/analyze` + `GET /pubmed/status`
- [x] Frontend: `/literature` (from Results) + `/literature-search` (standalone)

---

## Phase 2 — Production web app — in progress

**Goal:** Full MVP feature set deployed; internal testing complete.

- [x] API routes served under `/api`; frontend API client and post-deploy check script use that prefix (`backend/scripts/check_deploy.py`). This is routing code, not a verified deployment.
- [x] Contact form and general feedback endpoint; contact email forwarding is available when the provider is configured.
- [ ] Deploy frontend (Vercel) + backend (Render) + Neon production branch
- [~] Auth (magic link, F08) — scaffolded behind `USER_SYSTEM_ENABLED=false`; sign-in actions return 404 and the UI is hidden while disabled, but `/auth/status` remains public. Magic-link email delivery is not wired up yet.
- [ ] Query history (F09) — `queries` table and a `QueryRepository` placeholder exist; persistence methods, API and UI are still missing.
- [ ] Export PDF/CSV (F10) — `export.py` stub; admin CSV export only
- [ ] Query ratings UI (F11) — table + contract reserved
- [ ] Method suggestion form (F12)
- [~] Admin routes require a signed-in user when `USER_SYSTEM_ENABLED=true` and return 404 when it is false; add an administrator role/allowlist and authorization tests before enabling the user system or exposing the panel publicly. Any signed-in user currently passes the router-level check (`backend/app/api/routes/admin.py`, `backend/app/api/deps.py`).

---

## Phase 3 — Basket 1 pilot — prepared, not executed

- [x] Draw A/B/C cases and prepare the blinded expert package: 30 reference cases, 10 per stratum, with 10 independent second-review rows (`docs/protocol/reference/`, `docs/protocol/v3/FREEZE_2026-11-21.md`). Eligibility decisions are still recorded as proposed in the freeze notes.
- [x] Prepare the Basket 1 run harness, offline scoring, and 30-case manifest (`backend/scripts/pilot_eval.py`, `docs/protocol/evaluation/`); no case runs or model calls yet.
- [ ] Finalize the exact input text for each of the 30 cases, the selected experiment where an article has several, and the adjudicated oracle parameters. The evaluation manifest has case IDs and strata but its input-text and oracle paths are blank.
- [ ] Freeze and record the input hashes, 47-method catalogue IDs, prompt/model versions, ranking configuration, evaluation scripts, and the Success@3 relevance threshold before scoring. Keep the reference extraction and expert labels blinded to candidate runs.
- [ ] Complete the 30-case human reference extraction (including 10 independent second reviews and adjudication) and run the production and oracle-extraction paths specified in the pilot protocol §4.
- [ ] Capture provider token usage and actual cost for extraction runs; the current API and evaluation harness record latency but leave token/cost fields null.
- [ ] Record the current extraction and ranking baselines before changing either component: field-level errors, critical errors, top-5 differences between production and oracle paths, provisional nDCG@5 and Success@3, latency, token use, and cost per protocol. Keep results by stratum and source group; do not report LLM-judge metrics as validated performance.
- [ ] Complete the Basket 1 pair-label and safety audit in pilot protocol §5, stability runs in §7, and the decision report in §§8–10. The offline scorer requires full 47-method labels per case for nDCG; the smaller expert audit alone cannot supply them.
- [ ] Run the separate 5–10-user usability/relevance pilot and formal H1–H5 checks; do not conflate it with the article-based Basket 1 evaluation.

## Phase 4 — Iteration & expansion — after pilot baseline

- [ ] **Optimize extraction prompts and compare models first.** Run the same frozen cases and source text through a small, versioned set of prompt/model configurations. Compare field-level agreement with the adjudicated reference, invented or omitted constraints, critical errors, stability across repeated runs, p50/p95 latency, input/output tokens, and actual cost per protocol. Diagnose parser/retrieval errors separately from LLM errors. Select the least costly configuration that meets the safety and quality criteria of the pilot protocol §9; record the trade-off and recheck on cases not used to tune it.
- [ ] **Optimize Basket 1 ranking after extraction is selected.** Freeze the selected extractor and candidate catalogue. Evaluate ranking with both adjudicated reference parameters (oracle path) and production extractions to separate ranking errors from extraction errors. Compare endpoint/route filtering and relaxation, score components and weights, semantic versus lexical contribution, and treatment of incomplete inputs against the current baseline. Use nDCG@5 and Success@3 by stratum, plus expert-judged unsafe endorsements and displayed claims; treat LLM-judge scores as provisional. Tune on one set of source groups and confirm the chosen configuration on held-out groups before changing the production weights or filters.
- [ ] Version the chosen prompt, model, vocabulary/catalogue snapshot, ranking weights, evaluation cases, and cost assumptions; rerun the same evaluation after a model, prompt, catalogue, or ranking change.
- Expanded database (F15); comparison (F17); profiles (F18); full-scope features per `spec.md` §2.15

