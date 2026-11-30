from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional
from pydantic import BaseModel, ConfigDict, field_validator
from app.schemas.stocks import StockResponse


class WatchlistItemResponse(BaseModel):
    id: str
    watchlist_id: str
    stock_id: str
    display_order: int
    added_at: datetime
    stock: StockResponse
    model_config = ConfigDict(from_attributes=True)


class WatchlistCreate(BaseModel):
    name: str

    @field_validator("name", mode="before")
    @classmethod
    def validate_name(cls, v: Any) -> str:
        if not isinstance(v, str) or not v.strip():
            raise ValueError("Watchlist name cannot be empty.")
        return v.strip()


class WatchlistUpdate(BaseModel):
    name: str

    @field_validator("name", mode="before")
    @classmethod
    def validate_name(cls, v: Any) -> str:
        if not isinstance(v, str) or not v.strip():
            raise ValueError("Watchlist name cannot be empty.")
        return v.strip()


class WatchlistItemAdd(BaseModel):
    stock_id: str


class WatchlistResponse(BaseModel):
    id: str
    name: str
    is_default: bool
    created_at: datetime
    updated_at: datetime
    items: List[WatchlistItemResponse] = []
    model_config = ConfigDict(from_attributes=True)
