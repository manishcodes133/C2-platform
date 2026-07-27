from fastapi import APIRouter, Depends, HTTPException
from app.deps import get_current_user_claims
from app.services.signal_view_service import check_and_launch_decodio

router = APIRouter(prefix="/signal-view", tags=["signal-view"])

async def require_operator_or_admin(claims: dict = Depends(get_current_user_claims)):
    role = str(claims.get("role", "")).upper()
    if role not in ("OPERATOR", "OPERATOR2", "ADMIN", "SUPERVISOR"):
        raise HTTPException(status_code=403, detail="Forbidden: Operator role required")
    return claims

@router.post("/launch")
async def launch_decodio_endpoint(claims: dict = Depends(require_operator_or_admin)):
    result = check_and_launch_decodio()
    return result
