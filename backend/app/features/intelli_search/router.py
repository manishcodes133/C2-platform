import logging
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_user_claims
from app.features.intelli_search.schemas import ChatRequest, ChatResponse
from app.features.intelli_search.service import IntelliSearchService

from app.core.session_guard import allowed
from app.licensing.runtime import require_capabilities

async def require_search_sources(claims, *features):
    if not all(allowed(claims, feature, 'read') for feature in features):
        raise HTTPException(403, 'Search requires read access to its source data')
    await require_capabilities(*features)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/intelli-search", tags=["INTELL-I Search"])


@router.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    claims: dict[str, Any] = Depends(get_current_user_claims),
    db: AsyncSession = Depends(get_db),
) -> ChatResponse:
    """
    INTELL-I Search operations assistant endpoint.
    Retrieves real C2 platform context and passes it to local Ollama LLM for natural language answering.
    Requires user authentication.
    """
    await require_search_sources(claims, 'alerts', 'assets', 'vms', 'radar', 'access_control')
    user_id = claims.get("sub", "unknown")
    logger.info("intelli_search.chat_request user=%s message_len=%d", user_id, len(request.message))

    service = IntelliSearchService(session=db)
    response = await service.process_chat(request)
    return response


@router.get("/stats")
async def get_stats(
    claims: dict[str, Any] = Depends(get_current_user_claims),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """
    Returns real-time platform data counts (such as total asset count) for dynamic INTELL-I suggestions.
    """
    await require_search_sources(claims, 'assets', 'access_control')
    service = IntelliSearchService(session=db)
    asset_count = await service.get_asset_count()
    return {"asset_count": asset_count}

