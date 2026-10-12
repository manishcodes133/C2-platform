"""Validation and serialization for administrator-managed directory links."""
import secrets

from fastapi import HTTPException
from app.core.auth_configuration import auth_settings as settings
from app.core.directory_auth import directory_dn
from app.core.security import hash_password
from app.schemas import UserRead


def user_read(user):
    result = UserRead.model_validate(user)
    result.sso_methods = [name for name, links in (
        ('entra', settings.ENTRA_USER_OBJECT_IDS), ('windows', settings.WINDOWS_USER_PRINCIPALS))
        if str(user.id) in links]
    dn = directory_dn(user, settings)
    result.auth_provider = 'ldap' if dn is not None else 'local'
    result.directory_dn = dn
    if str(user.id) in settings.LDAP_USER_DNS:
        result.auth_managed_by = 'deployment'
    return result


def normalize_dn(value):
    from ldap3.utils.dn import parse_dn
    dn = (value or '').strip()
    if not dn or len(dn) > 2048 or '\x00' in dn:
        raise HTTPException(400, 'A valid directory distinguished name is required')
    try:
        parse_dn(dn)
    except Exception:
        raise HTTPException(400, 'Enter a full directory name, such as CN=Alice,OU=People,DC=example,DC=com') from None
    return dn


def local_password_hash(password):
    if not password or len(password) < 12 or len(password.encode('utf-8')) > 72:
        raise HTTPException(400, 'Local passwords must have at least 12 characters and at most 72 UTF-8 bytes')
    return hash_password(password)


def apply_authentication(user, data, *, creating=False, actor_id=None):
    requested = getattr(data, 'auth_provider', None)
    if not creating and requested is None:
        if getattr(data, 'directory_dn', None) is not None or getattr(data, 'new_local_password', None):
            raise HTTPException(400, 'Select a sign-in method to change account authentication')
        return
    requested = requested or 'local'
    legacy = settings.LDAP_USER_DNS.get(str(user.id))
    if legacy is not None:
        if requested != 'ldap' or (data.directory_dn or '').strip() != legacy:
            raise HTTPException(409, 'This directory link is managed by deployment configuration')
        return
    old_provider = getattr(user, 'auth_provider', None) or 'local'
    dn = normalize_dn(data.directory_dn) if requested == 'ldap' else None
    if requested == 'local' and getattr(data, 'directory_dn', None):
        raise HTTPException(400, 'Local users cannot have a directory account link')
    changed = requested != old_provider or dn != getattr(user, 'directory_dn', None)
    if not creating and changed and str(user.id) == str(actor_id):
        raise HTTPException(400, 'Another administrator must change your sign-in method')
    if requested == 'ldap':
        if getattr(data, 'password', None) or getattr(data, 'new_local_password', None):
            raise HTTPException(400, 'Do not enter a directory password when managing users')
        if any(dn.casefold() == configured.casefold() for configured in settings.LDAP_USER_DNS.values()):
            raise HTTPException(409, 'Directory account is already linked by deployment configuration')
        if creating or changed:
            # Retire old local credentials and invalidate sessions on relinking.
            user.hashed_password = hash_password(secrets.token_urlsafe(32))
    elif creating:
        user.hashed_password = local_password_hash(data.password)
    elif old_provider == 'ldap':
        user.hashed_password = local_password_hash(data.new_local_password)
    elif getattr(data, 'new_local_password', None):
        raise HTTPException(400, 'Use the password recovery flow for an existing local account')
    user.auth_provider = requested
    user.directory_dn = dn
