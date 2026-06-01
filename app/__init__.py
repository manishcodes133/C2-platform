from pathlib import Path

# Support running from the repository root via `uvicorn app.main:app`
# by mapping the root-level `app` package to backend/app.
__path__.insert(0, str(Path(__file__).resolve().parent.parent / "backend" / "app"))
