import React, { useMemo, useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";
import { getDfForwarderStatus, sendDfForwarderNow } from "../services/dfForwarderApi";
import {
  apuApi,
  apuErrorMessage,
  listApuAssets,
  type ApuAssetOption,
  type ApuTrackStatus,
} from "../../../api/apuApi";

import { getAssets, type AssetRecord } from "../../../api/assets";
import { hpmApi, hpmErrorMessage } from "../../../api/hpmApi";

import { Radio, ChevronDown, Filter, Zap } from "lucide-react";
import toast from "react-hot-toast";
import { ShieldAlert } from "lucide-react";
import { GameToast } from "../../../components/layout/GameToast";


export default function FrequencyTable() {
  const { frequencyFilteredRecords, systemIds, selectedSystems } =
    useDFContext();
  const { theme } = useTheme();

  const isDark = theme.mode === "dark";
  const [selectedTargetId, setSelectedTargetId] = useState("ALL");

  const ALL_COLUMNS = [
    { id: "SYSTEM ID", label: "System ID" },
    { id: "TARGET ID", label: "Target ID" },
    { id: "MODULATION", label: "Modulation" },
    { id: "TARGET TYPE", label: "Target Type" },
    { id: "CATEGORY", label: "Category" },
    { id: "COUNTRY", label: "Country" },
    { id: "PROFILE ID", label: "Profile ID" },
    { id: "SOURCE", label: "Source" },
    { id: "SEQ", label: "Sequence" },
    { id: "SCHEMA", label: "Schema" },
    { id: "FREQUENCY", label: "Frequency" },
    { id: "BW", label: "BW" },
    { id: "POWER", label: "Power" },
    { id: "SNR", label: "SNR" },
    { id: "DOA", label: "DOA" },
    { id: "DOA AVG", label: "DOA Avg" },
    { id: "DOA STD", label: "DOA Std" },
    { id: "PEAK", label: "Peak" },
    { id: "DURATION", label: "Duration" },
    { id: "STATUS", label: "Status" },
    { id: "LAT", label: "Latitude" },
    { id: "LON", label: "Longitude" },
    { id: "TIME", label: "Time" },
    { id: "PACKET TIME", label: "Packet Time" },
  ];

  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(
    Object.fromEntries(ALL_COLUMNS.map((col) => [col.id, true]))
  );

  const [showFilter, setShowFilter] = useState(false);
  const [simulatorMenuOpen, setSimulatorMenuOpen] = useState(false);
  const [jammerLoading, setJammerLoading] = useState(false);
  // Tracks whether the jammer has been started (controls Start/Stop toggle)
  const [jammerActive, setJammerActive] = useState(false);

  // Reusable custom toast matching APU simulator design
  const showToast = (
    type: "save" | "edit" | "delete" | "error",
    title: string,
    message: string
  ) => {
    toast.custom(
      (t) => (
        <GameToast
          t={t}
          type={type}
          title={title}
          message={message}
        />
      ),
      {
        duration: 4000,
        position: "top-right",
      }
    );
  };

  // Stop the jammer: send a single packet containing only action:false
  const handleStopJammerClick = async () => {
    const matchingRecord =
      rows.find((row) => row.target_id === selectedTargetId) ||
      frequencyFilteredRecords.find((row) => row.target_id === selectedTargetId);

    const systemId =
      (matchingRecord && matchingRecord.system_id) ||
      selectedSystems[0] ||
      systemIds[0];

    if (!systemId) {
      showToast(
        "error",
        "NO SYSTEM AVAILABLE",
        "No DF system is available to stop the jammer."
      );
      return;
    }

    // Stop Jammer: send ONLY the action flag set to false.
    const nullPayload: Record<string, any> = { action: false };

    // In AUTO the jammer is resent every second and restarted on the next tick. Release it and
    // remember this target so AUTO does not start it again until the target or mode changes.
    jammerSuppressedRef.current = engagedRef.current?.targetId ?? selectedTargetId;
    if (engagedRef.current?.kind === "JAMMER") engagedRef.current = null;

    setJammerLoading(true);
    try {
      const res = await sendDfForwarderNow({
        system_id: systemId,
        reading: nullPayload,
      });

      setJammerActive(false);
      setSimulatorMenuOpen(false);
      const clientsCount = res?.clients_count ?? 0;
      showToast(
        "save",
        "JAMMER STOPPED",
        `Jammer stopped${selectedTargetId !== "ALL" ? ` for ${selectedTargetId}` : ""}.${clientsCount > 0
          ? ` Dispatched to ${clientsCount} connected TCP client(s).`
          : " Listening on port 9300."
        }`
      );
    } catch (error: any) {
      const detail =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        error?.message ||
        "Unknown error";
      showToast(
        "error",
        "STOP JAMMER FAILED",
        `Failed to stop Jammer: ${detail}`
      );
    } finally {
      setJammerLoading(false);
    }
  };

  // Build the DF packet the jammer receives for a target: the exact packet the DF sent,
  // plus action:true. Used by the Start Jammer button and by AUTO mode.
  const buildJammerPacket = (
    targetId: string
  ): { systemId: string; packet: Record<string, any>; record: any } | null => {
    const matchingRecord =
      rows.find((row) => row.target_id === targetId) ||
      frequencyFilteredRecords.find((row) => row.target_id === targetId);

    if (!matchingRecord) return null;

    const systemId =
      matchingRecord.system_id || selectedSystems[0] || systemIds[0];

    if (!systemId) return null;

    // Forward the EXACT data received from the DF, adding only action: true.
    const raw = matchingRecord.raw && typeof matchingRecord.raw === "object" ? matchingRecord.raw : {};

    let rawDataToSend: Record<string, any>;
    if (Object.keys(raw).length > 0) {
      // Authentic DF packet available — send it as-is plus the action flag.
      rawDataToSend = { ...raw, action: true };
    } else {
      // Fallback: no raw packet, reconstruct the fields from the row.
      rawDataToSend = {
        schema_version: matchingRecord.schema_version ?? 1,
        source: matchingRecord.source ?? "simulation",
        country: matchingRecord.country,
        station_id: (matchingRecord as any).station_id || systemId,
        target_id: matchingRecord.target_id,
        profile_id: matchingRecord.profile_id,
        target_type: matchingRecord.target_type,
        category: matchingRecord.category,
        sequence: matchingRecord.sequence,
        timestamp: matchingRecord.packet_time ?? matchingRecord.timestamp,
        frequency_hz: matchingRecord.freq ? Number(matchingRecord.freq) * 1e6 : undefined,
        bandwidth_hz: matchingRecord.bw !== undefined ? Number(matchingRecord.bw) * 1e3 : undefined,
        modulation: matchingRecord.modulation,
        azimuth_deg:
          matchingRecord.doa !== undefined && !isNaN(matchingRecord.doa)
            ? Number(matchingRecord.doa)
            : undefined,
        rssi_dbm: matchingRecord.power !== undefined ? Number(matchingRecord.power) : undefined,
        snr_db: matchingRecord.snr !== undefined ? Number(matchingRecord.snr) : undefined,
        bearing_stddev_deg: matchingRecord.doa_std !== undefined ? Number(matchingRecord.doa_std) : 0.0,
        detected: true,
        action: true,
      };
    }

    // Remove any undefined keys so only authentic DF fields are forwarded
    Object.keys(rawDataToSend).forEach((k) => {
      if (rawDataToSend[k] === undefined) {
        delete rawDataToSend[k];
      }
    });

    return { systemId, packet: rawDataToSend, record: matchingRecord };
  };

  // Send exactly one data packet for the selected target to Jammer Simulator (one click = one data share)
  const handleJammerSimulatorClick = async () => {
    // When already started, this click acts as Stop Jammer
    if (jammerActive) {
      await handleStopJammerClick();
      return;
    }

    if (selectedTargetId === "ALL") {
      showToast(
        "error",
        "TARGET SELECTION REQUIRED",
        "Please select a specific Target ID before sharing data with Jammer Simulator."
      );
      return;
    }

    const built = buildJammerPacket(selectedTargetId);

    if (!built) {
      const hasRecord =
        rows.some((row) => row.target_id === selectedTargetId) ||
        frequencyFilteredRecords.some((row) => row.target_id === selectedTargetId);
      showToast(
        "error",
        hasRecord ? "NO SYSTEM AVAILABLE" : "LIVE TARGET NOT FOUND",
        hasRecord
          ? "No DF system is available for the selected target."
          : `No live reading available for ${selectedTargetId}.`
      );
      return;
    }

    const { systemId, packet: rawDataToSend, record: matchingRecord } = built;

    setJammerLoading(true);
    try {
      const res = await sendDfForwarderNow({
        system_id: systemId,
        reading: rawDataToSend,
      });

      setJammerActive(true);
      setSimulatorMenuOpen(false);
      const clientsCount = res?.clients_count ?? 0;
      const doaVal = matchingRecord.doa ?? rawDataToSend.azimuth_deg;
      const doaStr =
        doaVal !== undefined && !isNaN(doaVal)
          ? ` (Azimuth ${Number(doaVal).toFixed(0)}°)`
          : "";
      showToast(
        "save",
        "JAMMER STARTED",
        `Jammer activated for ${selectedTargetId}${doaStr}.${clientsCount > 0
          ? ` Dispatched to ${clientsCount} connected TCP client(s).`
          : " Listening on port 9300."
        }`
      );
    } catch (error: any) {
      const detail =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        error?.message ||
        "Unknown error";
      showToast(
        "error",
        "START JAMMER FAILED",
        `Failed to send data to Jammer Simulator: ${detail}`
      );
    } finally {
      setJammerLoading(false);
    }
  };
  const [apuLoading, setApuLoading] = useState(false);
  const [apuTrack, setApuTrack] = useState<ApuTrackStatus | null>(null);

  type ApuOperatingMode = "AUTO" | "MANUAL";

  const [apuOperatingMode, setApuOperatingMode] =
    useState<ApuOperatingMode>("MANUAL");

  const [modeLoading, setModeLoading] = useState(false);

  const [apuOptions, setApuOptions] = useState<ApuAssetOption[]>([]);
  const [selectedApuId, setSelectedApuId] = useState("");
  const [apuListLoading, setApuListLoading] = useState(false);

  // Dual-axis APUs hold this elevation while tracking (default 30 deg); editable any time.
  const [apuElevation, setApuElevation] = useState("30");
  const selectedApuIsDual =
    apuOptions.find((apu) => apu.id === selectedApuId)?.apu_connection_type === "DUAL";
  const parsedElevation = apuElevation.trim() === "" ? NaN : Number(apuElevation);
  const elevationValid =
    Number.isFinite(parsedElevation) && parsedElevation >= -90 && parsedElevation <= 90;

  const isTrackingSelected =
    !!apuTrack?.enabled && apuTrack.target_id === selectedTargetId;


  useEffect(() => {
    let cancelled = false;

    const loadApus = async () => {
      setApuListLoading(true);

      try {
        const apus = await listApuAssets();

        if (cancelled) return;

        setApuOptions(apus);

        // Automatically select the first APU when none is selected.
        setSelectedApuId((current) => {
          if (current && apus.some((apu) => apu.id === current)) {
            return current;
          }

          return apus[0]?.id ?? "";
        });
      } catch (error) {
        if (!cancelled) {
          showToast(
            "error",
            "APU LIST FAILED",
            apuErrorMessage(error)
          );
        }
      } finally {
        if (!cancelled) {
          setApuListLoading(false);
        }
      }
    };

    void loadApus();

    return () => {
      cancelled = true;
    };
  }, []);


  // ---------------------------------------------------------------------
  // HPM (high power microwave) mounted on the selected APU
  // ---------------------------------------------------------------------
  // Same power the HPM control card starts at; the confirmation shows it.
  const HPM_START_POWER_PCT = 50;
  // Arming preheats the unit; wait this long for READY before giving up.
  const HPM_READY_TIMEOUT_MS = 120_000;

  const [hpmAsset, setHpmAsset] = useState<AssetRecord | null>(null);
  const [hpmFiring, setHpmFiring] = useState(false);
  const [hpmLoading, setHpmLoading] = useState(false);

  // An HPM belongs to one APU: its signal_source holds that APU's asset id.
  useEffect(() => {
    if (!selectedApuId) {
      setHpmAsset(null);
      setHpmFiring(false);
      return;
    }

    let cancelled = false;

    const loadHpm = async () => {
      try {
        const res = await getAssets();
        const hpm =
          res.data.find(
            (a) =>
              (a.type ?? "").toUpperCase() === "HPM" &&
              String(a.signal_source ?? "") === selectedApuId
          ) ?? null;

        if (cancelled) return;
        setHpmAsset(hpm);

        if (hpm) {
          const st = await hpmApi.status(String(hpm.id)).catch(() => null);
          if (!cancelled) setHpmFiring(st?.intent === "FIRING");
        } else {
          setHpmFiring(false);
        }
      } catch {
        if (!cancelled) setHpmAsset(null);
      }
    };

    void loadHpm();

    return () => {
      cancelled = true;
    };
  }, [selectedApuId, simulatorMenuOpen]);

  // connect -> arm -> wait for READY -> fire. onArmed runs right after arming so the
  // caller can disarm if a later step fails. Throws when the unit refuses.
  const armAndFireHpm = async (
    id: string,
    onArmed?: () => void,
    isCancelled: () => boolean = () => false
  ) => {
    const current = await hpmApi.status(id).catch(() => null);
    if (!current?.connected) {
      await hpmApi.connect(id);
    }

    await hpmApi.arm(id);
    onArmed?.();

    // Arming starts the preheat; the unit refuses to fire until it reports READY.
    const deadline = Date.now() + HPM_READY_TIMEOUT_MS;
    let ready = false;
    while (Date.now() < deadline) {
      if (isCancelled()) throw new Error("HPM start cancelled.");
      const st = await hpmApi.status(id);
      if (st.device?.alarm) {
        throw new Error(`HPM alarm ${st.device.alarm_code}: emission is blocked.`);
      }
      if (st.device?.mw_ready && ["READY", "RUN"].includes(st.device.state)) {
        ready = true;
        break;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }

    if (!ready) {
      throw new Error(
        `HPM did not become ready within ${HPM_READY_TIMEOUT_MS / 1000} s (still preheating).`
      );
    }

    if (isCancelled()) throw new Error("HPM start cancelled.");
    await hpmApi.fire(id, HPM_START_POWER_PCT);
  };

  // Start: connect -> arm -> fire. The backend refuses to fire unless the mounting
  // APU is tracking and on target (interlock), and stops by itself if it leaves.
  const handleHpmClick = async () => {
    if (!hpmAsset) {
      showToast("error", "NO HPM", "No HPM is mounted on the selected APU.");
      return;
    }

    const id = String(hpmAsset.id);
    const name = hpmAsset.name ?? "HPM";

    if (hpmFiring) {
      setHpmLoading(true);
      try {
        await hpmApi.stop(id);
        await hpmApi.disarm(id).catch(() => undefined);
        setHpmFiring(false);
        setSimulatorMenuOpen(false);
        showToast("save", "HPM STOPPED", `${name} stopped and set to SAFE.`);
      } catch (error) {
        showToast("error", "STOP HPM FAILED", hpmErrorMessage(error));
      } finally {
        setHpmLoading(false);
      }
      return;
    }

    const ok = window.confirm(
      `START ${name} at ${HPM_START_POWER_PCT} % power?

` +
        "The unit is armed and preheats first (this can take a while). Microwave " +
        "emission starts automatically once it is ready, and only if the APU is " +
        "tracking a target and on target. It stops if the APU leaves the target."
    );
    if (!ok) return;

    setHpmLoading(true);
    let armed = false;

    try {
      await armAndFireHpm(id, () => {
        armed = true;
      });

      setHpmFiring(true);
      setSimulatorMenuOpen(false);
      showToast("save", "HPM STARTED", `${name} is emitting at ${HPM_START_POWER_PCT} %.`);
    } catch (error) {
      // Never leave the unit armed after a refused start.
      if (armed) {
        await hpmApi.disarm(id).catch(() => undefined);
      }
      showToast("error", "START HPM FAILED", hpmErrorMessage(error));
    } finally {
      setHpmLoading(false);
    }
  };

  // MANUAL / AUTO applies to every APU: in AUTO the backend picks the nearest
  // available APU for each incoming target and points it at that target.
  const applyApuMode = async (mode: ApuOperatingMode): Promise<boolean> => {
    if (mode === apuOperatingMode || modeLoading) return false;

    if (apuOptions.length === 0) {
      showToast("error", "NO APU", "No APU is configured.");
      return false;
    }

    setModeLoading(true);

    try {
      const results = await Promise.allSettled(
        apuOptions.map(async (apu) => {
          // The backend refuses a mode change while a tracking session is
          // running, so stop any session first (manual or auto).
          const track = await apuApi.trackStatus(apu.id).catch(() => null);
          if (track?.enabled) {
            await apuApi.trackStop(apu.id);
          }
          return apuApi.setTrackingMode(apu.id, mode);
        })
      );

      const failed = results.filter((r) => r.status === "rejected");

      if (failed.length === results.length) {
        throw (failed[0] as PromiseRejectedResult).reason;
      }

      setApuOperatingMode(mode);
      setApuTrack(null);

      // AUTO only moves an APU that is connected, homed, idle and fault-free.
      // Say which ones are not ready, otherwise nothing seems to happen.
      let notReady: string[] = [];
      if (mode === "AUTO") {
        const statuses = await Promise.allSettled(
          apuOptions.map((apu) => apuApi.status(apu.id))
        );
        notReady = statuses.flatMap((r, i) => {
          const name = apuOptions[i].name;
          if (r.status !== "fulfilled") return [`${name}: no answer`];
          const st = r.value;
          if (!st.connected) return [`${name}: not connected`];
          if (!st.homed) return [`${name}: not homed (press HOME)`];
          if (st.fault) return [`${name}: fault`];
          return [];
        });
      }

      if (failed.length) {
        showToast(
          "error",
          "APU MODE UPDATED",
          `Switched to ${mode}, but ${failed.length} of ${results.length} APUs did not respond.`
        );
      } else if (notReady.length === apuOptions.length) {
        showToast(
          "error",
          "AUTO MODE: NO APU READY",
          `${notReady.join(" · ")}. AUTO starts once an APU is connected and homed.`
        );
      } else {
        showToast(
          "save",
          "APU MODE UPDATED",
          mode === "AUTO"
            ? notReady.length
              ? `AUTO on. Not ready: ${notReady.join(" · ")}.`
              : "AUTO: APUs will follow targets automatically."
            : "MANUAL: select a target and start the APU yourself."
        );
      }
      return true;
    } catch (error) {
      showToast("error", "MODE CHANGE FAILED", apuErrorMessage(error));
      return false;
    } finally {
      setModeLoading(false);
    }
  };

  // The operating mode lives in backend memory, so a backend restart silently puts every
  // APU back to MANUAL. When the page opens, show the mode the backend really has.
  useEffect(() => {
    if (apuOptions.length === 0) return;

    let cancelled = false;

    void Promise.allSettled(apuOptions.map((apu) => apuApi.trackStatus(apu.id))).then(
      (results) => {
        if (cancelled) return;
        const anyAuto = results.some(
          (r) => r.status === "fulfilled" && r.value.operating_mode === "AUTO"
        );
        if (anyAuto) setApuOperatingMode("AUTO");
      }
    );

    return () => {
      cancelled = true;
    };
  }, [apuOptions]);

  // In AUTO the backend chooses the target and the APU. Follow it so the target
  // selector and the APU menu show what is being tracked. If the backend lost the
  // AUTO flag (it restarted), set it again instead of showing AUTO while doing nothing.
  useEffect(() => {
    if (apuOperatingMode !== "AUTO" || apuOptions.length === 0) return;

    let cancelled = false;

    const poll = async () => {
      const statuses = await Promise.allSettled(
        apuOptions.map((apu) => apuApi.trackStatus(apu.id))
      );

      if (cancelled) return;

      statuses.forEach((r, i) => {
        if (
          r.status === "fulfilled" &&
          r.value.operating_mode === "MANUAL" &&
          !r.value.enabled
        ) {
          void apuApi.setTrackingMode(apuOptions[i].id, "AUTO").catch(() => undefined);
        }
      });

      const active = statuses
        .map((r) => (r.status === "fulfilled" ? r.value : null))
        .find((st) => st?.enabled);

      if (active) {
        setApuTrack(active);
        if (active.target_id) {
          setSelectedTargetId(active.target_id);
        }
      } else {
        setApuTrack((current) => (current?.enabled ? null : current));
      }
    };

    void poll();
    const timer = window.setInterval(poll, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [apuOperatingMode, apuOptions]);

  // ---------------------------------------------------------------------
  // AUTO effector: what starts by itself once the APU is on target
  // ---------------------------------------------------------------------
  type AutoEffector = "JAMMER" | "HPM" | "TRACK";

  type HpmChoice = {
    asset: AssetRecord;
    apuId: string;
    apuName: string;
    /** Only a dual-axis APU can satisfy the HPM safety interlock. */
    canFire: boolean;
    reason: string | null;
  };

  const [autoEffector, setAutoEffector] = useState<AutoEffector>("TRACK");
  const [effectorDialog, setEffectorDialog] = useState<{
    jammerClients: number | null;
    hpms: HpmChoice[];
  } | null>(null);
  const [effectorBusy, setEffectorBusy] = useState(false);

  // What AUTO has started, so it can be stopped when the target is lost or mode changes.
  const engagedRef = useRef<{
    kind: "JAMMER" | "HPM";
    targetId: string;
    systemId?: string;
    hpmId?: string;
    hpmName?: string;
  } | null>(null);
  const engagingRef = useRef(false);
  // Target whose jammer the operator stopped by hand; AUTO leaves it alone until the target
  // changes or AUTO is switched again.
  const jammerSuppressedRef = useRef<string | null>(null);
  const autoEffectorRef = useRef<AutoEffector>("TRACK");
  const hpmChoicesRef = useRef<HpmChoice[]>([]);
  const buildPacketRef = useRef(buildJammerPacket);
  buildPacketRef.current = buildJammerPacket;
  autoEffectorRef.current = autoEffector;

  const stopEngagedEffector = async (reason: string) => {
    const engaged = engagedRef.current;
    if (!engaged) return;
    engagedRef.current = null;

    try {
      if (engaged.kind === "JAMMER" && engaged.systemId) {
        await sendDfForwarderNow({ system_id: engaged.systemId, reading: { action: false } });
        setJammerActive(false);
        showToast("save", "AUTO: JAMMER STOPPED", `${engaged.targetId}: ${reason}.`);
      } else if (engaged.kind === "HPM" && engaged.hpmId) {
        await hpmApi.stop(engaged.hpmId);
        await hpmApi.disarm(engaged.hpmId).catch(() => undefined);
        setHpmFiring(false);
        showToast("save", "AUTO: HPM STOPPED", `${engaged.hpmName ?? "HPM"}: ${reason}.`);
      }
    } catch (error) {
      showToast(
        "error",
        engaged.kind === "HPM" ? "AUTO: STOP HPM FAILED" : "AUTO: STOP JAMMER FAILED",
        engaged.kind === "HPM" ? hpmErrorMessage(error) : apuErrorMessage(error)
      );
    }
  };

  // MANUAL / AUTO switch. AUTO first asks what to start once the APU is on target.
  const handleApuModeChange = async (mode: ApuOperatingMode) => {
    if (mode === apuOperatingMode || modeLoading) return;

    if (mode === "MANUAL") {
      await stopEngagedEffector("switched to MANUAL");
      setAutoEffector("TRACK");
      await applyApuMode("MANUAL");
      return;
    }

    if (apuOptions.length === 0) {
      showToast("error", "NO APU", "No APU is configured.");
      return;
    }

    setEffectorBusy(true);
    try {
      const [fwd, assets] = await Promise.all([
        getDfForwarderStatus().catch(() => null),
        getAssets().catch(() => null),
      ]);

      const hpms: HpmChoice[] = (assets?.data ?? [])
        .filter((a) => (a.type ?? "").toUpperCase() === "HPM")
        .flatMap((a) => {
          const apu = apuOptions.find((o) => o.id === String(a.signal_source ?? ""));
          if (!apu) return [];
          const dual = apu.apu_connection_type === "DUAL";
          return [
            {
              asset: a,
              apuId: apu.id,
              apuName: apu.name,
              canFire: dual,
              reason: dual
                ? null
                : `${apu.name} is a single-axis APU; the HPM safety interlock needs dual-axis tracking.`,
            },
          ];
        });

      hpmChoicesRef.current = hpms;
      setEffectorDialog({ jammerClients: fwd?.connected_clients_count ?? null, hpms });
    } finally {
      setEffectorBusy(false);
    }
  };

  const confirmAutoEffector = async (choice: AutoEffector) => {
    setEffectorDialog(null);
    const ok = await applyApuMode("AUTO");
    if (!ok) return;

    setAutoEffector(choice);
    showToast(
      "save",
      "AUTO EFFECTOR",
      choice === "JAMMER"
        ? "The jammer starts when the APU is on target."
        : choice === "HPM"
          ? "The HPM starts when the APU is on target."
          : "AUTO will only track; nothing else starts."
    );
  };

  // Once a second in AUTO: when the APU is on target start the chosen effector (once per
  // target); stop it when the target is lost or the APU moves to another target.
  useEffect(() => {
    if (apuOperatingMode !== "AUTO" || autoEffector === "TRACK" || apuOptions.length === 0) {
      return;
    }

    let cancelled = false;
    let resendFailed = false;
    jammerSuppressedRef.current = null;

    const tick = async () => {
      if (engagingRef.current) return;

      const statuses = await Promise.allSettled(
        apuOptions.map((apu) => apuApi.trackStatus(apu.id))
      );
      if (cancelled) return;

      const active = statuses
        .map((r) => (r.status === "fulfilled" ? r.value : null))
        .find((st) => st?.enabled && st.target_id);

      // On target: the backend says so (dual-axis); a single-axis APU reports no flag,
      // so it counts once it has been commanded without error.
      const onTarget =
        !!active &&
        (active.on_target === true ||
          (active.on_target == null && !active.last_error && active.last_command != null));

      const engaged = engagedRef.current;

      if (engaged && (!active || !onTarget || active.target_id !== engaged.targetId)) {
        engagingRef.current = true;
        try {
          await stopEngagedEffector(
            !active
              ? "target lost"
              : active.target_id !== engaged.targetId
                ? "APU changed target"
                : "APU left the target"
          );
        } finally {
          engagingRef.current = false;
        }
        return;
      }

      // Jammer already started and the APU is still on the same target: keep sending the
      // latest DF packet (action: true) every tick until AUTO stops it.
      if (engaged && engaged.kind === "JAMMER") {
        const built = buildPacketRef.current(engaged.targetId);
        if (built) {
          engagingRef.current = true;
          try {
            await sendDfForwarderNow({ system_id: built.systemId, reading: built.packet });
            resendFailed = false;
          } catch (error) {
            // Report once per failure streak, not every second.
            if (!resendFailed) {
              showToast("error", "AUTO: JAMMER SEND FAILED", apuErrorMessage(error));
            }
            resendFailed = true;
          } finally {
            engagingRef.current = false;
          }
        }
        return;
      }

      // The operator stopped the jammer for this target: do not restart it. Forget the stop
      // once the target is lost or a different one is tracked.
      if (jammerSuppressedRef.current) {
        if (active?.target_id === jammerSuppressedRef.current) return;
        jammerSuppressedRef.current = null;
      }

      if (engaged || !active || !onTarget || !active.target_id) return;

      const targetId = active.target_id;
      engagingRef.current = true;

      try {
        if (autoEffectorRef.current === "JAMMER") {
          const built = buildPacketRef.current(targetId);
          if (!built) return;
          await sendDfForwarderNow({ system_id: built.systemId, reading: built.packet });
          engagedRef.current = { kind: "JAMMER", targetId, systemId: built.systemId };
          setJammerActive(true);
          showToast("save", "AUTO: JAMMER STARTED", `Jammer started for ${targetId}.`);
        } else {
          const choice = hpmChoicesRef.current.find((c) => c.apuId === active.apu_id && c.canFire);
          if (!choice) return;
          const id = String(choice.asset.id);
          const name = choice.asset.name ?? "HPM";
          let armed = false;
          try {
            await armAndFireHpm(
              id,
              () => {
                armed = true;
              },
              () => cancelled || autoEffectorRef.current !== "HPM"
            );
            engagedRef.current = { kind: "HPM", targetId, hpmId: id, hpmName: name };
            setHpmFiring(true);
            showToast("save", "AUTO: HPM STARTED", `${name} is emitting at ${HPM_START_POWER_PCT} %.`);
          } catch (error) {
            if (armed) await hpmApi.disarm(id).catch(() => undefined);
            showToast("error", "AUTO: HPM NOT STARTED", hpmErrorMessage(error));
          }
        }
      } catch (error) {
        showToast("error", "AUTO: START FAILED", apuErrorMessage(error));
      } finally {
        engagingRef.current = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      // Leaving AUTO (or closing the page) must not leave an effector running.
      void stopEngagedEffector("AUTO ended");
    };
  }, [apuOperatingMode, autoEffector, apuOptions]);

  // Point the APU at the selected target's DOA; the backend keeps following
  // the target's live DOA until tracking is stopped.
  const handleApuSimulatorClick = async () => {
    const showApuToast = showToast;

    // Require an APU selection before starting or stopping tracking.
    if (!selectedApuId) {
      showApuToast(
        "error",
        "APU REQUIRED",
        "Please select an APU before starting or stopping tracking."
      );
      return;
    }

    const selectedApu = apuOptions.find(
      (apu) => apu.id === selectedApuId
    );

    const apuName = selectedApu?.name ?? selectedApuId;

    // Stop tracking for the selected APU.
    if (isTrackingSelected) {
      setApuLoading(true);

      try {
        const status = await apuApi.trackStop(selectedApuId);

        setApuTrack(status);
        setSimulatorMenuOpen(false);

        showApuToast(
          "save",
          "APU TRACKING STOPPED",
          `APU ${apuName} stopped tracking ${selectedTargetId}.`
        );
      } catch (error) {
        showApuToast(
          "error",
          "STOP FAILED",
          `Failed to stop tracking on APU ${apuName}: ${apuErrorMessage(error)}`
        );
      } finally {
        setApuLoading(false);
      }

      return;
    }

    // Require a specific Target ID.
    if (selectedTargetId === "ALL") {
      showApuToast(
        "error",
        "TARGET SELECTION REQUIRED",
        "Please select a specific Target ID before starting APU tracking."
      );
      return;
    }

    // Find the latest live record for the selected target.
    const matchingRecord = rows.find(
      (row) => row.target_id === selectedTargetId
    );

    if (!matchingRecord) {
      showApuToast(
        "error",
        "LIVE TARGET NOT FOUND",
        `No live reading is available for ${selectedTargetId}.`
      );
      return;
    }

    // Validate the DOA before sending it.
    const doa = Number.isFinite(matchingRecord.doa)
      ? matchingRecord.doa
      : undefined;

    // A dual-axis APU also needs a valid elevation (-90 to +90).
    if (selectedApuIsDual && !elevationValid) {
      showApuToast(
        "error",
        "ELEVATION INVALID",
        "Enter an elevation between -90 and 90 degrees."
      );
      return;
    }

    setApuLoading(true);

    try {
      // Send the selected asset UUID as apu_id.
      const status = await apuApi.trackTarget(
        selectedApuId,
        selectedTargetId,
        matchingRecord.system_id || undefined,
        doa,
        selectedApuIsDual ? parsedElevation : undefined
      );

      setApuTrack(status);
      if (status.el_target != null) setApuElevation(String(status.el_target));
      setSimulatorMenuOpen(false);

      if (status.last_error) {
        showApuToast(
          "error",
          "APU MOVEMENT REFUSED",
          `APU ${apuName} received the tracking request for ${selectedTargetId}, but movement was refused: ${status.last_error}`
        );
      } else {
        const doaText =
          doa !== undefined ? ` (DOA ${doa.toFixed(0)}°)` : "";

        showApuToast(
          "save",
          "APU TRACKING STARTED",
          `APU ${apuName} is tracking ${selectedTargetId}${doaText}.`
        );
      }
    } catch (error) {
      showApuToast(
        "error",
        "TRACKING FAILED",
        `Failed to start tracking on APU ${apuName}: ${apuErrorMessage(error)}`
      );
    } finally {
      setApuLoading(false);
    }
  };

  // Change the elevation of a dual-axis APU that is already tracking; applied at once.
  const handleApuElevationSet = async () => {
    if (!selectedApuId || !elevationValid) {
      showToast("error", "ELEVATION INVALID", "Enter an elevation between -90 and 90 degrees.");
      return;
    }
    try {
      const status = await apuApi.trackElevation(selectedApuId, parsedElevation);
      setApuTrack(status);
      showToast("save", "ELEVATION SET", `APU elevation set to ${parsedElevation}°.`);
    } catch (error) {
      showToast("error", "ELEVATION FAILED", apuErrorMessage(error));
    }
  };

  const simulatorButtonRef = useRef<HTMLButtonElement>(null);
  const [simulatorPosition, setSimulatorPosition] = useState({ top: 0, left: 0 });

  // Re-evaluate target expiry every second
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // One row per station + target, showing its latest reading (updated in place).
  // A target that has not reported for TARGET_TTL_MS is dropped.
  const rows = useMemo(() => {
    const TARGET_TTL_MS = 10000;
    const latest = new Map<string, (typeof frequencyFilteredRecords)[number]>();
    for (const rec of frequencyFilteredRecords) {
      const key = `${rec.system_id}|${rec.target_id ?? ""}`;
      const prev = latest.get(key);
      if (!prev || (rec.timestamp ?? "") > (prev.timestamp ?? "")) latest.set(key, rec);
    }
    return [...latest.values()]
      .filter((r) => {
        const t = r.timestamp ? new Date(r.timestamp).getTime() : 0;
        return nowTick - t <= TARGET_TTL_MS;
      })
      .sort(
        (a, b) =>
          a.system_id.localeCompare(b.system_id) ||
          (a.target_id ?? "").localeCompare(b.target_id ?? "")
      );
  }, [frequencyFilteredRecords, nowTick]);

  const targetOptions = useMemo(
    () =>
      [...new Set(rows.map((row) => row.target_id).filter(
        (targetId): targetId is string => Boolean(targetId)
      ))].sort((a, b) => a.localeCompare(b)),
    [rows]
  );

  const displayedRows = useMemo(
    () =>
      selectedTargetId === "ALL"
        ? rows
        : rows.filter((row) => row.target_id === selectedTargetId),
    [rows, selectedTargetId]
  );

  // Keep the simulator menu inside the viewport and align it with its button.
  const updateSimulatorPosition = () => {
    if (!simulatorButtonRef.current) return;

    const rect = simulatorButtonRef.current.getBoundingClientRect();

    const menuWidth = 230;
    const menuHeight = 250;
    const gap = 6;
    const viewportPadding = 8;

    // Keep the popup inside the horizontal viewport.
    const left = Math.max(
      viewportPadding,
      Math.min(
        rect.right - menuWidth,
        window.innerWidth - menuWidth - viewportPadding
      )
    );

    // Always position the popup above the Simulators button.
    const availableHeight = Math.max(
      100,
      rect.top - gap - viewportPadding
    );

    const height = Math.min(menuHeight, availableHeight);

    setSimulatorPosition({
      top: Math.max(viewportPadding, rect.top - height - gap),
      left,
    });
  };

  const openSimulatorMenu = () => {
    if (!simulatorMenuOpen) {
      updateSimulatorPosition();
    }
    setSimulatorMenuOpen((previous) => !previous);
  };

  useEffect(() => {
    if (!simulatorMenuOpen) return;

    updateSimulatorPosition();
    window.addEventListener("resize", updateSimulatorPosition);
    window.addEventListener("scroll", updateSimulatorPosition, true);

    return () => {
      window.removeEventListener("resize", updateSimulatorPosition);
      window.removeEventListener("scroll", updateSimulatorPosition, true);
    };
  }, [simulatorMenuOpen]);

  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const [filterPosition, setFilterPosition] = useState<React.CSSProperties>({});

  const colors = useMemo(
    () => ({
      bg: isDark ? "#060d1a" : "#ffffff",
      border: isDark ? "#18324c" : "#d6dee8",
      text: isDark ? "#e2f0ff" : "#111827",
      muted: isDark ? "#8ba3c0" : "#64748b",
      headerBg: isDark ? "#0a1727" : "#f3f6fc",
      rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f8fafc",
      primary: theme?.colors?.primary || (isDark ? "#00e5ff" : "#0284c7"),
      menuBg: isDark ? "#101c2b" : "#ffffff",
    }),
    [isDark, theme]
  );

  const activeCount =
    selectedSystems.length > 0 ? selectedSystems.length : systemIds.length;

  const TH: React.CSSProperties = {
    padding: "8px 12px",
    textAlign: "left",
    fontSize: 10,
    fontWeight: 800,
    fontFamily: "'Inter', system-ui, sans-serif",
    letterSpacing: "0.5px",
    color: colors.text,
    borderBottom: `1px solid ${colors.border}`,
    background: colors.bg,
    whiteSpace: "nowrap",
    position: "sticky",
    top: 0,
    zIndex: 2,
  };

  const TD: React.CSSProperties = {
    padding: "7px 12px",
    fontSize: 12,
    fontFamily: "'Inter', system-ui, sans-serif",
    color: colors.text,
    borderBottom: `1px solid ${colors.border}`,
    whiteSpace: "nowrap",
    fontWeight: 500,
  };

  const updateFilterPosition = () => {
    const rect = filterButtonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const width = 180;
    const maxHeight = Math.min(400, window.innerHeight * 0.6);
    const openAbove =
      window.innerHeight - rect.bottom < maxHeight &&
      rect.top > window.innerHeight - rect.bottom;

    setFilterPosition({
      position: "fixed",
      width,
      left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
      ...(openAbove
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      zIndex: 99999,
      maxHeight,
      overflowY: "auto",
      padding: 10,
      display: "flex",
      flexDirection: "column",
      gap: 8,
      background: colors.menuBg,
      border: `1px solid ${colors.border}`,
      borderRadius: 8,
      boxShadow: "0 10px 28px rgba(0,0,0,0.25)",
    });
  };

  useEffect(() => {
    if (!showFilter) return;

    updateFilterPosition();

    window.addEventListener("resize", updateFilterPosition);
    window.addEventListener("scroll", updateFilterPosition, true);

    return () => {
      window.removeEventListener("resize", updateFilterPosition);
      window.removeEventListener("scroll", updateFilterPosition, true);
    };
  }, [showFilter, colors]);

  useEffect(() => {
    if (!simulatorMenuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSimulatorMenuOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [simulatorMenuOpen]);

  return (
    <div
      style={{
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
      }}
    >
      {/* HEADER */}
      <div
        style={{
          padding: "9px 14px",
          borderBottom: `1px solid ${colors.border}`,
          background: colors.headerBg,
          display: "flex",
          alignItems: "center",
          gap: 8,
          minHeight: 42,
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            flexShrink: 0,
            borderRadius: "50%",
            background: "#00e5ff",
            boxShadow: "0 0 7px #00e5ff",
          }}
        />

        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: colors.text,
            letterSpacing: "0.8px",
            fontFamily: "'Inter', system-ui, sans-serif",
          }}
        >
          FREQUENCY INTERCEPT LOG
        </span>



        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            gap: 8,
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontFamily: "'Inter', system-ui, sans-serif",
              color: colors.muted,
              fontWeight: 500,
              whiteSpace: "nowrap",
            }}
          >
            {displayedRows.length} TARGET{displayedRows.length !== 1 ? "S" : ""} · {activeCount} SYSTEM
            {activeCount !== 1 ? "S" : ""}
          </span>

          {/* APU OPERATING MODE — before target selection */}
          <div
            role="group"
            aria-label="APU operating mode"
            title={
              apuOperatingMode === "AUTO"
                ? "AUTO: the APU follows targets automatically"
                : "MANUAL: select a target and start the APU yourself"
            }
            style={{
              display: "flex",
              height: 29,
              flexShrink: 0,
              padding: 2,
              gap: 2,
              borderRadius: 6,
              border: `1px solid ${colors.border}`,
              background: colors.bg,
              boxSizing: "border-box",
            }}
          >
            {(["MANUAL", "AUTO"] as const).map((mode) => {
              const active = apuOperatingMode === mode;
              const tone = mode === "AUTO" ? "#22c55e" : "#0ea5e9";

              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void handleApuModeChange(mode)}
                  disabled={modeLoading || effectorBusy || apuLoading || apuOptions.length === 0}
                  style={{
                    padding: "0 9px",
                    borderRadius: 4,
                    border: active ? `1px solid ${tone}` : "1px solid transparent",
                    background: active ? `${tone}26` : "transparent",
                    color: active ? tone : colors.muted,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.4px",
                    cursor: modeLoading ? "not-allowed" : "pointer",
                    opacity: modeLoading ? 0.6 : 1,
                  }}
                >
                  {mode}
                </button>
              );
            })}
          </div>

          {/* TARGET ID FILTER */}
          <select
            aria-label="Filter records by target ID"
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            style={{
              height: 29,
              maxWidth: 150,
              minWidth: 110,
              padding: "4px 8px",
              borderRadius: 6,
              border: `1px solid ${selectedTargetId !== "ALL" ? colors.primary : colors.border
                }`,
              background: colors.bg,
              color: colors.text,
              fontSize: 10,
              fontWeight: 600,
              outline: "none",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <option value="ALL">All Targets</option>
            {targetOptions.map((targetId) => (
              <option key={targetId} value={targetId}>
                {targetId}
              </option>
            ))}
          </select>

          {/* SIMULATORS BUTTON */}
          <button
            ref={simulatorButtonRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={simulatorMenuOpen}
            onClick={openSimulatorMenu}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              padding: "4px 10px",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 10,
              whiteSpace: "nowrap",
              border: `1px solid ${simulatorMenuOpen ? colors.primary : colors.border
                }`,
              background: simulatorMenuOpen
                ? `${colors.primary}18`
                : "transparent",
              color: colors.primary,
            }}
          >
            <Radio size={13} />
            Actions
            <ChevronDown size={12} />
          </button>

          {/* COLUMN FILTER BUTTON */}
          <button
            ref={filterButtonRef}
            type="button"
            aria-expanded={showFilter}
            onClick={() => setShowFilter((previous) => !previous)}
            style={{
              background: showFilter
                ? (theme.mode === "light" ? `${colors.primary}15` : "rgba(0, 229, 255, 0.15)")
                : "transparent",
              border: `1px solid ${showFilter
                ? (theme.mode === "light" ? colors.primary : "#00e5ff")
                : colors.border
                }`,
              color: theme.mode === "light" ? colors.primary : "#00e5ff",
              padding: "4px 10px",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              whiteSpace: "nowrap",
            }}
          >
            <Filter size={12} />
            Filter
            <ChevronDown size={12} />
          </button>
        </div>
      </div>

      {/* COLUMN FILTER DROPDOWN */}
      {showFilter &&
        createPortal(
          <div ref={filterDropdownRef} style={filterPosition}>
            {ALL_COLUMNS.map((col) => (
              <label
                key={col.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  color: colors.text,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={visibleCols[col.id]}
                  onChange={(e) =>
                    setVisibleCols((previous) => ({
                      ...previous,
                      [col.id]: e.target.checked,
                    }))
                  }
                />
                {col.label}
              </label>
            ))}
          </div>,
          document.body
        )}

      {/* AUTO EFFECTOR DIALOG: what starts once the APU is on target */}
      {effectorDialog &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Choose what AUTO starts"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 10000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(0,0,0,0.55)",
            }}
            onClick={() => setEffectorDialog(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 380,
                maxWidth: "calc(100vw - 32px)",
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
                borderRadius: 12,
                border: `1px solid ${colors.border}`,
                background: colors.menuBg,
                color: colors.text,
                boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
                fontFamily: "'Inter', system-ui, sans-serif",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800 }}>AUTO MODE</div>
              <div style={{ fontSize: 11, color: colors.muted }}>
                The APU follows targets automatically. Choose what also starts once it is on target.
                It stops again when the target is lost, the APU changes target, or you switch to MANUAL.
              </div>

              {(() => {
                const optionStyle = (enabled: boolean): React.CSSProperties => ({
                  textAlign: "left",
                  padding: "9px 11px",
                  borderRadius: 8,
                  border: `1px solid ${colors.border}`,
                  background: colors.bg,
                  color: colors.text,
                  cursor: enabled ? "pointer" : "not-allowed",
                  opacity: enabled ? 1 : 0.5,
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                });
                const sub: React.CSSProperties = { fontSize: 10, color: colors.muted, fontWeight: 500 };
                const firstHpm = effectorDialog.hpms.find((h) => h.canFire);

                return (
                  <>
                    <button
                      type="button"
                      style={optionStyle(true)}
                      onClick={() => void confirmAutoEffector("JAMMER")}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800 }}>Jammer</span>
                      <span style={sub}>
                        {effectorDialog.jammerClients === null
                          ? "Sends the target packet to the jammer on port 9300."
                          : effectorDialog.jammerClients > 0
                            ? `${effectorDialog.jammerClients} jammer client(s) connected.`
                            : "No jammer client is connected right now; packets go out when one connects."}
                      </span>
                    </button>

                    <button
                      type="button"
                      style={optionStyle(!!firstHpm)}
                      disabled={!firstHpm}
                      onClick={() => void confirmAutoEffector("HPM")}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800 }}>HPM</span>
                      <span style={sub}>
                        {firstHpm
                          ? `${firstHpm.asset.name ?? "HPM"} on ${firstHpm.apuName}: arms, preheats, then fires at ${HPM_START_POWER_PCT} %.`
                          : effectorDialog.hpms[0]?.reason ?? "No HPM is mounted on an APU."}
                      </span>
                    </button>

                    <button
                      type="button"
                      style={optionStyle(true)}
                      onClick={() => void confirmAutoEffector("TRACK")}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800 }}>Track only</span>
                      <span style={sub}>The APU follows the target; nothing else starts.</span>
                    </button>
                  </>
                );
              })()}

              <button
                type="button"
                onClick={() => setEffectorDialog(null)}
                style={{
                  alignSelf: "flex-end",
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: `1px solid ${colors.border}`,
                  background: "transparent",
                  color: colors.muted,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* SIMULATOR MENU */}
      {simulatorMenuOpen &&
        createPortal(
          <>
            {/* Close menu overlay */}
            <button
              type="button"
              aria-label="Close simulator menu"
              onClick={() => setSimulatorMenuOpen(false)}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 9998,
                border: 0,
                padding: 0,
                background: "transparent",
              }}
            />

            {/* Simulator menu */}
            <div
              role="menu"
              aria-label="Simulator options"
              style={{
                position: "fixed",
                top: simulatorPosition.top,
                left: simulatorPosition.left,
                width: 205,
                maxWidth: "calc(100vw - 16px)",
                maxHeight: "calc(100vh - 16px)",
                overflowY: "auto",
                boxSizing: "border-box",
                padding: 8,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                background: isDark ? "#0b1728" : "#ffffff",
                boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
                zIndex: 9999,
              }}
            >
              {/* Menu heading */}
              <div
                style={{
                  padding: "4px 5px 8px",
                  color: colors.muted,
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "1px",
                  borderBottom: `1px solid ${colors.border}`,
                }}
              >
                SELECT ACTION
              </div>

              {/* APU ASSET SELECTOR */}
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <label
                  htmlFor="apu-asset-select"
                  style={{
                    color: colors.muted,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.5px",
                  }}
                >
                  SELECT APU
                </label>

                <select
                  id="apu-asset-select"
                  value={selectedApuId}
                  onChange={(e) => setSelectedApuId(e.target.value)}
                  disabled={apuListLoading || apuLoading || apuOptions.length === 0}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "9px 8px",
                    borderRadius: 7,
                    border: `1px solid ${colors.border}`,
                    background: colors.bg,
                    color: colors.text,
                    fontSize: 12,
                    outline: "none",
                    cursor: apuListLoading || apuOptions.length === 0
                      ? "not-allowed"
                      : "pointer",
                  }}
                >
                  <option value="">
                    {apuListLoading
                      ? "Loading APUs..."
                      : apuOptions.length === 0
                        ? "No APUs available"
                        : "Select an APU"}
                  </option>

                  {apuOptions.map((apu) => (
                    <option key={apu.id} value={apu.id}>
                      {apu.name} ({apu.status ?? "Unknown"})
                    </option>
                  ))}
                </select>
              </div>


              {/* ELEVATION — dual-axis APUs only; 30 deg by default, editable any time */}
              {selectedApuIsDual && (
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <label
                    htmlFor="apu-elevation-input"
                    style={{
                      color: colors.muted,
                      fontSize: 10,
                      fontWeight: 800,
                      letterSpacing: "0.5px",
                    }}
                  >
                    ELEVATION (°)
                  </label>

                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      id="apu-elevation-input"
                      type="number"
                      min={-90}
                      max={90}
                      step={1}
                      value={apuElevation}
                      onChange={(e) => setApuElevation(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && isTrackingSelected) void handleApuElevationSet();
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        boxSizing: "border-box",
                        padding: "9px 8px",
                        borderRadius: 7,
                        border: `1px solid ${elevationValid ? colors.border : "#ff4d6d"}`,
                        background: colors.bg,
                        color: colors.text,
                        fontSize: 12,
                        outline: "none",
                      }}
                    />

                    {isTrackingSelected && (
                      <button
                        type="button"
                        onClick={() => void handleApuElevationSet()}
                        disabled={!elevationValid}
                        title="Apply this elevation to the tracking APU now"
                        style={{
                          padding: "0 12px",
                          borderRadius: 7,
                          border: "1px solid rgba(17,193,202,0.4)",
                          background: "rgba(17,193,202,0.10)",
                          color: isDark ? "#67e8f9" : "#087f8c",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: elevationValid ? "pointer" : "not-allowed",
                          opacity: elevationValid ? 1 : 0.5,
                        }}
                      >
                        Set
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* APU button */}
              <button
                type="button"
                role="menuitem"
                onClick={handleApuSimulatorClick}
                disabled={
                  apuLoading ||
                  (apuOperatingMode === "AUTO" && !apuTrack?.enabled)
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  width: "100%",
                  padding: 10,
                  boxSizing: "border-box",
                  borderRadius: 7,
                  border: "1px solid rgba(17,193,202,0.4)",
                  background: "rgba(17,193,202,0.10)",
                  color: isDark ? "#67e8f9" : "#087f8c",
                  textAlign: "left",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: apuLoading ? "not-allowed" : "pointer",
                  opacity: apuLoading ? 0.6 : 1,
                }}
              >
                <Radio size={16} />

                {apuLoading
                  ? "Processing..."
                  : apuTrack?.enabled
                    ? "Stop APU Tracking"
                    : apuOperatingMode === "AUTO"
                      ? "AUTO MODE ACTIVE"
                      : "Start Manual Tracking"}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={handleJammerSimulatorClick}
                disabled={jammerLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  width: "100%",
                  padding: 10,
                  borderRadius: 7,
                  border: "1px solid rgba(168,85,247,0.4)",
                  background: "rgba(168,85,247,0.10)",
                  color: isDark ? "#d8b4fe" : "#7e22ce",
                  textAlign: "left",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Zap size={16} />
                {jammerLoading
                  ? jammerActive
                    ? "Stopping Jammer..."
                    : "Starting Jammer..."
                  : jammerActive
                    ? "Stop Jammer"
                    : "Start Jammer"}
              </button>

              {/* HPM — the unit mounted on the selected APU */}
              <button
                type="button"
                role="menuitem"
                onClick={handleHpmClick}
                disabled={hpmLoading || !hpmAsset}
                title={
                  hpmAsset
                    ? "Connect, arm and fire the HPM mounted on this APU"
                    : "No HPM is mounted on the selected APU"
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  width: "100%",
                  padding: 10,
                  borderRadius: 7,
                  border: "1px solid rgba(239,68,68,0.4)",
                  background: "rgba(239,68,68,0.10)",
                  color: isDark ? "#fca5a5" : "#b91c1c",
                  textAlign: "left",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: hpmLoading || !hpmAsset ? "not-allowed" : "pointer",
                  opacity: hpmLoading || !hpmAsset ? 0.6 : 1,
                }}
              >
                <ShieldAlert size={16} />
                {hpmLoading
                  ? hpmFiring
                    ? "Stopping HPM..."
                    : "Starting HPM..."
                  : !hpmAsset
                    ? "No HPM on this APU"
                    : hpmFiring
                      ? "Stop HPM"
                      : "Start HPM"}
              </button>
            </div>
          </>,
          document.body
        )}

      {/* TABLE */}
      <div
        style={{
          overflowX: "auto",
          maxHeight: 190,
          overflowY: "auto",
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            minWidth: 700,
          }}
        >
          <thead>
            <tr>
              {ALL_COLUMNS.filter((col) => visibleCols[col.id]).map((col) => (
                <th key={col.id} style={TH}>
                  {col.id}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {displayedRows.length === 0 && (
              <tr>
                <td
                  colSpan={Math.max(
                    1,
                    Object.values(visibleCols).filter(Boolean).length
                  )}
                  style={{
                    ...TD,
                    textAlign: "center",
                    color: colors.muted,
                    padding: 20,
                  }}
                >
                  No data — waiting for WebSocket stream
                </td>
              </tr>
            )}

            {displayedRows.map((r, i) => {
              const color = systemColor(r.system_id, systemIds);

              return (
                <tr
                  key={`${r.system_id}|${r.target_id ?? ""}`}
                  style={{
                    background: i % 2 === 0 ? colors.rowAlt : "transparent",
                    borderLeft: `2px solid ${color}70`,
                  }}
                >
                  {visibleCols["SYSTEM ID"] && (
                    <td style={{ ...TD, fontWeight: 700, color }}>
                      {r.system_id}
                    </td>
                  )}

                  {visibleCols["TARGET ID"] && (
                    <td style={TD}>{r.target_id ?? "—"}</td>
                  )}

                  {visibleCols["MODULATION"] && (
                    <td style={TD}>{r.modulation ?? "—"}</td>
                  )}

                  {(
                    [
                      ["TARGET TYPE", r.target_type],
                      ["CATEGORY", r.category],
                      ["COUNTRY", r.country],
                      ["PROFILE ID", r.profile_id],
                      ["SOURCE", r.source],
                      ["SEQ", r.sequence],
                      ["SCHEMA", r.schema_version],
                    ] as [string, string | number | undefined][]
                  ).map(([col, val]) =>
                    visibleCols[col] ? (
                      <td key={col} style={TD}>
                        {val ?? "—"}
                      </td>
                    ) : null
                  )}

                  {visibleCols["FREQUENCY"] && (
                    <td style={{ ...TD, color: "#38bdf8", fontWeight: 700 }}>
                      {r.freq.toFixed(1)} MHz
                    </td>
                  )}

                  {visibleCols["BW"] && (
                    <td style={TD}>
                      {r.bw !== undefined ? `${r.bw.toFixed(1)} kHz` : "—"}
                    </td>
                  )}

                  {visibleCols["POWER"] && (
                    <td
                      style={{
                        ...TD,
                        color:
                          r.power > -75
                            ? "#4ade80"
                            : r.power > -85
                              ? "#fbbf24"
                              : "#f87171",
                        fontWeight: 700,
                      }}
                    >
                      {r.power.toFixed(0)} dBm
                    </td>
                  )}

                  {visibleCols["SNR"] && (
                    <td style={TD}>{r.snr.toFixed(0)} dB</td>
                  )}

                  {visibleCols["DOA"] && (
                    <td style={{ ...TD, fontWeight: 600 }}>
                      {isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}
                    </td>
                  )}

                  {visibleCols["DOA AVG"] && (
                    <td style={TD}>
                      {r.doa_avg !== undefined
                        ? `${r.doa_avg.toFixed(1)}°`
                        : "—"}
                    </td>
                  )}

                  {visibleCols["DOA STD"] && (
                    <td style={TD}>
                      {r.doa_std !== undefined
                        ? `${r.doa_std.toFixed(1)}°`
                        : "—"}
                    </td>
                  )}

                  {visibleCols["PEAK"] && (
                    <td style={TD}>
                      {r.peak !== undefined ? r.peak.toFixed(1) : "—"}
                    </td>
                  )}

                  {visibleCols["DURATION"] && (
                    <td style={TD}>
                      {r.duration !== undefined ? `${r.duration} ms` : "—"}
                    </td>
                  )}

                  {visibleCols["STATUS"] && (
                    <td style={TD}>{r.status || "—"}</td>
                  )}

                  {visibleCols["LAT"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.lat.toFixed(4)}
                    </td>
                  )}

                  {visibleCols["LON"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.lon.toFixed(4)}
                    </td>
                  )}

                  {visibleCols["TIME"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.timestamp
                        ? new Date(r.timestamp).toLocaleTimeString()
                        : "—"}
                    </td>
                  )}

                  {visibleCols["PACKET TIME"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.packet_time &&
                        !isNaN(new Date(r.packet_time).getTime())
                        ? new Date(r.packet_time).toLocaleTimeString()
                        : "—"}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
