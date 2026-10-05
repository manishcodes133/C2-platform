# Rule Engine, Map Pop-up and Audit Log — runbook

All settings are read from `backend/.env` (or the process environment) at start-up; **restart the backend after changing any of them**. Nothing below is set in the current `.env`, so every value is its default.

## 1. Settings

**Rule engine** (`app/modules/rule_engine/config.py`)

| Variable | Default | Effect |
|---|---|---|
| `RULE_ENGINE_ENABLED` | `false` | Kill switch. Off: no queue, no worker, events are ignored. |
| `RULE_ENGINE_QUEUE_MAX_SIZE` | `1000` | Event queue bound; when full the *new* event is dropped (counted, warning logged). |
| `RULE_ENGINE_MAX_DEPTH` | `1` | Events produced by a rule's own action deeper than this are dropped (loop guard). |
| `RULE_ENGINE_LOG_SAMPLE_RATE` | `0.0` | Fraction of non-matching evaluations that get an execution-log row (matches and errors always do). |
| `RULE_ENGINE_LOG_RETENTION_DAYS` | `30` | Execution-log rows older than this are pruned. |
| `RULE_ENGINE_CACHE_FALLBACK_TTL_SECONDS` | `30` | Rule-cache reload interval while Redis is down. |
| `RULE_ENGINE_COUNTER_MAX_ENTRIES` | `5000` | Cap per windowed-counter key (busier keys undercount; a warning is logged). |
| `RULE_ENGINE_COUNTER_FALLBACK_MAX_KEYS` | `2000` | Cap on in-memory counter keys while Redis is down. |

**Map pop-up** (`app/modules/map_popup/config.py`)

| Variable | Default | Effect |
|---|---|---|
| `MAP_POPUP_MIN_SEVERITY` | `HIGH` | Lowest severity that pops up (LOW, MEDIUM, HIGH, CRITICAL). |
| `MAP_POPUP_MAX_AGE_HOURS` | `24` | Older alerts never pop up or restore. |
| `MAP_POPUP_EXCLUDED_ALERT_TYPES` | empty | Comma-separated alert types that never pop up. |
| `MAP_POPUP_RESTORE_MAX` | `10` | Max pop-ups restored after a reload. |
| `MAP_POPUP_MAX_LIVE_STREAMS` | `4` | Max distinct cameras allowed to stream at once. |
| `CAMERA_NEAREST_RADIUS_M` | `200` | Search radius for the nearest cameras. |
| `CAMERA_POPUP_MAX` | `2` | Cameras shown per pop-up. |
| `CAMERA_STREAM_TOKEN_TTL_SECONDS` | `180` | Stream-token lifetime (signed with `SECRET_KEY`). |

**Audit log** (`app/audit/config.py`)

| Variable | Default | Effect |
|---|---|---|
| `AUDIT_LOG_ENABLED` | `true` | Off: nothing is recorded and no writer starts. |
| `AUDIT_LOG_RETENTION_DAYS` | `365` | The daily prune deletes older rows (the only delete path). |
| `AUDIT_LOG_QUEUE_SIZE` | `5000` | Write queue bound; when full new entries are dropped (counted, warning). |
| `AUDIT_LOG_INCLUDE_GET_PATHS` | audit views/export, FaceChk tokens, report/export downloads | Authenticated GETs that are recorded (wildcards `*`). |
| `AUDIT_LOG_EXCLUDE_PATHS` | auth, health, docs, static, `/ws/*`, `/api/audit-logs/filters`, VMS events sync and WebRTC signalling | Never recorded. |
| `AUDIT_TRUSTED_PROXIES` | `127.0.0.0/8,::1/128,172.16.0.0/12` | `X-Forwarded-For` is trusted only from these peers (right-most untrusted address wins). Empty = never trust it. Add your reverse-proxy / Docker Desktop subnet if the IP shows as a proxy address. |
| `AUDIT_LOG_VIEW_DEDUPE_SECONDS` | `300` | A plain audit-page view is recorded once per user per window (`0` = every view). |
| `AUDIT_LOG_MAX_VALUE_CHARS` | `500` | Longer detail values are truncated. |
| `AUDIT_LOG_EXPORT_MAX_ROWS` | `50000` | CSV export cap. |
| `AUDIT_LOG_TOKEN_PROBLEM_WINDOW_SECONDS` | `60` | An invalid/expired token is recorded once per client per window. |
| `AUDIT_LOG_PRUNE_INTERVAL_SECONDS` | `86400` | How often the retention prune runs. |

