from datetime import datetime

from pydantic import BaseModel, Field


class ReviewerResponseSave(BaseModel):
    expert_id: str = Field(min_length=1, max_length=80)
    values: dict[str, str] = Field(default_factory=dict, max_length=60)
    status: str = Field(default="draft", pattern="^(draft|complete)$")
    elapsed_ms: int = Field(default=0, ge=0)
    client_updated_at: int = Field(default=0, ge=0)


class ReviewerResponse(BaseModel):
    case_id: str
    values: dict[str, str]
    status: str
    elapsed_ms: int
    client_updated_at: int
    updated_at: datetime
