"""
VMS Provider Factory
====================
Pure factory for creating VMS provider instances from a configuration row.

Responsibility (single):
    Given a fully materialised ``VMSConfiguration`` ORM object, return a
    correctly initialised :class:`VMSProvider`.

Non-responsibilities (kept out by design):
    - Loading configuration from the database.
    - Choosing which configuration is the default.
    - Reading environment variables.

Database lookup is the job of :class:`app.modules.vms.services.vms_service.VMSService`;
this factory stays a thin, side-effect-free function so adding a new provider
(e.g. ``MilestoneAdapter``) requires no changes here beyond an ``elif`` branch.
"""
from __future__ import annotations
import logging
from typing import Optional

from app.core.encryption import decrypt_password

from .provider import VMSProvider
from .i2v_provider import I2VProvider
from .milestone_provider import MilestoneProvider
from ..config import I2VProviderConfig

logger = logging.getLogger(__name__)

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models import VMSConfiguration


class VMSProviderError(Exception):
    """Raised when a provider cannot be constructed for a given configuration."""


class VMSProviderFactory:
    """Stateless factory that maps a configuration row to a provider instance.

    Instances are cached by ``config.id`` so that long-lived HTTP clients in
    each provider (e.g. ``I2VClient``) are reused across requests. The cache is
    invalidated explicitly via :meth:`reset` whenever a configuration is
    created, updated, or set as default.
    """

    _instances: dict[str, VMSProvider] = {}

    # ─── Public API ───────────────────────────────────────────────────────────

    @classmethod
    def create(cls, config: "VMSConfiguration") -> VMSProvider:
        """Build a fresh provider instance for ``config`` without touching the cache.

        Useful for one-shot operations like connection testing where the caller
        wants an isolated provider that will not leak into the shared cache.
        """
        return cls._build(config)

    @classmethod
    def get_or_create(cls, config: "VMSConfiguration") -> VMSProvider:
        """Return a cached provider or build and cache a new one."""
        if not config.is_enabled:
            raise VMSProviderError(
                f"VMS configuration is disabled: {config.name}"
            )

        config_id = str(config.id)
        cached = cls._instances.get(config_id)
        if cached is not None:
            return cached

        provider = cls._build(config)
        cls._instances[config_id] = provider
        logger.info(
            "Cached VMS provider: name=%s provider=%s",
            config.name, config.provider,
        )
        return provider

    @classmethod
    def reset(cls, config_id: Optional[str] = None) -> None:
        """Invalidate one or all cached providers."""
        if config_id:
            cls._instances.pop(config_id, None)
            logger.info("Reset VMS provider cache: %s", config_id)
        else:
            cls._instances.clear()
            logger.info("Reset all VMS provider caches")

    @classmethod
    def invalidate(cls, config_id: Optional[str] = None) -> None:
        """Alias for reset."""
        cls.reset(config_id)

    @classmethod
    def get_cached_provider_ids(cls) -> list[str]:
        """Return the list of cached provider keys (configuration UUIDs)."""
        return list(cls._instances.keys())

    # ─── Builders ─────────────────────────────────────────────────────────────

    @classmethod
    def _build(cls, config: "VMSConfiguration") -> VMSProvider:
        """Dispatch to the concrete provider constructor by provider type."""
        provider_type = (config.provider or "").strip().lower()
        if not provider_type:
            raise VMSProviderError("Configuration has no provider type")

        builder = cls._BUILDERS.get(provider_type)
        if builder is None:
            raise VMSProviderError(f"Unsupported VMS provider: {provider_type}")

        try:
            return builder(config)
        except VMSProviderError:
            raise
        except Exception as exc:  # noqa: BLE001 - re-raised as VMSProviderError
            raise VMSProviderError(
                f"Failed to create {provider_type} provider: {exc}"
            ) from exc

    @staticmethod
    def _decrypted_password(config: VMSConfiguration) -> str:
        """Return the plaintext password for ``config``, or '' if none is stored."""
        if not config.encrypted_password:
            return ""
        return decrypt_password(config.encrypted_password)

    @classmethod
    def _build_i2v(cls, config: VMSConfiguration) -> I2VProvider:
        """Construct an :class:`I2VProvider` from a configuration row."""
        primary_url = f"{config.protocol}://{config.host}:{config.api_port}"
        i2v_config = I2VProviderConfig(
            http_url=primary_url if config.protocol == "http" else f"http://{config.host}:{config.api_port}",
            https_url=primary_url if config.protocol == "https" else "",
            rtsp_host=config.host,
            rtsp_port=config.stream_port or 554,
            username=config.username or "",
            password=cls._decrypted_password(config),
            verify_ssl=False,  # SSL verification option removed from admin UI; stored ssl_verify is ignored
            timeout=config.connection_timeout or 30,
            rest_base=config.base_path or "/RestService/server",
        )
        return I2VProvider(config=i2v_config)

    @classmethod
    def _build_milestone(cls, config: VMSConfiguration) -> MilestoneProvider:
        """Construct a :class:`MilestoneProvider` from a configuration row."""
        # Retrieve client_id from the config row if the column exists;
        # fall back to the Milestone default "GrantValidatorClient".
        client_id = getattr(config, "client_id", None) or "GrantValidatorClient"

        return MilestoneProvider(
            host=f"{config.protocol}://{config.host}:{config.api_port}",
            username=config.username or "",
            password=cls._decrypted_password(config),
            api_version=config.api_version or "v1",
            client_id=client_id,
            verify_ssl=False,  # SSL verification option removed from admin UI; stored ssl_verify is ignored
            timeout=config.connection_timeout or 30,
            retry_count=config.retry_count or 3,
            retry_delay=config.retry_delay or 1,
        )


# Registry of provider builders. Adding a new provider is a one-line change
# here plus an adapter class; routers and services stay untouched.
VMSProviderFactory._BUILDERS = {  # type: ignore[attr-defined]
    "i2v":       VMSProviderFactory._build_i2v,
    "milestone": VMSProviderFactory._build_milestone,
    # Genetec wire-compatibly uses the Milestone adapter today.
    "genetec":   VMSProviderFactory._build_milestone,
}


__all__ = [
    "VMSProviderFactory",
    "VMSProviderError",
]
