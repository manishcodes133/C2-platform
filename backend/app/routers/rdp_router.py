from fastapi import APIRouter, HTTPException

from app.services.guacamole_service import GuacamoleService
from app.core.remote_config import DF_REMOTES

router = APIRouter(prefix="/rdp", tags=["RDP"])


@router.get("/{remote_id}")
def open_rdp(remote_id: str):
    remote = DF_REMOTES.get(remote_id)

    if not remote:
        raise HTTPException(status_code=404, detail="Invalid remote ID")

    try:
        token = GuacamoleService.get_auth_token()
        url = GuacamoleService.build_rdp_url(
            remote["guac_connection_id"],
            token
        )

        return {"url": url}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))