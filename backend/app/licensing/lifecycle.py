"""Durable lifecycle helpers. All modifications serialize with quota/import locks."""
import asyncio
import hashlib
from datetime import timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from .codec import fail, timestamp, LicenseError
from .machine import current_machine_id
from . import revocation


async def check_revocation(db, payload):
    row = (await db.execute(text('SELECT token FROM installation_license_revocations WHERE license_id=CAST(:id AS uuid)'),
                            {'id': payload['license_id']})).first()
    if row:
        signed = revocation.verify(row.token, settings.LICENSE_PUBLIC_KEYS,
                                   settings.LICENSE_ORGANIZATION_ID, payload['machine_id'])
        if signed['license_id'] != payload['license_id'] or signed['customer_id'] != payload['customer_id']:
            fail('LICENSE_STORAGE_INVALID', 'Revocation identity mismatch')
        fail('LICENSE_REVOKED', 'License revoked by provider; import a replacement')


async def pin_identity(db, payload):
    state = (await db.execute(text('SELECT customer_id, machine_id FROM installation_license_state WHERE id=1'))).mappings().first()
    if not state:
        # Bind upgraded installations to their already-installed signed identity.
        from .service import verify_token
        current=(await db.execute(text('SELECT token FROM installation_license WHERE id=1'))).first()
        if current:
            existing=await asyncio.to_thread(verify_token,current.token,check_time=False)
            state={'customer_id':existing['customer_id'],'machine_id':existing['machine_id']}
    if state and (state['customer_id'] != payload['customer_id'] or state['machine_id'] != payload['machine_id']):
        fail('LICENSE_INSTALLATION_MISMATCH', 'Replacement belongs to another installation; provider transfer required')
    await db.execute(text('''INSERT INTO installation_license_state(id, customer_id, machine_id, last_observed_at)
        VALUES (1, :customer_id, :machine_id, clock_timestamp()) ON CONFLICT(id) DO NOTHING'''), payload)


async def check_history(db, row, payload):
    latest = (await db.execute(text('''SELECT sequence, license_id, token_sha256 FROM installation_license_history
        WHERE activated_at IS NOT NULL ORDER BY sequence DESC LIMIT 1'''))).mappings().first()
    if (not latest or latest['sequence'] != payload['sequence'] or str(latest['license_id']) != payload['license_id']
            or latest['token_sha256'] != hashlib.sha256(row['token'].encode()).hexdigest()):
        fail('LICENSE_STORAGE_INVALID', 'Active license does not match accepted history')


async def maintain(bind):
    # Independent transaction: a read guard must never commit its caller's business writes.
    from .service import LOCK_ID, verify_token, write_active, check_usage
    async with AsyncSession(bind=bind) as db:
        await db.execute(text('SELECT pg_advisory_xact_lock(:id)'), {'id': LOCK_ID})
        now = (await db.execute(text('SELECT clock_timestamp()'))).scalar_one()
        state = (await db.execute(text('SELECT last_observed_at FROM installation_license_state WHERE id=1'))).first()
        if state and now + timedelta(minutes=5) < state.last_observed_at:
            fail('LICENSE_CLOCK_ROLLBACK', 'Server clock moved backwards; controlled recovery required')
        await db.execute(text('UPDATE installation_license_state SET last_observed_at=GREATEST(last_observed_at, :now) WHERE id=1'), {'now': now})
        pending = (await db.execute(text('SELECT * FROM installation_license_pending WHERE id=1'))).mappings().first()
        if pending:
            try:
                payload = await asyncio.to_thread(verify_token, pending['token'], now=now, check_time=False)
                history = (await db.execute(text('SELECT token_sha256 FROM installation_license_history WHERE sequence=:sequence'), payload)).first()
                if not history or history.token_sha256 != hashlib.sha256(pending['token'].encode()).hexdigest():
                    fail('LICENSE_STORAGE_INVALID', 'Staged license history mismatch')
                await check_revocation(db, payload)
                if timestamp(payload['starts_at']) <= now:
                    if now >= timestamp(payload['expires_at']):
                        fail('LICENSE_EXPIRED', 'Staged license expired before activation')
                    await pin_identity(db, payload)
                    await check_usage(db, payload)
                    await write_active(db, payload, pending['token'], str(pending['imported_by']))
                    await db.execute(text('DELETE FROM installation_license_pending WHERE id=1'))
            except LicenseError as exc:
                await db.execute(text('UPDATE installation_license_pending SET activation_error=:code WHERE id=1'), {'code': exc.code})
        await db.commit()


async def import_revocation(db, token, user_id):
    from .service import LOCK_ID
    machine = await asyncio.to_thread(current_machine_id, settings)
    payload = revocation.verify(token, settings.LICENSE_PUBLIC_KEYS, settings.LICENSE_ORGANIZATION_ID, machine)
    await db.execute(text('SELECT pg_advisory_xact_lock(:id)'), {'id': LOCK_ID})
    await pin_identity(db, payload)
    await db.execute(text('''INSERT INTO installation_license_revocations(license_id, token, imported_by)
        VALUES(CAST(:license_id AS uuid), :token, CAST(:user_id AS uuid)) ON CONFLICT(license_id) DO NOTHING'''),
        dict(payload, token=token, user_id=user_id))
    await db.commit()
    return payload
