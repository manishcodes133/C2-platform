"""
Encryption Utilities
====================
Symmetric encryption for storing secrets that need to be decrypted later.

Unlike password hashing (bcrypt), this allows recovery of the original value.
Used for storing credentials that need to be sent to external APIs.

Key resolution order:
    1. ``VMS_ENCRYPTION_KEY`` env var. May be either:
       - a 44-char urlsafe-base64 Fernet key (preferred), or
       - any other string, in which case it is treated as a passphrase and
         expanded with PBKDF2-HMAC-SHA256 (fixed salt) to a 32-byte key.
    2. ``settings.SECRET_KEY`` (legacy fallback, also PBKDF2-expanded).

Keys are NEVER generated automatically. If neither source is configured the
module raises on first use so misconfiguration fails loudly.
"""

import base64
import logging
import os
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from app.config import settings

logger = logging.getLogger(__name__)

# Derive a Fernet-compatible key from the configured secret material
_ENCRYPTION_KEY: bytes | None = None

# Fernet keys are 32 bytes base64-encoded => 44 chars including padding
_FERNET_KEY_LEN = 44
# Stable salt for passphrase-based key derivation. Changing this invalidates
# every existing ciphertext, so it is fixed by design.
_PBKDF2_SALT = b"c2platform_vms_config_salt_v1"


def _derive_from_passphrase(passphrase: str) -> bytes:
    """Stretch an arbitrary passphrase into a 32-byte urlsafe-base64 Fernet key."""
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=_PBKDF2_SALT,
        iterations=100_000,
    )
    return base64.urlsafe_b64encode(kdf.derive(passphrase.encode("utf-8")))


def _looks_like_fernet_key(value: str) -> bool:
    """Return True if value is shaped like a urlsafe-base64 Fernet key."""
    if len(value) != _FERNET_KEY_LEN:
        return False
    try:
        decoded = base64.urlsafe_b64decode(value.encode("utf-8"))
    except Exception:
        return False
    return len(decoded) == 32


def _get_encryption_key() -> bytes:
    """
    Resolve the Fernet encryption key.

    Prefers VMS_ENCRYPTION_KEY; falls back to settings.SECRET_KEY.
    Never generates a key automatically.
    """
    global _ENCRYPTION_KEY

    if _ENCRYPTION_KEY is not None:
        return _ENCRYPTION_KEY

    env_key = os.getenv("VMS_ENCRYPTION_KEY", "").strip()
    if env_key:
        if _looks_like_fernet_key(env_key):
            _ENCRYPTION_KEY = env_key.encode("utf-8")
        else:
            _ENCRYPTION_KEY = _derive_from_passphrase(env_key)
        return _ENCRYPTION_KEY

    secret = getattr(settings, "SECRET_KEY", None)
    if not secret:
        raise RuntimeError(
            "No encryption key configured. Set VMS_ENCRYPTION_KEY (44-char Fernet key "
            "or passphrase) or SECRET_KEY in the application environment."
        )

    _ENCRYPTION_KEY = _derive_from_passphrase(secret)
    return _ENCRYPTION_KEY


def encrypt_password(plaintext: str) -> str:
    """
    Encrypt a password for storage.
    
    Args:
        plaintext: The password to encrypt
        
    Returns:
        Base64-encoded encrypted string
    """
    if not plaintext:
        return ""
    
    key = _get_encryption_key()
    fernet = Fernet(key)
    
    encrypted = fernet.encrypt(plaintext.encode("utf-8"))
    return base64.urlsafe_b64encode(encrypted).decode("utf-8")


def decrypt_password(encrypted: str) -> str:
    """
    Decrypt a stored password.
    
    Args:
        encrypted: Base64-encoded encrypted string
        
    Returns:
        Original plaintext password
        
    Raises:
        ValueError: If decryption fails
    """
    if not encrypted:
        return ""
    
    try:
        key = _get_encryption_key()
        fernet = Fernet(key)
        
        encrypted_bytes = base64.urlsafe_b64decode(encrypted.encode("utf-8"))
        decrypted = fernet.decrypt(encrypted_bytes)
        return decrypted.decode("utf-8")
        
    except InvalidToken as e:
        logger.error("Failed to decrypt password: invalid token")
        raise ValueError("Invalid encrypted password") from e
    except Exception as e:
        logger.error(f"Failed to decrypt password: {e}")
        raise ValueError(f"Decryption failed: {str(e)}") from e


def is_encrypted(value: str) -> bool:
    """
    Check if a value appears to be encrypted (vs plaintext or bcrypt hash).
    
    Encrypted values are base64-encoded Fernet tokens.
    """
    if not value:
        return False
    
    # Bcrypt hashes start with $2b$ or $2a$
    if value.startswith("$2"):
        return False
    
    # Try to decode as base64
    try:
        decoded = base64.urlsafe_b64decode(value.encode("utf-8"))
        # Fernet tokens are at least 73 bytes (version + timestamp + IV + data + HMAC)
        return len(decoded) >= 73
    except Exception:
        return False
