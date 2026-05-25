Jammer backend module

Quick start:

1. Set DATABASE_URL env var (postgres with pgcrypto/gen_random_uuid extension recommended)

2. Run Alembic migrations:

```bash
alembic upgrade head
```

3. Seed defaults:

```bash
python -m app.seeds.jammer_seed
```

4. Run FastAPI (example):

```bash
uvicorn app.main:app --reload
```

WebSocket streams are provided under `/api/v1/jammer/ws/*` for waveform/fft/threats.
