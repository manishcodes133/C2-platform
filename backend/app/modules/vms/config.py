# """
# VMS Module Runtime Configuration
# ================================
# Holds only what is genuinely runtime/global:
#     - The MediaMTX streaming-server settings (infrastructure component, not a
#       VMS provider).
#     - A plain dataclass shape (:class:`I2VProviderConfig`) the
#       :class:`VMSProviderFactory` populates from a ``VMSConfiguration`` row.

# VMS provider connection settings (i2V, Milestone, …) live in the database and
# are owned exclusively by :class:`VMSConfigurationService`. There is no env-var
# fallback and no module-level provider state.
# """

# from __future__ import annotations

# import logging
# import os
from dataclasses import dataclass, field
# from pathlib import Path

# logger = logging.getLogger(__name__)

# # ─── .env loading for MediaMTX only ───────────────────────────────────────────

# try:
#     from dotenv import load_dotenv

#     _backend_dir = Path(__file__).resolve().parent.parent.parent.parent  # backend/
#     _env_path = _backend_dir / ".env"
#     if _env_path.exists():
#         load_dotenv(_env_path)
# except ImportError:  # pragma: no cover - optional dependency
#     logger.debug("python-dotenv not installed; relying on process env")


# # ─── MediaMTX (streaming server) ──────────────────────────────────────────────


# @dataclass
# class MediaMTXConfig:
#     """Configuration for the MediaMTX streaming server.

#     MediaMTX is an infrastructure component owned by the deployment, not a
#     user-configurable VMS provider, so it is loaded once from environment.
#     """

#     api_url: str = field(default_factory=lambda: os.getenv("MEDIAMTX_API_URL", "http://localhost:9997"))
#     webrtc_url: str = field(default_factory=lambda: os.getenv("MEDIAMTX_WEBRTC_URL", "http://localhost:8889"))
#     hls_url: str = field(default_factory=lambda: os.getenv("MEDIAMTX_HLS_URL", "http://localhost:8888"))

#     read_user: str = field(default_factory=lambda: os.getenv("MEDIAMTX_READ_USER", ""))
#     read_pass: str = field(default_factory=lambda: os.getenv("MEDIAMTX_READ_PASS", ""))
#     publish_user: str = field(default_factory=lambda: os.getenv("MEDIAMTX_PUBLISH_USER", ""))
#     publish_pass: str = field(default_factory=lambda: os.getenv("MEDIAMTX_PUBLISH_PASS", ""))

#     enabled: bool = field(default_factory=lambda: os.getenv("MEDIAMTX_ENABLED", "true").lower() == "true")
#     auto_register: bool = field(default_factory=lambda: os.getenv("MEDIAMTX_AUTO_REGISTER", "true").lower() == "true")

#     def get_webrtc_stream_url(self, path: str) -> str:
#         return f"{self.webrtc_url}/{path}"

#     def get_hls_stream_url(self, path: str) -> str:
#         return f"{self.hls_url}/{path}/index.m3u8"


# _MEDIAMTX: MediaMTXConfig | None = None


# def get_mediamtx_config() -> MediaMTXConfig:
#     """Return the process-wide :class:`MediaMTXConfig` (created on first call)."""
#     global _MEDIAMTX
#     if _MEDIAMTX is None:
#         _MEDIAMTX = MediaMTXConfig()
#         logger.info(
#             "MediaMTX configured: api=%s webrtc=%s hls=%s enabled=%s",
#             _MEDIAMTX.api_url,
#             _MEDIAMTX.webrtc_url,
#             _MEDIAMTX.hls_url,
#             _MEDIAMTX.enabled,
#         )
#     return _MEDIAMTX


# # ─── Provider connection shapes ───────────────────────────────────────────────
# # These dataclasses are *populated by the factory from a DB row*. They are NEVER
# # loaded from env, and they hold the credentials/URLs needed by an adapter.


@dataclass
class I2VProviderConfig:
    """Plain connection settings for :class:`I2VProvider` / :class:`I2VClient`.

    Populated by :class:`VMSProviderFactory` from a ``VMSConfiguration`` row.
    """

    http_url: str = ""
    https_url: str = ""
    rtsp_host: str = ""
    rtsp_port: int = 554
    username: str = ""
    password: str = ""
    verify_ssl: bool = True
    timeout: int = 30
    rest_base: str = "/RestService/server"

    @property
    def base_url(self) -> str:
        """Prefer HTTPS when configured, fall back to HTTP."""
        return self.https_url or self.http_url

    def get_rtsp_url(self, camera_id: str) -> str:
        return f"rtsp://{self.rtsp_host}:{self.rtsp_port}/{camera_id}"


