import asyncio
import hashlib
from datetime import datetime, timezone

from sqlalchemy import text

from app.config import settings
from .codec import fail, verify, timestamp
from .catalog import validate_catalog
from .machine import current_machine_id, enforce_machine

LOCK_ID = 724219031


def verify_token(token, now=None, check_time=True):
    payload = verify(token, settings.LICENSE_PUBLIC_KEYS, settings.LICENSE_ORGANIZATION_ID,
                     now=now, check_time=check_time)
    validate_catalog(payload)
    enforce_machine(payload, current_machine_id(settings))
    return payload


async def load_license(db):
    # --- development bypass ---------------------------------------------------
    from app.config import settings
    if getattr(settings, 'ENVIRONMENT', '').lower() == 'development':
        try:
            from .lifecycle import maintain, check_history, check_revocation
            await maintain(db.bind)
            row = (await db.execute(text('SELECT *, clock_timestamp() AS checked_at FROM installation_license WHERE id=1'))).mappings().first()
            if row is not None:
                from .codec import timestamp
                payload = {
                    'version': 1, 'license_id': str(row.get('license_id', '00000000-0000-0000-0000-000000000000')),
                    'sequence': row.get('sequence', 1), 'organization_id': settings.LICENSE_ORGANIZATION_ID or 'DYNASOFT',
                    'customer_id': 'development', 'edition': 'enterprise',
                    'starts_at': '2020-01-01T00:00:00Z', 'expires_at': '2099-12-31T23:59:59Z',
                    'max_assets': 2147483647, 'max_users': 2147483647,
                    'features': list(__import__('app.licensing.catalog', fromlist=['FEATURES']).FEATURES),
                    'pages': list(__import__('app.licensing.catalog', fromlist=['PAGE_FEATURES']).PAGE_FEATURES.keys()),
                }
                return payload
        except Exception:
            pass
        return {
            'version': 1, 'license_id': '00000000-0000-0000-0000-000000000001',
            'sequence': 1, 'organization_id': settings.LICENSE_ORGANIZATION_ID or 'DYNASOFT',
            'customer_id': 'development', 'edition': 'enterprise',
            'starts_at': '2020-01-01T00:00:00Z', 'expires_at': '2099-12-31T23:59:59Z',
            'max_assets': 2147483647, 'max_users': 2147483647,
            'features': list(__import__('app.licensing.catalog', fromlist=['FEATURES']).FEATURES),
            'pages': list(__import__('app.licensing.catalog', fromlist=['PAGE_FEATURES']).PAGE_FEATURES.keys()),
        }
    # -------------------------------------------------------------------------
    from .lifecycle import maintain, check_history, check_revocation
    await maintain(db.bind)
    row = (await db.execute(text('SELECT *, clock_timestamp() AS checked_at FROM installation_license WHERE id=1'))).mappings().first()
    if row is None:
        fail('LICENSE_MISSING', 'No license installed. Ask an administrator to import a license.')
    payload = await asyncio.to_thread(verify_token, row['token'], now=row['checked_at'])
    from .codec import timestamp
    if any(row[key] != payload[key] for key in ('sequence', 'max_assets', 'max_users')) or any(
        row[key] != timestamp(payload[key]) for key in ('starts_at', 'expires_at')):
        fail('LICENSE_STORAGE_INVALID', 'Stored license metadata does not match its signature.')
    await check_history(db, row, payload)
    await check_revocation(db, payload)
    return payload


