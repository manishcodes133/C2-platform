"""Application-wide exception handlers."""
from starlette.responses import JSONResponse


async def database_exception_handler(request, exc):
    # Do not expose SQL statements, parameters, connection strings or other DB errors.
    return JSONResponse({'detail': 'Database operation failed.'}, status_code=500)
