"""Admin-only connection management and bounded PostgreSQL archive operations."""
import asyncio
import logging
import os
import signal
import shutil
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import psycopg2
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.config import settings
from app.core.database_configuration import database_url, deployment_values, read_saved, write_saved
from app.licensing.readiness import check_runtime_role, check_schema
from app.deps import require_admin_role
from app.routers.auth_configuration_router import SafeValidationRoute

router = APIRouter(prefix='/database-configuration', tags=['system'], route_class=SafeValidationRoute,
                   dependencies=[Depends(require_admin_role)])
logger = logging.getLogger(__name__)
MAX_ARCHIVE = 512 * 1024 * 1024


def restart_available():
    # Only the container's main process may request its own supervisor restart.
    return os.environ.get('C2_BACKEND_RESTART_ENABLED') == 'true' and os.getpid() == 1


def stop_backend():
    os.kill(os.getpid(), signal.SIGTERM)


@router.post('/restart', status_code=202)
def restart_backend(claims: dict = Depends(require_admin_role)):
    if not restart_available():
        raise HTTPException(503, 'Restart is unavailable. Restart backend services through your deployment manager.')
    test(selected())
    logger.warning('Backend restart requested by user=%s', claims['sub'])
    from fastapi.responses import JSONResponse
    return JSONResponse({'message': 'Backend restart requested. Wait for services to return, then sign in again.'},
                        status_code=202, headers={'Cache-Control': 'no-store'},
                        background=BackgroundTask(stop_backend))


class Connection(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=False)
    host: str = Field(min_length=1, max_length=253, pattern=r'^[a-zA-Z0-9_.:\-]+$')
    port: int = Field(default=5432, ge=1, le=65535)
    database: str = Field(min_length=1, max_length=63, pattern=r'^[a-zA-Z0-9_][a-zA-Z0-9_.\-]*$')
    username: str = Field(min_length=1, max_length=63)
    password: str | None = Field(default=None, max_length=4096)
    sslmode: Literal['disable', 'prefer', 'require', 'verify-ca', 'verify-full'] = 'prefer'


def selected():
    try:
        return read_saved(settings.SECRET_KEY) or deployment_values(settings)
    except Exception:
        raise HTTPException(503, 'Saved database configuration cannot be read with the current session key') from None


def resolve(payload):
    values = payload.model_dump()
    if payload.password is None:
        previous = selected()
        if any(values[key] != previous[key] for key in ('host', 'port', 'database', 'username')):
            raise HTTPException(422, 'Enter a password when changing the database destination or user')
        values['password'] = previous['password']
    return values


def connect(values):
    return psycopg2.connect(host=values['host'], port=values['port'], dbname=values['database'],
                            user=values['username'], password=values['password'],
                            sslmode=values['sslmode'], connect_timeout=10,
                            options='-c statement_timeout=10000')


def test(values):
    try:
        connection = connect(values)
        try:
            with connection.cursor() as cursor:
                cursor.execute('SELECT 1')
        finally:
            connection.close()
    except Exception:
        raise HTTPException(400, 'Connection failed. Check the host, credentials, database, and SSL settings.') from None
    # A successful SELECT 1 alone does not mean this database can run C2.
    asyncio.run(validate_runtime_database(values))


async def validate_runtime_database(values):
    candidate = create_async_engine(database_url(values, 'postgresql+asyncpg'), poolclass=NullPool,
                                    connect_args={'timeout': 10, 'command_timeout': 10,
                                                  'server_settings': {'search_path': 'public'}})
    try:
        async with candidate.connect() as connection:
            await connection.execute(text('SET TRANSACTION READ ONLY'))
            try:
                await check_runtime_role(connection)
                await check_schema(connection)
            except RuntimeError as exc:
                # These checks return fixed, administrator-actionable messages.
                raise HTTPException(422, 'Database is not ready for C2: ' + str(exc)) from None
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, 'Database is not ready for C2. Check async connectivity, schema migrations, and runtime role permissions.') from None
    finally:
        await candidate.dispose()


def view():
    values = selected()
    active = deployment_values(settings)
    return {'values': {k: v for k, v in values.items() if k != 'password'},
            'password_set': bool(values['password']), 'restart_required': values != active,
            'restart_available': restart_available(),
            'active': {k: active[k] for k in ('host', 'port', 'database')},
            'backup_available': bool(shutil.which('pg_dump')),
            'restore_available': bool(shutil.which('pg_restore'))}


