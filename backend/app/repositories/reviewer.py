"""ReviewerRepository — expert answers from the reviewer page."""

from __future__ import annotations

from app.db.connection import get_pool
from app.models.reviewer import ReviewerResponse, ReviewerResponseSave

_COLUMNS = "case_id, answers, status, elapsed_ms, client_updated_at, updated_at"


def _to_model(row) -> ReviewerResponse:
    return ReviewerResponse(
        case_id=row["case_id"],
        values=row["answers"],
        status=row["status"],
        elapsed_ms=row["elapsed_ms"],
        client_updated_at=row["client_updated_at"],
        updated_at=row["updated_at"],
    )


class ReviewerRepository:
    async def list_for_expert(self, expert_id: str) -> list[ReviewerResponse]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM reviewer_responses WHERE expert_id = $1 ORDER BY case_id",
                expert_id,
            )
        return [_to_model(row) for row in rows]

    async def save(self, case_id: str, payload: ReviewerResponseSave) -> ReviewerResponse:
        """Upsert one answer; an older edit never overwrites a newer one."""
        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                f"""
                INSERT INTO reviewer_responses
                    (expert_id, case_id, answers, status, elapsed_ms, client_updated_at)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (expert_id, case_id) DO UPDATE SET
                    answers = EXCLUDED.answers,
                    status = EXCLUDED.status,
                    elapsed_ms = EXCLUDED.elapsed_ms,
                    client_updated_at = EXCLUDED.client_updated_at,
                    updated_at = NOW()
                WHERE reviewer_responses.client_updated_at <= EXCLUDED.client_updated_at
                RETURNING {_COLUMNS}
                """,
                payload.expert_id.strip(),
                case_id,
                payload.values,
                payload.status,
                payload.elapsed_ms,
                payload.client_updated_at,
            )
            if row is None:  # the stored copy is newer: return it unchanged
                row = await conn.fetchrow(
                    f"SELECT {_COLUMNS} FROM reviewer_responses WHERE expert_id = $1 AND case_id = $2",
                    payload.expert_id.strip(),
                    case_id,
                )
        return _to_model(row)