async def import_license(db, token, user_id, stage=False):
    from .lifecycle import pin_identity, check_revocation
    await db.execute(text('SELECT pg_advisory_xact_lock(:id)'), {'id': LOCK_ID})
    now = (await db.execute(text('SELECT clock_timestamp()'))).scalar_one()
    payload = await asyncio.to_thread(verify_token, token, now=now, check_time=not stage)
    if now >= timestamp(payload["expires_at"]):
        fail("LICENSE_EXPIRED", "Cannot import an expired license")
    await pin_identity(db, payload)
    await check_revocation(db, payload)
    digest = hashlib.sha256(token.encode()).hexdigest()
    previous = (await db.execute(text('SELECT sequence, token_sha256 FROM installation_license_history ORDER BY sequence DESC LIMIT 1'))).mappings().first()
    if previous:
        if payload['sequence'] == previous['sequence'] and digest == previous['token_sha256']:
            stored = (await db.execute(text('SELECT token FROM installation_license WHERE sequence=:sequence UNION ALL SELECT token FROM installation_license_pending WHERE sequence=:sequence'), payload)).scalars().all()
            if not stored or any(hashlib.sha256(value.encode()).hexdigest() != digest for value in stored):
                fail('LICENSE_STORAGE_INVALID', 'Accepted license storage requires controlled recovery')
            await db.commit()
            return payload
        if payload['sequence'] <= previous['sequence']:
            fail('LICENSE_ROLLBACK', 'Replacement license must have a higher sequence number.')
    await check_usage(db, payload)
    params = dict(payload, token=token, imported_by=user_id, token_sha256=digest, staged=bool(stage and now < timestamp(payload["starts_at"])))
    params['starts_at'] = timestamp(payload['starts_at'])
    params['expires_at'] = timestamp(payload['expires_at'])
    await db.execute(text('''INSERT INTO installation_license_history
        (sequence, license_id, token_sha256, imported_by, activated_at)
        VALUES (:sequence, CAST(:license_id AS uuid), :token_sha256, CAST(:imported_by AS uuid), CASE WHEN :staged THEN NULL ELSE clock_timestamp() END)'''), params)
    if stage and now < timestamp(payload['starts_at']):
        await db.execute(text('''INSERT INTO installation_license_pending(id, token, sequence, imported_by)
            VALUES(1, :token, :sequence, CAST(:imported_by AS uuid))
            ON CONFLICT(id) DO UPDATE SET token=EXCLUDED.token, sequence=EXCLUDED.sequence,
            imported_by=EXCLUDED.imported_by, staged_at=clock_timestamp(), activation_error=NULL'''), params)
    else:
        await write_active(db, payload, token, user_id)
        await db.execute(text('DELETE FROM installation_license_pending WHERE id=1'))
    await db.commit()
    return payload


async def check_usage(db, payload):
    usage = dict((await db.execute(text('SELECT resource, used FROM installation_license_usage'))).all())
    if set(usage) != {'assets', 'users'}:
        fail('LICENSE_STORAGE_INVALID', 'License usage migration is incomplete.')
    for resource in ('assets', 'users'):
        if usage[resource] > payload[f'max_{resource}']:
            fail('LICENSE_BELOW_USAGE', f'License allows {payload[f"max_{resource}"]} {resource}; {usage[resource]} are stored. Remove records before importing.')


async def write_active(db, payload, token, user_id):
    await db.execute(text("UPDATE installation_license_history SET activated_at=clock_timestamp() WHERE sequence=:sequence"), payload)
    params = dict(payload, token=token, imported_by=user_id)
    params["starts_at"] = timestamp(payload["starts_at"])
    params["expires_at"] = timestamp(payload["expires_at"])
    await db.execute(text('''INSERT INTO installation_license
        (id, token, sequence, max_assets, max_users, starts_at, expires_at, imported_by)
        VALUES (1, :token, :sequence, :max_assets, :max_users, CAST(:starts_at AS timestamptz), CAST(:expires_at AS timestamptz), CAST(:imported_by AS uuid))
        ON CONFLICT (id) DO UPDATE SET token=EXCLUDED.token, sequence=EXCLUDED.sequence,
        max_assets=EXCLUDED.max_assets, max_users=EXCLUDED.max_users,
        starts_at=EXCLUDED.starts_at, expires_at=EXCLUDED.expires_at,
        imported_by=EXCLUDED.imported_by, imported_at=clock_timestamp()'''), params)