__all__ = [
    "MediaMTXConfig",
    "get_mediamtx_config",
    "I2VProviderConfig",
]


"""
VMS Configuration
=================
Configuration settings for the Video Management System module.
Supports i2V, MediaMTX, and future Milestone integration.
"""

import os
import logging
from dataclasses import dataclass, field
from typing import Optional
from functools import lru_cache
from pathlib import Path

# =============================================================================
# CRITICAL: Load .env file BEFORE any os.getenv() calls
# Python's os.getenv() does NOT automatically read .env files!
# =============================================================================
try:
    from dotenv import load_dotenv
    
    # Find .env file relative to backend folder
    # This file is at: backend/app/modules/vms/config.py
    # .env is at: backend/.env
    config_dir = Path(__file__).resolve().parent  # backend/app/modules/vms
    backend_dir = config_dir.parent.parent.parent  # backend
    env_path = backend_dir / ".env"
    
    if env_path.exists():
        load_dotenv(env_path)
        logging.getLogger(__name__).info(f"[VMS Config] Loaded .env from: {env_path}")
    else:
        logging.getLogger(__name__).warning(f"[VMS Config] .env not found at: {env_path}")
except ImportError:
    logging.getLogger(__name__).warning("[VMS Config] python-dotenv not installed, using system env vars only")

logger = logging.getLogger(__name__)


@dataclass
class I2VConfig:
    """i2V VMS connection configuration."""
    
    # Server URLs
    http_url: str = field(default_factory=lambda: os.getenv("I2V_HTTP_URL", "http://203.190.139.10:8800"))
    https_url: str = field(default_factory=lambda: os.getenv("I2V_HTTPS_URL", "https://203.190.139.10:9090"))
    rtsp_host: str = field(default_factory=lambda: os.getenv("I2V_RTSP_HOST", "203.190.139.10"))
    rtsp_port: int = field(default_factory=lambda: int(os.getenv("I2V_RTSP_PORT", "8801")))
    
    # Authentication
    username: str = field(default_factory=lambda: os.getenv("I2V_USERNAME", "admin"))
    password: str = field(default_factory=lambda: os.getenv("I2V_PASSWORD", ""))
    
    # Connection settings
    verify_ssl: bool = field(default_factory=lambda: os.getenv("I2V_VERIFY_SSL", "false").lower() == "true")
    timeout: int = field(default_factory=lambda: int(os.getenv("I2V_TIMEOUT", "30")))
    
    # API paths
    rest_base: str = "/RestService/server"
    
    @property
    def base_url(self) -> str:
        """Get preferred base URL (HTTPS if available)."""
        return self.https_url or self.http_url
    
    def get_rtsp_url(self, camera_id: str) -> str:
        """Build RTSP URL for a camera."""
        return f"rtsp://{self.rtsp_host}:{self.rtsp_port}/{camera_id}"


@dataclass
class MediaMTXConfig:
    """MediaMTX streaming server configuration."""
    
    # API
    api_url: str = field(default_factory=lambda: os.getenv("MEDIAMTX_API_URL", "http://localhost:9997"))
    
    # WebRTC
    webrtc_url: str = field(default_factory=lambda: os.getenv("MEDIAMTX_WEBRTC_URL", "http://localhost:8889"))
    
    # HLS (fallback)
    hls_url: str = field(default_factory=lambda: os.getenv("MEDIAMTX_HLS_URL", "http://localhost:8888"))
    
    # Authentication
    read_user: str = field(default_factory=lambda: os.getenv("MEDIAMTX_READ_USER", ""))
    read_pass: str = field(default_factory=lambda: os.getenv("MEDIAMTX_READ_PASS", ""))
    publish_user: str = field(default_factory=lambda: os.getenv("MEDIAMTX_PUBLISH_USER", ""))
    publish_pass: str = field(default_factory=lambda: os.getenv("MEDIAMTX_PUBLISH_PASS", ""))
    
    # Settings
    enabled: bool = field(default_factory=lambda: os.getenv("MEDIAMTX_ENABLED", "true").lower() == "true")
    auto_register: bool = field(default_factory=lambda: os.getenv("MEDIAMTX_AUTO_REGISTER", "true").lower() == "true")
    
    def get_webrtc_stream_url(self, path: str) -> str:
        """Get WebRTC stream URL for a path."""
        print("*********************", path)
        return f"{self.webrtc_url}/{path}"
    
    def get_hls_stream_url(self, path: str) -> str:
        """Get HLS stream URL for a path."""
        return f"{self.hls_url}/{path}/index.m3u8"


