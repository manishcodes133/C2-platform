"""
Bookmark Schemas
================
Pydantic models for Milestone XProtect-style bookmarks.
"""

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, model_validator


class BookmarkCreateRequest(BaseModel):
    """Schema for creating a bookmark."""
    camera_id: str = Field(..., min_length=1, description="C2 camera UUID or identifier")
    header: str = Field(..., min_length=1, max_length=256, description="Bookmark headline / title")
    description: str = Field(default="", max_length=4000, description="Optional bookmark description")
    time_begin: datetime = Field(..., description="Start of the bookmarked range")
    time_end: datetime = Field(..., description="End of the bookmarked range")
    time_triggered: datetime = Field(..., description="Exact event / trigger timestamp")

    @model_validator(mode="after")
    def validate_bookmark_time_and_header(self):
        if not self.header or not self.header.strip():
            raise ValueError("Bookmark title (header) must not be blank")
        from datetime import timezone
        tb = self.time_begin if self.time_begin.tzinfo else self.time_begin.replace(tzinfo=timezone.utc)
        tt = self.time_triggered if self.time_triggered.tzinfo else self.time_triggered.replace(tzinfo=timezone.utc)
        te = self.time_end if self.time_end.tzinfo else self.time_end.replace(tzinfo=timezone.utc)
        if not (tb <= tt <= te):
            raise ValueError("Bookmark event time (time_triggered) must be between time_begin and time_end")
        return self


class BookmarkUpdateRequest(BaseModel):
    """Schema for updating an existing bookmark."""
    camera_id: str = Field(..., min_length=1, description="C2 camera UUID or identifier")
    header: str = Field(..., min_length=1, max_length=256, description="Bookmark headline / title")
    description: str = Field(default="", max_length=4000, description="Optional bookmark description")
    time_begin: datetime = Field(..., description="Start of the bookmarked range")
    time_end: datetime = Field(..., description="End of the bookmarked range")
    time_triggered: datetime = Field(..., description="Exact event / trigger timestamp")

    @model_validator(mode="after")
    def validate_bookmark_time_and_header(self):
        if not self.header or not self.header.strip():
            raise ValueError("Bookmark title (header) must not be blank")
        from datetime import timezone
        tb = self.time_begin if self.time_begin.tzinfo else self.time_begin.replace(tzinfo=timezone.utc)
        tt = self.time_triggered if self.time_triggered.tzinfo else self.time_triggered.replace(tzinfo=timezone.utc)
        te = self.time_end if self.time_end.tzinfo else self.time_end.replace(tzinfo=timezone.utc)
        if not (tb <= tt <= te):
            raise ValueError("Bookmark event time (time_triggered) must be between time_begin and time_end")
        return self


class BookmarkResponse(BaseModel):
    """Schema for normalized bookmark response returned to C2 frontend."""
    id: str
    reference: Optional[str] = ""
    header: str
    description: Optional[str] = ""
    time_begin: str
    time_end: str
    time_triggered: str
    camera_id: Optional[str] = None
    camera_name: Optional[str] = None
    user: Optional[str] = None
