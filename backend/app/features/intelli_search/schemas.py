from typing import Any, Dict, List, Literal, Optional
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
    count: float = 0
    color: Optional[str] = None

    # Extra fields used by the richer chart families (range/dumbbell/bullet/
    # gantt/candlestick/OHLC/grouped-vs-stacked series). All optional and
    # ignored by chart types that only need label+count.
    value2: Optional[float] = None
    low: Optional[float] = None
    high: Optional[float] = None
    open: Optional[float] = None
    close: Optional[float] = None
    target: Optional[float] = None
    start: Optional[float] = None
    duration: Optional[float] = None
    group: Optional[str] = None
    values: Optional[List[float]] = None


class GraphData(BaseModel):
    graph_type: str = Field(..., description="Data dimension plotted: 'time', 'severity', 'status', 'camera'")
    chart_type: Optional[str] = Field(default=None, description="Canonical visual chart shape requested, e.g. 'donut', 'treemap', 'sankey'; None lets the client pick a sensible default")
    title: str = Field(..., description="Title of the graph")
    total: int = Field(default=0, description="Total items represented in the graph")
    data: List[GraphDataItem] = Field(default_factory=list, description="Aggregated graph data points — the primary shape used by most chart families")

    # Shapes needed by chart families that don't fit a flat label/count list.
    series: Optional[List[Dict[str, Any]]] = Field(default=None, description="Multi-series data: [{name, data: [{label, count}, ...]}] for grouped/stacked/ridgeline/small-multiples/radar-multi families")
    points: Optional[List[Dict[str, Any]]] = Field(default=None, description="Point data: [{x, y, z?, label?, color?}] for scatter/bubble/quadrant/parallel-coordinates families")
    nodes: Optional[List[Dict[str, Any]]] = Field(default=None, description="[{id, label, value}] for relational families (sankey/network/chord/arc/flowchart/venn)")
    links: Optional[List[Dict[str, Any]]] = Field(default=None, description="[{source, target, value}] for relational families")
    hierarchy: Optional[Dict[str, Any]] = Field(default=None, description="{name, value?, children: [...]} nested tree for treemap/sunburst/dendrogram/marimekko families")
    x_label: Optional[str] = Field(default=None, description="X-axis label for cartesian/scatter families")
    y_label: Optional[str] = Field(default=None, description="Y-axis label for cartesian/scatter families")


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

