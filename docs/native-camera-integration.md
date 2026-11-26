# Native IP cameras (ONVIF / manual RTSP)

C2 can register IP cameras directly, without Milestone or i2V. Native cameras
are stored in the existing `assets` and `vms_cameras` tables, registered in the
existing MediaMTX, and played in Live View through the existing WebRTC (WHEP)
pipeline.

## How it fits the existing design

| Concern | Native cameras |
|---|---|
| Storage | One `assets` row (`type = CAMERA`) + one `vms_cameras` row, like every VMS camera |
| Source identifier | `vms_cameras.provider` = `native_onvif` or `native_rtsp`; `vms_config_id` is NULL |
| Camera ID | `vms_cameras.provider_camera_id` (unique across native cameras) |
| Credentials | `vms_cameras.source_username`, `vms_cameras.source_password_encrypted` (Fernet, existing `encrypt_password`). Table-only columns: never mapped to ORM attributes, never serialized |
| Stream URLs | `stream_url` / `stream_url_secondary` hold credential-free RTSP URLs |
| Other metadata | `extra_data["native"]`: connection type, IP, ports, RTSP path, ONVIF profile, manufacturer/model/serial, measured connection state. Never secrets |
| MediaMTX path | `camera_<vms_cameras.id>`, on-demand, same as other cameras |
| Playback | Unchanged `VideoPlayer` → `POST /api/vms/cameras/{id}/stream/webrtc` → media ticket → WHEP |
| Unmanage / delete | Existing Deselect (keeps alert history) and existing Delete (permanent, removes the camera's alerts, as for Milestone) |

Milestone and i2V sync, status refresh and configuration cleanup are scoped by
provider / `vms_config_id`, so they never read or change native rows.

### Connection states

`extra_data.native.connection_state` is only set from real checks:

- **connected**: the last RTSP check (DESCRIBE with a video track) succeeded
- **streaming**: MediaMTX reports the path ready (someone is watching; paths are on-demand)
- **offline**: the last check failed (the error code is kept in `last_error_code`)

`vms_cameras.status` stays `online` / `offline` so existing filters keep working.

### MediaMTX safety rules

- Native paths are only **added when absent**. An existing path is never
  patched or deleted by reconcile, Sync or restore. Its source is compared
  (without credentials) to check ownership; a mismatch is logged and left alone.
- If a camera's credentials cannot be decrypted, or its stored source is invalid
  or no longer inside the allowed networks, nothing is sent to MediaMTX.
- Only an administrator's **Edit** changes a native path's source (after a
  successful stream check). If saving fails after the change, the previous
  source is put back.
- MediaMTX keeps API-added paths in memory. A licensed `vms` worker
  (`native_camera_path_restore`) re-adds missing native paths at startup and
  every 60 s, and Live View re-adds a missing path when someone opens the
  camera. Neither ever touches i2V/Milestone paths. Those are still restored by
  Sync, exactly as before.

## Required configuration

Native camera connections are **fail-closed**. Until this is set, every camera
target is denied (the Add Camera dialog says so):

```
# docker/backend.extra.env (or the backend environment) - JSON list of CIDRs
NATIVE_CAMERA_ALLOWED_NETWORKS=["<camera subnet>/24"]
# optional, seconds (default 5)
NATIVE_CAMERA_PROBE_TIMEOUT_SECONDS=5
```

Use only the subnets that actually contain cameras. Loopback, link-local
(including 169.254.169.254), multicast, unspecified and reserved addresses are
always denied, even if a listed network contains them. Camera addresses must be
IP literals (no host names).

The backend must be able to reach the cameras, and so must MediaMTX, which pulls
the RTSP stream. In the default Docker setup both are on the same bridge
network, so routing that works for the backend container normally works for
MediaMTX too.

## Database changes

The models add, to `vms_cameras` only:

| Change | Detail |
|---|---|
| column `source_username` | `VARCHAR(255) NULL` |
| column `source_password_encrypted` | `TEXT NULL` |
| index `uq_vms_cameras_native_camera_id` | `UNIQUE (provider_camera_id) WHERE provider IN ('native_onvif','native_rtsp')` |

No defaults, no foreign keys, nothing on `assets` or other tables.

**Before the migration is applied**, i2V and Milestone keep working: the new
columns are not ORM attributes, so no existing SELECT/INSERT/UPDATE names them.
The native camera endpoints answer `503 migration_required`, and the restore
worker does nothing. This is covered by tests.

Migration files are **not committed**. Each developer generates and applies
their own, using the procedure that matches their database.

### First: find out which case you are in

Run from `backend/` (uses your `DATABASE_URL`, strictly read-only):

```
alembic current
alembic heads
python tools/schema_drift_report.py
```

`schema_drift_report.py` shows every difference autogenerate would act on and
whether `alembic_version` is set. Save its output **before** pulling this
change (or on the previous commit) as your baseline:

```
python tools/schema_drift_report.py --json > ../drift-baseline.json
```

Nothing in this workflow stamps, resets or edits `alembic_version`
automatically. Every such step below is a deliberate manual decision.

### A. Fresh (empty) database

1. Do not assume `alembic upgrade head` can build an empty database. The first
   revision in the chain is not a full initial schema. Check in a scratch database first.
2. Build the schema from the models with the existing bootstrap (creates
   tables from `Base.metadata`, including the native columns and index):
   ```
   python - <<'EOF'
   import asyncio
   from app.database import engine
   from app.core.db_bootstrap import bootstrap_database

   async def main():
       async with engine.begin() as conn:
           await bootstrap_database(conn)

   asyncio.run(main())
   EOF
   ```
   (This also seeds the default roles/users that `bootstrap_database` creates.)
   (`backend/alembic/README.md` mentions `scripts/init_db.py`; that script does
   not exist in the repository.)
3. Decide **yourself** whether to mark the database as being at the current
   head (`alembic stamp head`), as `backend/alembic/README.md` describes for
   fresh setups. Only do it if the schema was built from the same code you are
   stamping.
4. A later `alembic revision --autogenerate` produces nothing native-related,
   because `create_all` already created it.

### B. Existing database already at head

`alembic current` prints the same revision as `alembic heads`.

1. Duplicate check (read-only; must return no rows):
   ```sql
   SELECT provider_camera_id, count(*) FROM vms_cameras
   WHERE provider IN ('native_onvif', 'native_rtsp')
   GROUP BY 1 HAVING count(*) > 1;
   ```
   If it returns rows, rename the duplicate Camera IDs by hand first. Never
   delete rows to make the index fit.
2. Generate:
   ```
   alembic revision --autogenerate -m "add native camera support"
   ```
3. Review the file (see the checklist below).
4. Apply and confirm:
   ```
   alembic upgrade head
   alembic current
   python tools/schema_drift_report.py --table vms_cameras --table assets   # expect: No drift
   ```

### C. Schema matches the models, but `alembic_version` is empty

`alembic current` prints nothing, and `alembic check` / autogenerate stop with
"Target database is not up to date".

1. On the code **before** this change, run `python tools/schema_drift_report.py`.
   It must report no differences for the tables the models define (tables that
   exist only in the database are ignored, as in `alembic/env.py`).
2. Only if it is clean may you **manually** run `alembic stamp head` (on that
   pre-change code). This is your decision; nothing does it for you.
3. Pull this change and follow **B**.
4. If the report is not clean, you are in **D**.

### D. Existing database with real schema drift

1. Do **not** stamp. Stamping hides the drift and later migrations will fail or
   damage data.
2. Use the drift report to sort differences into:
   - tables only in the database: already ignored by `alembic/env.py`;
   - columns / types / indexes that differ on modelled tables: these need a
     decision by the database owner.
3. Bring modelled tables to the current head with reviewed SQL or a
   hand-written migration. For a disposable dev database, rebuilding it with
   **A** is often simpler.
4. When the report is clean, continue with **C**, then **B**.

### Reviewing the generated migration

The native-camera part must be exactly:

```python
op.add_column('vms_cameras', sa.Column('source_username', sa.String(length=255), nullable=True))
op.add_column('vms_cameras', sa.Column('source_password_encrypted', sa.Text(), nullable=True))
op.create_index('uq_vms_cameras_native_camera_id', 'vms_cameras', ['provider_camera_id'],
                unique=True,
                postgresql_where=sa.text("provider IN ('native_onvif', 'native_rtsp')"))
```

Checklist:

- [ ] `unique=True` is present and `postgresql_where` names **both** providers
- [ ] both columns `nullable=True`, no `server_default`, no foreign key
- [ ] nothing on `assets`, `vms_configurations` or any other `vms_*` table
- [ ] `downgrade()` drops the index **before** the two columns
- [ ] every other operation also appears in your drift baseline: **delete it**
      (autogenerate also reports pre-existing drift, such as `radar_tracks` type
      changes or radar partition indexes; that is not part of this change)
- [ ] no `drop_table` (the env filter suppresses reflected-only tables; if one
      appears anyway, delete it)

Do not commit the generated file.

## API (admin only)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/vms/native-cameras/capabilities` | schema ready, allowlist configured, MediaMTX enabled |
| GET | `/api/vms/native-cameras` | native cameras (managed and unmanaged) |
| POST | `/api/vms/native-cameras/onvif/discover` | unicast WS-Discovery probe to one IP (no scanning) |
| POST | `/api/vms/native-cameras/onvif/inspect` | device information + media profiles |
| POST | `/api/vms/native-cameras/rtsp/test` | RTSP check before saving |
| POST | `/api/vms/native-cameras` | create (check, register in MediaMTX, persist) |
| GET / PUT | `/api/vms/native-cameras/{id}` | read / edit |
| POST | `/api/vms/native-cameras/{id}/test` | re-check and refresh the connection state |

Listing, deselect, delete-impact, delete and playback use the existing
`/api/vms/cameras/...` endpoints. Errors are `{"detail": {"code", "message"}}`.
Responses never contain passwords (`has_password` only) or credential-bearing URLs.

## Tests

Database-backed tests run against a **disposable** database named exactly
`native_camera_test` on loopback (they refuse anything else) and skip otherwise.
Run each module in its own process from `backend/`:

```
set NATIVE_CAMERA_TEST_DATABASE_URL=postgresql+asyncpg://USER:PASSWORD@localhost:5432/native_camera_test
python -m unittest tests.test_vms_regression_existing_providers
python -m unittest tests.test_native_camera_schema_compat
python -m unittest tests.test_native_camera_service
python -m unittest tests.test_native_camera_mediamtx_safety
python -m unittest tests.test_native_camera_restore
python -m unittest tests.test_native_camera_units
```

They use a fake MediaMTX control API, mocked RTSP probes and mocked ONVIF
responses. They prove registration, persistence, rollback, secrecy and
regression safety; they do **not** prove that a physical camera streams.

## Manual verification with a real camera

1. Set `NATIVE_CAMERA_ALLOWED_NETWORKS`, rebuild/restart the backend, apply the migration.
2. Cameras → **Add Camera** → ONVIF: Retrieve Camera Information, pick the main
   profile, Test Connection, Add Camera. (Or Manual RTSP with the camera's URL.)
3. The row shows **C2 Native**, the IP and state **connected**.
4. Live View → the camera tile plays video. Its state becomes **streaming**
   within about a minute.
5. Restart MediaMTX (`docker restart c2_mediamtx`, which interrupts every viewer). Within
   60 s, or on opening the tile, the native path is back. Milestone/i2V paths
   return on the next Sync, as before.
6. Edit the camera (for example the stream path), confirm video still plays,
   then Deselect and Delete, and confirm only that camera's path disappears
   (`GET /api/vms/mediamtx/paths`).
