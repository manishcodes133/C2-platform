from typing import List, Optional, Literal
from pydantic import BaseModel, Field


class ChatMessageHistoryItem(BaseModel):
    role: Literal["user", "assistant"] = Field(..., description="Role: 'user' or 'assistant'")
    content: str = Field(..., max_length=4000, description="Message text content")


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000, description="Natural language question for INTELL-I Search")
    history: Optional[List[ChatMessageHistoryItem]] = Field(default_factory=list, max_length=20, description="Recent conversation history for multi-turn context resolution")


class SourceInfo(BaseModel):
    type: str = Field(..., description="Type of C2 platform data source (e.g. alerts, cameras, incidents)")
    count: int = Field(..., description="Number of items referenced in context")


class AlertDetail(BaseModel):
    id: Optional[str] = None
    alert_name: Optional[str] = "Unnamed Alert"
    alert_type: Optional[str] = "Unknown"
    severity: Optional[str] = "MEDIUM"
    status: Optional[str] = "NEW"
    description: Optional[str] = None
    created_at: Optional[str] = "N/A"
    occurrence_count: Optional[int] = 1
    location: Optional[str] = None
    camera: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class AssetDetail(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = "Unnamed Asset"
    type: Optional[str] = "UNKNOWN"
    status: Optional[str] = "UNKNOWN"
    signal_source: Optional[str] = None
    frequency: Optional[float] = None
    ip_address: Optional[str] = None
    device_code: Optional[str] = None
    height_m: Optional[float] = None
    range_m: Optional[float] = None
    bearing_deg: Optional[float] = None
    fov_deg: Optional[float] = None
    location: Optional[str] = None
    created_at: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class GraphDataItem(BaseModel):
    label: str
    count: int
    color: Optional[str] = None


class GraphData(BaseModel):
    graph_type: str = Field(..., description="Type of graph: 'time', 'severity', 'status', 'camera'")
    title: str = Field(..., description="Title of the graph")
    total: int = Field(default=0, description="Total items represented in the graph")
    data: List[GraphDataItem] = Field(default_factory=list, description="Aggregated graph data points")


class ChatResponse(BaseModel):
    answer: str = Field(..., description="AI response based on C2 platform context")
    sources: List[SourceInfo] = Field(default_factory=list, description="Data sources utilized for generating the answer")
    error: Optional[str] = Field(default=None, description="Clean user-friendly error message if service is unavailable")
    total_count: Optional[int] = Field(default=0, description="Total matching records count in DB")
    total_alerts_count: Optional[int] = Field(default=0, description="Total matching alert records in DB")
    total_assets_count: Optional[int] = Field(default=0, description="Total matching asset/camera records in DB")
    alerts: List[AlertDetail] = Field(default_factory=list, description="Structured subset of matching alert records")
    assets: List[AssetDetail] = Field(default_factory=list, description="Structured subset of matching asset records")
    has_more: bool = Field(default=False, description="True if total_count > len(items)")
    query_type: Optional[str] = Field(default=None, description="Inferred query intent/category")
    is_map_only: Optional[bool] = Field(default=False, description="True if prompt explicitly requested map view only")
    is_graph_only: Optional[bool] = Field(default=False, description="True if prompt explicitly requested graph view only")
    graph_data: Optional[GraphData] = Field(default=None, description="Structured graph dataset for rendering charts")
    offset: Optional[int] = Field(default=0, description="Offset index of current paginated alert result set")

