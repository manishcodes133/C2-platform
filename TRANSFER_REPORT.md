# Transfer report: APU AUTO mode (hardware laptop hand-off)

Date: 2026-11-19. Branch: `dual`. For the Claude session / engineer continuing on the laptop that is connected to the real APU hardware.

## 1. The one open problem

On the hardware laptop, **AUTO mode never moves the APU**. Manual tracking works.

Latest backend log, after all fixes below were applied there:

```
[APU AUTO] No available APU for target=TARGET-001 (6300977f: mode is MANUAL (click AUTO after every backend restart))
```

The page shows AUTO highlighted, but the backend tracker for APU `6300977f` has `operating_mode == "MANUAL"`.
That is the only thing blocking it: target, DF position, range and bearing logic were already fixed.

### What is NOT known yet (please find out first)
Why does the backend tracker stay MANUAL when the page says AUTO? Candidates, most likely first:
1. The `POST /apu/tracking-mode` request for `6300977f` is refused or never sent (it returns 400 if that APU's tracker is currently `enabled`, i.e. a tracking session is running).
2. The backend restarted after AUTO was clicked (the mode lives in memory only). The page has a self-heal (re-applies AUTO every 2 s when it reads MANUAL), but only if the frontend there is hard-reloaded with the new build.
3. The frontend there is an older build (stale bundle).
4. `6300977f` is not in the page's APU list, so the toggle never sends it a request.

### How to find out (uncommitted logging already added, see section 4)
1. Pull, restart the backend, hard-reload the page (Ctrl+Shift+R).
2. Click AUTO once. Look in the backend log for `[APU MODE] apu=... set to AUTO` (success) or `[APU MODE] apu=... change to AUTO refused/failed: ...` (reason). If `6300977f` never appears, candidate 4.
3. The "No available APU" line now ends with `| trackers: <id8>=<MODE>, ...` listing every tracker the backend knows and its mode.
4. Browser DevTools > Network: look at `/apu/tracking-mode` and `/apu/track?apu_id=...` responses (`operating_mode` field).

## 2. Repo state

- Branch `dual`, in sync with `origin/dual` (pushed by the user).
- Already committed and pushed: merges of `origin/df32` and `origin/apu19`, df31 "layout fov" fix, and the `auto`, `auto2`, `auto3`, `editing fix` commits (all the work below).
- **Uncommitted at the time of writing (2 files, 12 lines):**
  - `backend/app/routers/apu_router.py`: adds `import logging`, a `logger`, and three `[APU MODE]` log lines in `POST /apu/tracking-mode`.
  - `backend/app/services/apu/auto_tracking_service.py`: the "No available APU" line now appends `| trackers: ...`.
  - These are diagnostics only. Commit and pull them (or re-apply them) before testing.
- **Not applied (user rejected the edit):** a frontend change in `FrequencyTable.tsx` that (a) names the APU and reason when a mode change is refused, and (b) shows a one-time toast when the 2-second self-heal call fails. Worth re-doing: the self-heal currently swallows its errors (`.catch(() => undefined)`), which is exactly what hides candidate 1.

## 3. What was done (all committed)

### AUTO mode, backend (`backend/app/services/apu/auto_tracking_service.py`)
- **Root crash fixed:** `calculate_apu_doa()` now requires `range_m` (came in with the dual-axis work). The AUTO service called it without one, so every assignment died with `TypeError ... missing 'range_m'`, swallowed by the TCP listener's error handler. Added `_resolve_auto_range()`: reading's `range_km`/`range_m`, then the DF asset's Circle Range, then `APU_DF_DEFAULT_RANGE_M`. If none exists it logs a clear warning and stays still. **The DF asset (DF-001 here) needs a Circle Range in Admin > Assets** unless the packets carry a range (the sim packets do not).
- **Stale assignment fixed:** `_assignments` was never cleared on manual stop / mode switch, so a target already tracked was skipped as "already assigned". `handle_new_target` now drops an assignment whose tracker is no longer live (still keeps it during homing).
- **Reasons logged:** `_unavailable_reason()` replaces the old boolean check. An APU is offered a target only if: mode is AUTO, not already tracking, connected, homed, not busy, no fault, comm ok. The "No available APU" line lists the reason per APU checked.

### AUTO mode, frontend (`frontend/src/features/df-intelligence/components/FrequencyTable.tsx`)
- MANUAL | AUTO toggle moved out of the APU menu into the table header, before the target selector.
- AUTO applies to **all** APUs (backend picks the nearest available one per target). Switching modes stops any running track first (backend refuses a mode change while tracking). After enabling AUTO it reports which APUs are not ready (not connected / not homed / fault).
- While AUTO: polls `/apu/track` every 2 s; follows the backend-chosen target in the target selector; re-applies AUTO if the backend reports MANUAL; on page load adopts the backend's real mode (`operating_mode` added to `ApuTrackStatus` in `frontend/src/api/apuApi.ts`).
- APU menu button: "AUTO MODE ACTIVE" (disabled until an APU is tracking, then "Stop APU Tracking").

### HPM button
- "Start HPM" under "Start Jammer" in the Simulators menu: finds the HPM whose `signal_source` equals the selected APU's id, then connect, arm, wait for READY (up to 120 s), fire at 50 % (`HPM_START_POWER_PCT`), with a confirm dialog. Stop = stop + disarm. Disarms if a start is refused.
- **Constraint (backend safety, not bypassed):** `apu_interlock` in `backend/app/services/hpm/manager.py` only allows firing when the APU is tracking in **dual-axis** mode and on target. Single-axis APUs and AUTO tracking (single-axis path) can never fire the HPM.

### Jammer (explanation only, no code change)
Start Jammer sends the selected target's original DF packet plus `action:true` to the backend's TCP server on `TCP_LISTENER_HOST:TCP_LISTENER_PORT` (`0.0.0.0:9300`); any TCP client connected to the backend PC on 9300 receives it. Stop sends `{"action":false}`.

### APU asset admin forms
- Icon was not saved: page's APU create call never sent `icon`/`color`; edit never loaded the saved icon (re-save wiped it); table ignored saved icon keys; edit modal had no icon picker. All fixed.
- Edit form could not change IP / connection mode: `AssetsManagementPage.tsx` never passed the `editingApu*` props to `EditAsset`, the edit loader read non-existent fields (`apu_ip_address` ...), and the update payload omitted the connection values. All fixed; loader reads `ip_address`, `port`, `signal_source` (baud), `operator_id` (slave), `device_code` (COM port).
- IP Address section now also has Baud Rate and Slave ID (Add and Edit); Circle Range added to the Add form and sent as `range_m`.
- Table Connection Mode / Baud / COM Address derive from the real fields.
- Slow save fixed: `assets_router.py` create/update now connect the APU in the background (`_sync_apu_connection_in_background`, row copied to a `SimpleNamespace`); the page no longer makes a second, redundant connect call after saving (`useAssetsData.ts`).
- Backend picks simulator vs hardware on save: simulator if the asset name contains "sim" or port is 5004, otherwise hardware.

### Merges and fixes
- `origin/df32` merged (APU AUTO/MANUAL toggle UI + `/apu/tracking-mode` client).
- `origin/apu19` merged: TCP/IP hardware APU, per-sensor X1/X2, manager returns a DISCONNECTED status instead of raising, optional `apu_id` on commands. **Its licensing dev-bypass files were deliberately NOT taken** (`enforcement.py`, `machine.py`, `runtime.py`, `service.py`), and its deletion of `backend/tools/install_machine_identity.ps1` was reverted. `catalog.py` keeps `('audit', 'rule_engine', 'hpm')  # DEV ONLY`.
- APU commands (home/goto/jog/stop/brake/reset) and the status poll now pass the active APU id (query `apu_id`); before, they hit the default controller and failed with "APU drive is not connected" / 422.
- df31's MapView APU FOV arc fix cherry-picked.

## 4. Environment notes
- On the first laptop, Node and pytest were not available, so the frontend was never type-checked or built there, and the backend test suites were never run. Only VS Code diagnostics (`getDiagnostics` with a file `uri`; the global query skips unopened files), `py_compile`, and small smoke scripts were used.
- `AssetsManagementPage.tsx` has an older type error unrelated to this work: `onSelectFenceAsset` is passed to `AssetTable` but not in its props.
- The user's memory notes: dev license bypass lives in 3 files (re-grep "DEV ONLY" before any commit/build). The installer deployment is paused.

## 5. Suggested next steps on the hardware laptop
1. `git pull` (branch `dual`), apply or commit the two uncommitted backend files (section 2).
2. Restart the backend, hard-reload the page, click AUTO, collect the `[APU MODE]` / `[APU AUTO]` log lines and the `/apu/tracking-mode` network response.
3. Fix whatever they reveal (see candidates). Re-apply the rejected frontend visibility change.
4. Make sure the DF asset has a Circle Range, and that the APU is connected and homed.
5. Optional follow-ups the user has not decided: persist AUTO to disk so it survives backend restarts; AUTO tracking for dual-axis APUs (currently single-axis path); different HPM power or a power slider.
