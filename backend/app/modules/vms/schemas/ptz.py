"""
PTZ Control Schemas
===================
Pydantic models for Pan-Tilt-Zoom camera control.
"""

from typing import Optional
from pydantic import BaseModel, Field


class PTZCommand(BaseModel):
    """PTZ movement command."""
    action: str = Field(
        ..., 
        pattern="^(move|stop|absolute|home|preset)$",
        description="PTZ action type"
    )
    
    # Continuous movement (action=move)
    pan: float = Field(default=0, ge=-1.0, le=1.0, description="Pan speed/direction")
    tilt: float = Field(default=0, ge=-1.0, le=1.0, description="Tilt speed/direction")
    zoom: float = Field(default=0, ge=-1.0, le=1.0, description="Zoom speed/direction")
    
    # Absolute position (action=absolute)
    pan_position: Optional[float] = Field(default=None, description="Absolute pan position")
    tilt_position: Optional[float] = Field(default=None, description="Absolute tilt position")
    zoom_position: Optional[float] = Field(default=None, description="Absolute zoom position")
    
    # Preset (action=preset)
    preset_id: Optional[str] = Field(default=None, description="Preset ID to recall")
    preset_name: Optional[str] = Field(default=None, description="Preset name for saving")


class PTZPreset(BaseModel):
    """PTZ preset position."""
    id: str
    name: str
    camera_id: str
    pan_position: Optional[float] = None
    tilt_position: Optional[float] = None
    zoom_position: Optional[float] = None
    thumbnail_url: Optional[str] = None
    is_home: bool = False


class PTZPresetCreate(BaseModel):
    """Create a new PTZ preset."""
    name: str = Field(..., max_length=100)
    set_as_home: bool = False


class PTZStatus(BaseModel):
    """Current PTZ status."""
    camera_id: str
    is_moving: bool = False
    pan_position: Optional[float] = None
    tilt_position: Optional[float] = None
    zoom_position: Optional[float] = None
    current_preset: Optional[str] = None
    supports_absolute: bool = False
    supports_continuous: bool = True
    pan_range: Optional[tuple[float, float]] = None
    tilt_range: Optional[tuple[float, float]] = None
    zoom_range: Optional[tuple[float, float]] = None


class PTZCapabilities(BaseModel):
    """PTZ camera capabilities."""
    camera_id: str
    has_ptz: bool = False
    has_pan: bool = False
    has_tilt: bool = False
    has_zoom: bool = False
    has_focus: bool = False
    has_iris: bool = False
    has_presets: bool = False
    max_presets: int = 0
    has_patrol: bool = False
    has_auto_tracking: bool = False
    supports_continuous: bool = True
    supports_absolute: bool = False
    supports_relative: bool = False