@router.get('')
def read_configuration(response: Response):
    response.headers['Cache-Control'] = 'no-store'
    return view()


@router.post('/test')
def test_connection(payload: Connection):
    test(resolve(payload))
    return {'message': 'Connection and C2 database readiness verified'}


@router.put('')
def save_configuration(payload: Connection, claims: dict = Depends(require_admin_role)):
    values = resolve(payload)
    test(values)
    try:
        write_saved(settings.SECRET_KEY, values)
    except Exception:
        raise HTTPException(503, 'Cannot save configuration. Check the session key and configuration directory permissions.') from None
    logger.info('Database configuration saved by user=%s', claims['sub'])
    return view()


def run_archive(tool, values, args):
    executable = shutil.which(tool)
    if not executable:
        raise HTTPException(503, f'{tool} is not installed on the backend server')
    # Credentials never appear in process arguments, responses, or application logs.
    env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
    env.update(PGHOST=values['host'], PGPORT=str(values['port']), PGDATABASE=values['database'],
               PGUSER=values['username'], PGPASSWORD=values['password'], PGSSLMODE=values['sslmode'],
               PGCONNECT_TIMEOUT='10', PGOPTIONS='-c lock_timeout=10000')
    # Serialize maintenance for this target across backend processes. Closing the
    # dedicated connection releases the session-level advisory lock on all paths.
    try:
        guard = connect(values)
    except Exception:
        raise HTTPException(400, 'Cannot connect to the saved database') from None
    try:
        with guard.cursor() as cursor:
            cursor.execute('SELECT pg_try_advisory_lock(21423, 117)')
            if not cursor.fetchone()[0]:
                raise HTTPException(409, 'Another database backup or restore is in progress')
        guard.commit()
        try:
            result = subprocess.run([executable, '--no-password', *args], env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=900)
        except subprocess.TimeoutExpired:
            raise HTTPException(504, 'Database operation timed out; any restore transaction was rolled back') from None
        except (OSError, ValueError):
            raise HTTPException(503, 'Unable to start the PostgreSQL client tool') from None
    finally:
        guard.close()
    if result.returncode:
        raise HTTPException(400, 'Database operation failed. Check database permissions, archive compatibility, and PostgreSQL client version.')


@router.post('/backup')
def backup(claims: dict = Depends(require_admin_role)):
    folder = tempfile.mkdtemp(prefix='c2-backup-')
    path = str(Path(folder) / 'database.dump')
    try:
        run_archive('pg_dump', selected(), ['--format=custom', '--no-owner', '--no-acl', '--file', path])
    except BaseException:
        shutil.rmtree(folder)
        raise
    logger.info('Database backup created by user=%s', claims['sub'])
    return FileResponse(path, media_type='application/octet-stream',
                        filename=f'c2-database-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}.dump',
                        headers={'Cache-Control': 'no-store'}, background=BackgroundTask(shutil.rmtree, folder))


@router.post('/restore')
async def restore(confirmation: str = Form(...), archive: UploadFile = File(...),
                  claims: dict = Depends(require_admin_role)):
    values = selected()
    if confirmation != values['database']:
        raise HTTPException(422, 'Type the saved database name to confirm restore')
    folder = tempfile.mkdtemp(prefix='c2-restore-')
    path = Path(folder) / 'database.dump'
    try:
        size = 0
        with path.open('wb') as output:
            while chunk := await archive.read(1024 * 1024):
                if size == 0 and not chunk.startswith(b'PGDMP'):
                    raise HTTPException(422, 'Select a PostgreSQL custom-format .dump backup')
                size += len(chunk)
                if size > MAX_ARCHIVE:
                    raise HTTPException(413, 'Backup exceeds the 512 MiB restore limit')
                await run_in_threadpool(output.write, chunk)
        if not size:
            raise HTTPException(422, 'The backup file is empty')
        await run_in_threadpool(run_archive, 'pg_restore', values,
                               ['--dbname', values['database'], '--clean', '--if-exists', '--no-owner',
                                '--no-acl', '--single-transaction', '--exit-on-error', str(path)])
        logger.info('Database restored by user=%s', claims['sub'])
        return {'message': 'Restore completed. Restart backend services and sign in again.'}
    finally:
        await archive.close()
        shutil.rmtree(folder)
