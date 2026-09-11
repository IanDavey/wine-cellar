from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, model_validator

from enrichment import parse_enrichment_sources


class WineBase(BaseModel):
    name: str
    producer: Optional[str] = None
    varietal: Optional[str] = None
    region: Optional[str] = None
    vintage: Optional[int] = None
    quantity: int = 1
    fancy: bool = False
    pinned: bool = False


class WineCreate(WineBase):
    pass


class WineUpdate(BaseModel):
    name: Optional[str] = None
    producer: Optional[str] = None
    varietal: Optional[str] = None
    region: Optional[str] = None
    vintage: Optional[int] = None
    quantity: Optional[int] = None
    fancy: Optional[bool] = None
    pinned: Optional[bool] = None


class WineOut(WineBase):
    id: int
    created_at: datetime
    enrichment_status: str = "pending"
    enrichment_summary: Optional[str] = None
    enriched_at: Optional[datetime] = None
    enrichment_error: Optional[str] = None
    enrichment_sources: Optional[list[dict]] = None

    model_config = {"from_attributes": True}

    @model_validator(mode="wrap")
    @classmethod
    def populate_sources(cls, data: Any, handler):
        result = handler(data)
        if hasattr(data, "enrichment_profile"):
            result.enrichment_sources = parse_enrichment_sources(
                data.enrichment_profile
            )
        return result