@dataclass
class MilestoneConfig:
    """Milestone XProtect configuration (future)."""
    
    host: str = field(default_factory=lambda: os.getenv("MILESTONE_HOST", ""))
    port: int = field(default_factory=lambda: int(os.getenv("MILESTONE_PORT", "443")))
    username: str = field(default_factory=lambda: os.getenv("MILESTONE_USERNAME", ""))
    password: str = field(default_factory=lambda: os.getenv("MILESTONE_PASSWORD", ""))
    secure: bool = field(default_factory=lambda: os.getenv("MILESTONE_SECURE", "true").lower() == "true")


@dataclass
class VMSConfig:
    """Main VMS configuration."""
    
    # Provider selection
    provider: str = field(default_factory=lambda: os.getenv("VMS_PROVIDER", "mock").lower())
    
    # Provider configs
    i2v: I2VConfig = field(default_factory=I2VConfig)
    mediamtx: MediaMTXConfig = field(default_factory=MediaMTXConfig)
    milestone: MilestoneConfig = field(default_factory=MilestoneConfig)
    
    # Sync settings
    sync_interval_seconds: int = field(default_factory=lambda: int(os.getenv("VMS_SYNC_INTERVAL", "300")))
    auto_sync_on_startup: bool = field(default_factory=lambda: os.getenv("VMS_AUTO_SYNC", "true").lower() == "true")
    
    # Stream settings
    default_stream_quality: str = field(default_factory=lambda: os.getenv("VMS_DEFAULT_QUALITY", "high"))
    stream_timeout_seconds: int = field(default_factory=lambda: int(os.getenv("VMS_STREAM_TIMEOUT", "30")))
    
    # Event polling
    event_poll_interval_seconds: int = field(default_factory=lambda: int(os.getenv("VMS_EVENT_POLL_INTERVAL", "5")))


@lru_cache()
def get_vms_config() -> VMSConfig:
    """Get cached VMS configuration instance."""
    config = VMSConfig()
    
    logger.info("═══════════════════════════════════════════════════════════════")
    logger.info("  VMS CONFIGURATION LOADED")
    logger.info("═══════════════════════════════════════════════════════════════")
    logger.info(f"  VMS_PROVIDER env var: {os.getenv('VMS_PROVIDER', '<NOT SET>')}")
    logger.info(f"  Resolved provider: {config.provider}")
    logger.info(f"  i2V HTTPS URL: {config.i2v.https_url}")
    logger.info(f"  i2V HTTP URL: {config.i2v.http_url}")
    logger.info(f"  i2V RTSP: {config.i2v.rtsp_host}:{config.i2v.rtsp_port}")
    logger.info(f"  i2V Username: {config.i2v.username}")
    logger.info(f"  i2V SSL Verify: {config.i2v.verify_ssl}")
    logger.info(f"  MediaMTX API: {config.mediamtx.api_url}")
    logger.info(f"  MediaMTX WebRTC: {config.mediamtx.webrtc_url}")
    logger.info(f"  MediaMTX Enabled: {config.mediamtx.enabled}")
    logger.info("═══════════════════════════════════════════════════════════════")
    

    print("^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^", config)
    return config


def clear_vms_config_cache() -> None:
    """
    Clear the VMS config cache.
    
    Call this when configuration needs to be reloaded (e.g., after .env changes).
    """
    get_vms_config.cache_clear()
    logger.info("[VMS Config] Cache cleared - will reload on next access")


# Convenience accessors
def get_i2v_config() -> I2VConfig:
    """Get i2V configuration."""
    return get_vms_config().i2v


def get_mediamtx_config() -> MediaMTXConfig:
    """Get MediaMTX configuration."""
    return get_vms_config().mediamtx


def validate_i2v_config() -> dict:
    """
    Validate i2V configuration and return status.
    
    Returns:
        Dict with validation results
    """
    config = get_vms_config()
    errors = []
    warnings = []
    
    if config.provider != "i2v":
        warnings.append(f"VMS_PROVIDER is '{config.provider}', not 'i2v'")
    
    if not config.i2v.https_url and not config.i2v.http_url:
        errors.append("No i2V URL configured (I2V_HTTPS_URL or I2V_HTTP_URL)")
    
    if not config.i2v.username:
        warnings.append("I2V_USERNAME not set, using default 'admin'")
    
    if not config.i2v.password:
        warnings.append("I2V_PASSWORD not set (may be required)")
    
    return {
        "valid": len(errors) == 0,
        "provider": config.provider,
        "i2v_url": config.i2v.base_url,
        "errors": errors,
        "warnings": warnings,
    }