## 2. Switching on and off

- **Rule engine:** `RULE_ENGINE_ENABLED=true` in `backend/.env`, restart. Start-up logs `Rule Engine runtime started`. To stop, set `false` and restart; rules and history stay in the database. Disabling a single rule (toggle in Rules) takes effect immediately for new events.
- **Audit:** `AUDIT_LOG_ENABLED=false` and restart stops all recording and the writer; the admin page still reads existing rows.

## 3. Migrations and rollback

Head is `a1d4f2c9b7e3` (audit columns) on top of `c5c53d69e119` (rule engine tables) on top of baseline `7c38e0f02daa`. The map pop-up has no migration.

- **Back up first:** `docker exec c2_postgres pg_dump -U c2user c2db > backup.sql`.
- Prefer the flags above to a rollback. If a rollback is needed, **first** set `AUDIT_LOG_ENABLED=false` (and `RULE_ENGINE_ENABLED=false`) and restart, because the app writes the new audit columns.
- `alembic downgrade -1` reverts the audit change (drops the added columns and their data, restores a `NOT VALID` user foreign key). A second `-1` **drops the three `rule_engine_*` tables and every rule**. Run alembic from `backend/`.
- A fresh database cannot be built with `alembic upgrade head` alone: the baseline revision expects tables the app creates at start-up. Create the schema by starting the app (or `Base.metadata.create_all`), then `alembic stamp head`.

## 4. What was added

- **Rule engine:** API `/api/rules` (admin only: list, create, validate, schema, get/update/delete, enable, versions, restore, test, logs). Pages `/admin/rules` and `/admin/rule-builder[/:id]` (Build, Test, Logs, History tabs; Logic AND/OR/NOT nodes; windowed `stats.*` counters).
- **Map pop-up:** `GET /api/map-popup/alerts/unacknowledged`, `GET /api/cameras/nearest`, `POST /api/cameras/stream-token` (any logged-in user), and `POST /api/cameras/stream-auth` (MediaMTX auth hook, authenticates by token; not wired in `mediamtx/mediamtx.yml`). UI: the header alerts control and pop-up panel.
- **Audit log:** admin-only `GET /api/audit-logs`, `/{id}`, `/export` (CSV), `/filters`; page `/admin/audit-logs`. Table `audit_logs` is append-only (no update/delete endpoint).

## 5. Logs

Backend output goes to the terminal that runs uvicorn (no log file is configured). Useful prefixes: `rule_engine.*`, `audit.*`. Rule results are in the database table `rule_engine_execution_logs` (Logs tab). Docker containers log via `docker logs <name>`.

## 6. Multi-worker caveats

State is per process: the rule event queue, the audit queue, the audit view throttle and username cache, and every Redis fallback (cooldowns, dedupe, windowed counters, fire-once latches). While Redis is down, several workers undercount windowed counters and may fire a rule once per worker. Rule-cache invalidation is shared through Redis (30 s TTL without it). The audit retention prune runs in each worker (harmless, idempotent).

## 7. First day: one low-severity rule in dev

1. Set `RULE_ENGINE_ENABLED=true`, restart, confirm `Rule Engine runtime started`.
2. Rules → New Rule: trigger `alert.created`, condition `payload.severity` equals `LOW`, action **Notify** (not Create Alert). Set a cooldown of 60 s, save (still disabled).
3. Test tab: run with the sample event; the path should reach Notify. Validate shows no errors.
4. Enable the rule. Create or wait for a LOW alert; check the Logs tab and `select * from rule_engine_execution_logs order by executed_at desc limit 5;`.
5. Check `/admin/audit-logs` shows `rule.create` / `rule.enable` with your user.
6. Roll back by toggling the rule off, or `RULE_ENGINE_ENABLED=false` and a restart.
