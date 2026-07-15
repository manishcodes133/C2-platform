import React, { useMemo, useState } from "react";

import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  MapPin,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";

import type { AssetRecord } from "../api/assets";
interface Props {
  assets: AssetRecord[];

  isDark: boolean;

  searchText: string;
  setSearchText: React.Dispatch<React.SetStateAction<string>>;

  selectedTypes: string[];
  setSelectedTypes: React.Dispatch<
    React.SetStateAction<string[]>
  >;

  selectedStatuses: string[];
  setSelectedStatuses: React.Dispatch<
    React.SetStateAction<string[]>
  >;

  onlyLocatedAssets: boolean;
  setOnlyLocatedAssets: React.Dispatch<
    React.SetStateAction<boolean>
  >;

  filteredCount: number;

  
}
export default function AssetMapFilterSidebar({
  assets,
  isDark,

  searchText,
  setSearchText,

  selectedTypes,
  setSelectedTypes,

  selectedStatuses,
  setSelectedStatuses,

  onlyLocatedAssets,
  setOnlyLocatedAssets,

  filteredCount,
}: Props) {
    const [collapsed, setCollapsed] = useState(false);

    const colors = {
  background: isDark ? "rgba(7,11,20,.96)" : "#ffffff",
  border: isDark ? "rgba(56,189,248,.22)" : "#dbeafe",
  text: isDark ? "#F8FAFC" : "#0F172A",
  subtext: isDark ? "#94A3B8" : "#64748B",
  card: isDark ? "rgba(255,255,255,.03)" : "#F8FAFC",
  input: isDark ? "#111827" : "#ffffff",   // <-- ADD THIS
  primary: "#0ea5e9",
};

const assetTypes = useMemo(() => {
  return [
    ...new Set(
      assets
        .map((a) => a.type)
        .filter(
          (type): type is string => Boolean(type)
        )
    ),
  ].sort();
}, [assets]);
const assetStatuses = useMemo(() => {
  return [
    ...new Set(
      assets
        .map((a) => a.status)
        .filter(
          (status): status is string => Boolean(status)
        )
    ),
  ].sort();
}, [assets]);
const resetFilters = () => {
  setSearchText("");

  setSelectedTypes([]);

  setSelectedStatuses([]);

  setOnlyLocatedAssets(false);
};
return (
<>
    {collapsed && (
      <button
        onClick={() => setCollapsed(false)}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 48,
          height: 49,
          borderRadius: 14,
          border: `1px solid ${colors.border}`,
        background: isDark
? "linear-gradient(180deg,#07111f,#020617)"
: "#ffffff",
          color: colors.primary,
          cursor: "pointer",
          zIndex: 1500,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ChevronRight size={22} />
      </button>
    )}

    <div
      style={{
        position: "absolute",
        left: collapsed ? -340 : 18,
        top: 0,
        bottom: 20,
        width: 320,
        height: "75vh",
        zIndex: 1400,
        transition: "left .35s ease",
        display: "flex",
        flexDirection: "column",
        borderRadius: 20,
        background: colors.background,
        backdropFilter: "blur(16px)",
        border: `1px solid ${colors.border}`,
        boxShadow: "0 18px 45px rgba(0,0,0,.35)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "18px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <div>
          <div
            style={{
              color: colors.text,
              fontWeight: 700,
              fontSize: 18,
            }}
          >
            Asset Filters
          </div>

          <div
            style={{
              color: colors.subtext,
              fontSize: 12,
              marginTop: 4,
            }}
          >
            Asset Management
          </div>
        </div>

        <button
          onClick={() => setCollapsed(true)}
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
         background: colors.card,
color:colors.text,
border:`1px solid ${colors.border}`,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ChevronLeft size={20} />
        </button>
      </div>

      {/* Counter */}
      <div
        style={{
          padding: "16px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <div>
          <div
            style={{
              color: colors.subtext,
              fontSize: 12,
            }}
          >
            Matching Assets
          </div>

          <div
            style={{
              color: colors.text,
              fontWeight: 700,
              fontSize: 28,
            }}
          >
            {filteredCount}
          </div>
        </div>

        <div
          style={{
            width: 54,
            height: 54,
            borderRadius: 14,
            background: "rgba(14,165,233,.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Filter
            size={26}
            color="#0ea5e9"
          />
        </div>
      </div>

      {/* Scroll Body */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: 18,
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        {/* Search */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: colors.text,
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            <Search
              size={18}
              color="#0ea5e9"
            />
            Search Assets
          </div>

          <div
            style={{
              position: "relative",
            }}
          >
            <Search
              size={18}
              color={colors.subtext}
              style={{
                position: "absolute",
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
              }}
            />

            <input
              type="text"
              placeholder="Search asset name..."
              value={searchText}
              onChange={(e) =>
                setSearchText(e.target.value)
              }
              style={{
                width: "100%",
                height: 44,
                paddingLeft: 40,
                paddingRight: searchText ? 40 : 14,
                borderRadius: 12,
                border: `1px solid ${colors.border}`,
                background: colors.card,
                color: colors.text,
                outline: "none",
              }}
            />

            {searchText && (
              <button
                onClick={() => setSearchText("")}
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 22,
                  height: 22,
                  border: "none",
                  borderRadius: "50%",
                  cursor: "pointer",
                  background: "#ef4444",
                  color: "#fff",
                }}
              >
                ×
              </button>
            )}
          </div>

          <div
            style={{
              color: colors.subtext,
              fontSize: 12,
            }}
          >
            Search by asset name, type or status.
          </div>
        </div>

        <div
          style={{
            height: 1,
            background: colors.border,
          }}
        />
        {/* Asset Types */}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: colors.text,
                fontWeight: 700,
                fontSize: 15,
              }}
            >
              <Filter
                size={18}
                color="#0ea5e9"
              />
              Asset Types
            </div>

            <span
              style={{
                color: colors.subtext,
                fontSize: 12,
              }}
            >
              {selectedTypes.length}/{assetTypes.length}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {assetTypes.map((type) => {
              const checked =
                selectedTypes.includes(type);

              const total = assets.filter(
                (a) => a.type === type
              ).length;

              return (
                <label
                  key={type}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 14px",
                    borderRadius: 12,
                    cursor: "pointer",
                    transition: ".25s",
                    border: checked
                      ? "1px solid #0ea5e9"
                      : `1px solid ${colors.border}`,
                  background:checked
? "rgba(14,165,233,.18)"
: colors.card,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedTypes((prev) => [
                            ...prev,
                            type,
                          ]);
                        } else {
                          setSelectedTypes((prev) =>
                            prev.filter(
                              (t) => t !== type
                            )
                          );
                        }
                      }}
                      style={{
                        width: 18,
                        height: 18,
                        accentColor: "#0ea5e9",
                      }}
                    />

                    <span
                      style={{
                        color: colors.text,
                        fontWeight: checked
                          ? 700
                          : 500,
                      }}
                    >
                      {type}
                    </span>
                  </div>

                  <div
                    style={{
                      minWidth: 34,
                      height: 24,
                      borderRadius: 999,
                      background: checked
                        ? "#0ea5e9"
                        : "rgba(255,255,255,.08)",
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {total}
                  </div>
                </label>
              );
            })}
          </div>

          <div
            style={{
              display: "flex",
              gap: 10,
            }}
          >
            <button
              onClick={() =>
                setSelectedTypes(assetTypes)
              }
              style={{
                flex: 1,
                height: 38,
                border: "none",
                borderRadius: 10,
                cursor: "pointer",
                background: "#0ea5e9",
                color: "#fff",
                fontWeight: 600,
              }}
            >
              Select All
            </button>

            <button
              onClick={() =>
                setSelectedTypes([])
              }
              style={{
                flex: 1,
                height: 38,
                borderRadius: 10,
                cursor: "pointer",
                border: `1px solid ${colors.border}`,
                background: colors.card,
                color: colors.text,
              }}
            >
              Clear
            </button>
          </div>
        </div>

        <div
          style={{
            height: 1,
            background: colors.border,
          }}
        />
                {/* Asset Status */}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: colors.text,
                fontWeight: 700,
                fontSize: 15,
              }}
            >
              <CheckCircle2
                size={18}
                color="#0ea5e9"
              />
              Asset Status
            </div>

            <span
              style={{
                color: colors.subtext,
                fontSize: 12,
              }}
            >
              {selectedStatuses.length}/{assetStatuses.length}
            </span>
          </div>

          {/* Status List */}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {assetStatuses.map((status) => {
              const checked =
                selectedStatuses.includes(status);

              const total = assets.filter(
                (a) => a.status === status
              ).length;

              return (
                <label
                  key={status}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 14px",
                    borderRadius: 12,
                    cursor: "pointer",
                    transition: ".25s",
                    background: checked
                      ? "rgba(14,165,233,.12)"
                      : colors.card,
                    border: checked
                      ? "1px solid #0ea5e9"
                      : `1px solid ${colors.border}`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedStatuses((prev) => [
                            ...prev,
                            status,
                          ]);
                        } else {
                          setSelectedStatuses((prev) =>
                            prev.filter(
                              (s) => s !== status
                            )
                          );
                        }
                      }}
                      style={{
                        width: 18,
                        height: 18,
                        accentColor: "#0ea5e9",
                      }}
                    />

                    <span
                      style={{
                        color: colors.text,
                        fontWeight: checked
                          ? 700
                          : 500,
                        fontSize: 14,
                      }}
                    >
                      {status}
                    </span>
                  </div>

                  <div
                    style={{
                      minWidth: 34,
                      height: 24,
                      borderRadius: 999,
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      background: checked
                        ? "#0ea5e9"
                        : "rgba(255,255,255,.08)",
                      color: "#fff",
                      fontWeight: 700,
                      fontSize: 12,
                    }}
                  >
                    {total}
                  </div>
                </label>
              );
            })}
          </div>

          {/* Buttons */}

          <div
            style={{
              display: "flex",
              gap: 10,
            }}
          >
            <button
              onClick={() =>
                setSelectedStatuses(assetStatuses)
              }
              style={{
                flex: 1,
                height: 38,
                border: "none",
                borderRadius: 10,
                background: "#0ea5e9",
                color: "#fff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Select All
            </button>

            <button
              onClick={() =>
                setSelectedStatuses([])
              }
              style={{
                flex: 1,
                height: 38,
                borderRadius: 10,
                border: `1px solid ${colors.border}`,
                background: colors.card,
                color: colors.text,
                cursor: "pointer",
              }}
            >
              Clear
            </button>
          </div>
        </div>

        <div
          style={{
            height: 1,
            background: colors.border,
          }}
        />        {/* Location Filter */}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: colors.text,
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            <MapPin
              size={18}
              color="#0ea5e9"
            />
            Location
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 14px",
              borderRadius: 12,
              border: `1px solid ${colors.border}`,
              background: colors.card,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={onlyLocatedAssets}
              onChange={(e) =>
                setOnlyLocatedAssets(e.target.checked)
              }
              style={{
                width: 18,
                height: 18,
                accentColor: "#0ea5e9",
              }}
            />

            <span
              style={{
                color: colors.text,
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              Show only assets with location
            </span>
          </label>
        </div>

        {/* Divider */}

        <div
          style={{
            height: 1,
            background: colors.border,
          }}
        />

        {/* Reset Button */}

        <button
          onClick={resetFilters}
          style={{
            width: "100%",
            height: 46,
            border: "none",
            borderRadius: 12,
            background: "#ef4444",
            color: "#fff",
            cursor: "pointer",
            fontWeight: 700,
            fontSize: 15,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <RotateCcw size={18} />
          Reset Filters
        </button>
      </div>
    </div>
  </>
);
}
