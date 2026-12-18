from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from app.api.deps import get_reviewer_repository
from app.api.errors import error_response
from app.config import get_settings
from app.models.reviewer import ReviewerResponse, ReviewerResponseSave
from app.repositories.reviewer import ReviewerRepository

router = APIRouter(tags=["reviewer"])


def _database_missing() -> JSONResponse | None:
    if get_settings().database_url:
        return None
    return error_response(
        status_code=503,
        code="DATABASE_UNAVAILABLE",
        message="Reviewer database is not configured.",
    )


@router.get("/reviewer/responses", response_model=list[ReviewerResponse])
async def list_responses(
    expert_id: str = Query(min_length=1, max_length=80),
    repository: ReviewerRepository = Depends(get_reviewer_repository),
) -> list[ReviewerResponse] | JSONResponse:
    if (missing := _database_missing()) is not None:
        return missing
    return await repository.list_for_expert(expert_id.strip())


@router.put("/reviewer/responses/{case_id}", response_model=ReviewerResponse)
async def save_response(
    case_id: str,
    payload: ReviewerResponseSave,
    repository: ReviewerRepository = Depends(get_reviewer_repository),
) -> ReviewerResponse | JSONResponse:
    if (missing := _database_missing()) is not None:
        return missing
    return await repository.save(case_id.strip(), payload)
