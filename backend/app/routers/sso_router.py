"""Organization sign-in. Identity links never grant C2 roles or create users."""
import asyncio

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth_configuration import auth_settings as settings
from app.core.rate_limiter import limiter
from app.core.sso import (STATE_COOKIE, STATE_TTL, new_transaction, transaction,
                          entra_authorization_url, exchange_entra_code,
                          verify_windows_ticket, linked_user_id)
from app.core.sso_config import sso_status
from app.models import User
from app.routers.auth_router import get_db, _build_login_response, _set_access_cookie

router = APIRouter(prefix='/auth', tags=['organization sign-in'])


def require_provider(provider):
    if provider not in ('entra', 'windows'):
        raise HTTPException(404, 'Unknown sign-in method')
    if not (settings.ENTRA_ENABLED if provider == 'entra' else settings.WINDOWS_SSO_ENABLED):
        raise HTTPException(503, 'This sign-in method is not configured')


def redirect(url):
    return RedirectResponse(url, status_code=303, headers={'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'})


def failed_sign_in():
    response = redirect(settings.SSO_FRONTEND_URL + '/login?sso_error=failed')
    response.delete_cookie(STATE_COOKIE, path='/', secure=True, httponly=True, samesite='lax')
    return response


async def finish(provider, identity, db):
    user_id = linked_user_id(provider, identity, settings)
    user = (await db.execute(select(User).options(selectinload(User.role)).where(User.id == user_id))).scalar_one_or_none()
    if not user or not user.is_active or user.is_mobile_user:
        raise HTTPException(403, 'This organization account is not linked to an active browser user')
    session = await _build_login_response(user, db, auth_method=provider)
    response = redirect(settings.SSO_FRONTEND_URL + '/login?sso=complete')
    _set_access_cookie(response, session.token)
    response.delete_cookie(STATE_COOKIE, path='/', secure=True, httponly=True, samesite='lax')
    return response


@router.get('/providers')
async def providers():
    return sso_status(settings)


@router.get('/sso/{provider}/start')
@limiter.limit('20/minute')
async def start(provider: str, request: Request):
    require_provider(provider)
    state, browser, data = await asyncio.to_thread(new_transaction, provider)
    destination = (entra_authorization_url(settings, state, data) if provider == 'entra' else
                   settings.SSO_PUBLIC_API_URL + '/auth/sso/windows/callback?state=' + state)
    response = redirect(destination)
    response.set_cookie(STATE_COOKIE, browser, max_age=STATE_TTL, secure=True,
                        httponly=True, samesite='lax', path='/')
    return response


@router.get('/sso/entra/callback')
@limiter.limit('30/minute')
async def entra_callback(request: Request, state: str = '', code: str = '', error: str = '',
                         db: AsyncSession = Depends(get_db)):
    require_provider('entra')
    # Consume before exchanging the code; wrong browsers cannot consume a state.
    data = await asyncio.to_thread(transaction, state, request.cookies.get(STATE_COOKIE), 'entra', consume=True)
    if error:
        return failed_sign_in()
    try:
        identity = await exchange_entra_code(code, data, settings)
        return await finish('entra', identity, db)
    except HTTPException:
        return failed_sign_in()


@router.get('/sso/windows/callback')
@limiter.limit('30/minute')
async def windows_callback(request: Request, state: str = '', db: AsyncSession = Depends(get_db)):
    require_provider('windows')
    await asyncio.to_thread(transaction, state, request.cookies.get(STATE_COOKIE), 'windows')
    header = request.headers.get('authorization', '')
    if not header:
        raise HTTPException(401, 'Use your domain-connected browser to sign in',
                            headers={'WWW-Authenticate': 'Negotiate', 'Cache-Control': 'no-store'})
    # A ticket attempt consumes the state, including invalid/replayed attempts.
    await asyncio.to_thread(transaction, state, request.cookies.get(STATE_COOKIE), 'windows', consume=True)
    try:
        identity, outgoing = await asyncio.to_thread(verify_windows_ticket, header, settings)
        response = await finish('windows', identity, db)
        if outgoing:
            response.headers['WWW-Authenticate'] = 'Negotiate ' + outgoing
        return response
    except HTTPException:
        return failed_sign_in()
