"""
I2V HTTP Client
===============
Low-level HTTP client for i2V VMS REST API communication.

The client is **always** instantiated with an explicit
:class:`I2VProviderConfig` — there is no env-var fallback and no module-level
singleton. The :class:`I2VProvider` owns the client's lifecycle.
"""

import logging
import ssl
from typing import Any, Optional

import httpx

from ..config import I2VProviderConfig

logger = logging.getLogger(__name__)


class I2VClientError(Exception):
    """Base exception for i2V client errors."""
    pass


class I2VConnectionError(I2VClientError):
    """Connection error to i2V server."""
    pass


class I2VAuthError(I2VClientError):
    """Authentication error with i2V server."""
    pass


class I2VAPIError(I2VClientError):
    """API error from i2V server."""
    
    def __init__(self, message: str, status_code: int = 0, response: Any = None):
        super().__init__(message)
        self.status_code = status_code
        self.response = response


class I2VClient:
    """HTTP client for i2V VMS REST API.

    Always built from a fully-populated :class:`I2VProviderConfig`.
    """

    def __init__(self, config: I2VProviderConfig):
        if config is None:
            raise ValueError("I2VClient requires an explicit I2VProviderConfig")
        self.config = config
        self._client: Optional[httpx.AsyncClient] = None
    
    async def _get_client(self) -> httpx.AsyncClient:
        """Get or create HTTP client with proper SSL configuration."""
        if self._client is None or self._client.is_closed:
            # Create SSL context that ignores certificate verification if configured
            ssl_context = None
            if not self.config.verify_ssl:
                ssl_context = ssl.create_default_context()
                ssl_context.check_hostname = False
                ssl_context.verify_mode = ssl.CERT_NONE
            
            self._client = httpx.AsyncClient(
                base_url=self.config.base_url,
                timeout=httpx.Timeout(self.config.timeout),
                verify=ssl_context if ssl_context else self.config.verify_ssl,
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
            )
            logger.info(f"i2V client initialized: {self.config.base_url}")
        
        return self._client
    
    async def close(self) -> None:
        """Close the HTTP client."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None
            logger.info("i2V client closed")
    
    async def get(
        self,
        endpoint: str,
        params: Optional[dict] = None,
        **kwargs,
    ) -> Any:
        """
        Make GET request to i2V API.
        
        Args:
            endpoint: API endpoint path (e.g., "/RestService/server/GetAllCameras")
            params: Query parameters
            **kwargs: Additional request parameters
            
        Returns:
            JSON response data
            
        Raises:
            I2VConnectionError: Connection failed
            I2VAPIError: API returned error
        """
        client = await self._get_client()
        
        try:
            # Build the request first so we can log the FULL URL with query string
            request = client.build_request("GET", endpoint, params=params)
            logger.info(
                "[I2V_CLIENT] >>> FULL REQUEST URL: %s", str(request.url)
            )

            response = await client.send(request, **kwargs)

            logger.info(
                "[I2V_CLIENT] <<< Response: status=%d, content_type=%s, body=%s",
                response.status_code,
                response.headers.get("content-type", "unknown"),
                response.text[:1000] if response.text else "<empty>",
            )

            result = self._handle_response(response)
            logger.info(
                "[I2V_CLIENT] Parsed result: type=%s, value=%r",
                type(result).__name__,
                result if not isinstance(result, list) or len(result) < 10 else f"<list len={len(result)}>",
            )
            return result
            
        except httpx.ConnectError as e:
            logger.error(f"[I2V_CLIENT] Connection error: {e}")
            raise I2VConnectionError(f"Failed to connect to i2V server: {e}") from e
        except httpx.TimeoutException as e:
            logger.error(f"[I2V_CLIENT] Timeout: {e}")
            raise I2VConnectionError(f"i2V request timeout: {e}") from e
    
    async def post(
        self,
        endpoint: str,
        data: Optional[dict] = None,
        params: Optional[dict] = None,
        **kwargs,
    ) -> Any:
        """
        Make POST request to i2V API.
        
        Args:
            endpoint: API endpoint path
            data: JSON body data
            params: Query parameters
            **kwargs: Additional request parameters
            
        Returns:
            JSON response data
        """
        client = await self._get_client()
        
        try:
            logger.debug(f"i2V POST: {endpoint} data={data} params={params}")
            response = await client.post(endpoint, json=data, params=params, **kwargs)
            return self._handle_response(response)
            
        except httpx.ConnectError as e:
            logger.error(f"i2V connection error: {e}")
            raise I2VConnectionError(f"Failed to connect to i2V server: {e}") from e
        except httpx.TimeoutException as e:
            logger.error(f"i2V timeout: {e}")
            raise I2VConnectionError(f"i2V request timeout: {e}") from e
    
    async def get_raw(
        self,
        endpoint: str,
        params: Optional[dict] = None,
        **kwargs,
    ) -> bytes:
        """
        Make GET request and return raw bytes (for images/snapshots).
        
        Args:
            endpoint: API endpoint path
            params: Query parameters
            
        Returns:
            Raw response bytes
        """
        client = await self._get_client()
        
        try:
            # Build request for full URL logging
            request = client.build_request("GET", endpoint, params=params)
            logger.info(
                "[I2V_CLIENT] >>> RAW REQUEST: %s", str(request.url)
            )

            response = await client.send(request, **kwargs)

            logger.info(
                "[I2V_CLIENT] <<< RAW Response: status=%d, content_type=%s, body_len=%d, body_preview=%s",
                response.status_code,
                response.headers.get("content-type", "unknown"),
                len(response.content),
                response.text[:500] if response.status_code >= 400 else f"<{len(response.content)} bytes>",
            )
            
            if response.status_code != 200:
                raise I2VAPIError(
                    f"i2V API error: {response.status_code} - {response.text[:300]}",
                    status_code=response.status_code,
                    response=response.text,
                )
            
            return response.content
            
        except httpx.ConnectError as e:
            logger.error(f"i2V connection error: {e}")
            raise I2VConnectionError(f"Failed to connect to i2V server: {e}") from e
    
    def _handle_response(self, response: httpx.Response) -> Any:
        """
        Handle API response.
        
        Args:
            response: HTTP response
            
        Returns:
            Parsed JSON data
            
        Raises:
            I2VAuthError: Authentication failed
            I2VAPIError: API returned error
        """
        if response.status_code == 401:
            raise I2VAuthError("i2V authentication failed")
        
        if response.status_code == 403:
            raise I2VAuthError("i2V access forbidden")
        
        if response.status_code >= 400:
            error_text = response.text[:500] if response.text else "Unknown error"
            raise I2VAPIError(
                f"i2V API error: {response.status_code} - {error_text}",
                status_code=response.status_code,
                response=response.text,
            )
        
        # Try to parse JSON
        try:
            data = response.json()
            logger.debug(f"i2V response: {type(data).__name__} (len={len(data) if isinstance(data, list) else 'N/A'})")
            return data
        except Exception:
            # Return text if not JSON
            return response.text
    
    # ─── Convenience Methods ──────────────────────────────────────────────────
    
    def build_rtsp_url(self, camera_id: str, stream_type: int = 0) -> str:
        """
        Build RTSP URL for a camera.
        
        Args:
            camera_id: i2V camera ResourceId
            stream_type: Stream type (0=Live RTSP TCP, 1=Live RTSP, etc.)
            
        Returns:
            RTSP URL string
        """
        # Default RTSP TCP format
        return f"rtsp://{self.config.rtsp_host}:{self.config.rtsp_port}/{camera_id}"
    
    async def health_check(self) -> bool:
        """
        Check if i2V server is reachable.
        
        Returns:
            True if server responds, False otherwise
        """
        try:
            # Try to get cameras as health check
            await self.get(f"{self.config.rest_base}/GetAllCameras")
            return True
        except Exception as e:
            logger.warning(f"i2V health check failed: {e}")
            return False
