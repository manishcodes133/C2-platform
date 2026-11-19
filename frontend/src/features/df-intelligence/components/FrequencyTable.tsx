import React, { useMemo, useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";
import api from "../../../api/axios";
import { sendDfForwarderNow } from "../services/dfForwarderApi";
import {
  apuApi,
  apuErrorMessage,
  listApuAssets,
  type ApuAssetOption,
  type ApuTrackStatus,
} from "../../../api/apuApi";

import { Radio, ChevronDown, Filter, Zap } from "lucide-react";
import toast from "react-hot-toast";
// import { GameToast } from "../components/";
import { X, ShieldAlert } from "lucide-react";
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

    const matchingRecord =
      rows.find((row) => row.target_id === selectedTargetId) ||
      frequencyFilteredRecords.find((row) => row.target_id === selectedTargetId);

    if (!matchingRecord) {
      showToast(
        "error",
        "LIVE TARGET NOT FOUND",
        `No live reading available for ${selectedTargetId}.`
      );
      return;
    }

    const systemId =
      matchingRecord.system_id ||
      selectedSystems[0] ||
      systemIds[0];

    if (!systemId) {
      showToast(
        "error",
        "NO SYSTEM AVAILABLE",
        "No DF system is available for the selected target."
      );
      return;
    }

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


 const handleApuModeChange = async (
      mode: ApuOperatingMode
    ) => {
      if (!selectedApuId) {
        showToast(
          "error",
          "APU REQUIRED",
          "Please select an APU."
        );
        return;
      }

      if (mode === apuOperatingMode) {
        return;
      }

      setModeLoading(true);

      try {
        // When switching from AUTO to MANUAL,
        // always stop the backend tracking session first.
        if (
          apuOperatingMode === "AUTO" &&
          mode === "MANUAL"
        ) {
          const stoppedStatus = await apuApi.trackStop(
            selectedApuId
          );

          setApuTrack(stoppedStatus);
        }

        // Now update the operating mode.
        const status = await apuApi.setTrackingMode(
          selectedApuId,
          mode
        );

        setApuOperatingMode(mode);
        setApuTrack(status);

        showToast(
          "save",
          "APU MODE UPDATED",
          `APU switched to ${mode} mode.`
        );

      } catch (error) {
        showToast(
          "error",
          "MODE CHANGE FAILED",
          apuErrorMessage(error)
        );
      } finally {
        setModeLoading(false);
      }
    };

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

  const [simulatorMenuOpen, setSimulatorMenuOpen] = useState(false);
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

  const toolbarButton: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "5px 10px",
    borderRadius: 6,
    fontSize: 10,
    fontWeight: 700,
    whiteSpace: "nowrap",
    cursor: "pointer",
    transition: "all 150ms ease",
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
            Simulators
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


              {/* APU OPERATING MODE */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label
                  style={{
                    color: colors.muted,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.5px",
                  }}
                >
                  OPERATING MODE
                </label>

                <div
                  style={{
                    display: "flex",
                    gap: 6,
                    padding: 4,
                    borderRadius: 8,
                    border: `1px solid ${colors.border}`,
                    background: colors.bg,
                  }}
                >
                  {(["MANUAL", "AUTO"] as const).map((mode) => {
                    const active = apuOperatingMode === mode;

                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleApuModeChange(mode)}
                        // disabled={
                        //   modeLoading ||
                        //   apuLoading ||
                        //   // !selectedApuId 
                        //   apuOperatingMode === "AUTO" ||
                        //   // !!apuTrack?.enabled
                        // }

                        disabled={
                          apuLoading ||
                          modeLoading ||
                          !selectedApuId
                        }
                        style={{
                          flex: 1,
                          padding: "8px 10px",
                          borderRadius: 6,
                          border: active
                            ? `1px solid ${mode === "AUTO" ? "#22c55e" : "#0ea5e9"}`
                            : "1px solid transparent",
                          background: active
                            ? mode === "AUTO"
                              ? "rgba(34,197,94,0.15)"
                              : "rgba(14,165,233,0.15)"
                            : "transparent",
                          color: active
                            ? mode === "AUTO"
                              ? "#22c55e"
                              : "#38bdf8"
                            : colors.muted,
                          fontSize: 11,
                          fontWeight: 800,
                          cursor:
                            modeLoading || apuTrack?.enabled
                              ? "not-allowed"
                              : "pointer",
                          opacity: modeLoading ? 0.6 : 1,
                        }}
                      >
                        {modeLoading && active ? "UPDATING..." : mode}
                      </button>
                    );
                  })}
                </div>

                <span
                  style={{
                    fontSize: 10,
                    color: colors.muted,
                  }}
                >
                  {apuOperatingMode === "AUTO"
                    ? "APU automatically follows eligible targets."
                    : "Manually select a target to control the APU."}
                </span>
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
                disabled={apuLoading}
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
