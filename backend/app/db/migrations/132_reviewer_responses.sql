-- Expert answers from the reviewer page (frontend /reviewer-demo), one row per expert and case.

CREATE TABLE reviewer_responses (
    expert_id    TEXT         NOT NULL,
    case_id      TEXT         NOT NULL,
    answers      JSONB        NOT NULL DEFAULT '{}'::jsonb,
    status       TEXT         NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'complete')),
    elapsed_ms   BIGINT       NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
    client_updated_at BIGINT  NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (expert_id, case_id)
);

COMMENT ON TABLE reviewer_responses IS
  'Reference-extraction answers typed by an expert on the reviewer page; keyed by the expert code typed on the page.';
COMMENT ON COLUMN reviewer_responses.answers IS
  'Form fields (column name -> text), same names as the expert extraction spreadsheet.';
COMMENT ON COLUMN reviewer_responses.client_updated_at IS
  'Browser timestamp (ms) of the last edit; the newer edit wins when the same case is saved twice.';
