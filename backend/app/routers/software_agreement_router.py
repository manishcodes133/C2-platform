"""Agreement access is independent of commercial license activation."""
from typing import Literal
from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession
from app.config import settings
from app.core import software_agreement as agreement
from app.database import get_db
from app.deps import get_current_user_claims

router = APIRouter(prefix='/legal', tags=['software agreement'])


@router.get('/agreement')
def read_agreement(response: Response):
    response.headers['Cache-Control'] = 'no-store'
    return {**agreement.document(), 'content_sha256': agreement.document_hash(), 'application_version': settings.APP_VERSION}


@router.get('/acceptance')
async def read_acceptance(response: Response, claims: dict = Depends(get_current_user_claims), db: AsyncSession = Depends(get_db)):
    response.headers['Cache-Control'] = 'no-store'
    stamp = await agreement.acceptance(db, claims['sub'])
    return {'accepted': stamp is not None, 'version': agreement.AGREEMENT_VERSION,
            'content_sha256': agreement.document_hash(), 'accepted_at': stamp}


class AcceptAgreement(BaseModel):
    model_config = ConfigDict(extra='forbid')
    agreed: Literal[True]
    version: str = Field(min_length=1, max_length=50)
    content_sha256: str = Field(pattern=r'^[a-f0-9]{64}$')


@router.post('/acceptance')
async def accept_agreement(payload: AcceptAgreement, response: Response,
                           claims: dict = Depends(get_current_user_claims), db: AsyncSession = Depends(get_db)):
    stamp = await agreement.accept(db, claims['sub'], payload.version, payload.content_sha256)
    response.headers['Cache-Control'] = 'no-store'
    return {'accepted': True, 'version': payload.version, 'content_sha256': payload.content_sha256, 'accepted_at': stamp}
