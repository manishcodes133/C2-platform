from fastapi import APIRouter, Depends, HTTPException

router = APIRouter(prefix="/electric-fences", tags=["electric-fences"])


@router.get("/")
async def list_all():
    pass
    # return {"message": "List all electric fences"}
