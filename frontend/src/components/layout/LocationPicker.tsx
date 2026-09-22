import React, {
  ReactNode,
  useEffect,
  useState,
} from "react";
 
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  ZoomControl,
  ScaleControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
 
import L from "leaflet";
import "leaflet/dist/leaflet.css";
 
//=======================================================
// FIX LEAFLET MARKER ICONS
//=======================================================
 
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
 
//=======================================================
// LIGHT THEME MARKER
//=======================================================
 
const LightMarkerIcon = L.icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
 
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});
 
//=======================================================
// DARK THEME MARKER
//=======================================================
 
const DarkMarkerIcon = L.icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
 
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});
 
//=======================================================
// CHANGE ICON BASED ON THEME
//=======================================================
 
export const getMapMarkerIcon = (mode: string) => {
  return mode === "dark"
    ? DarkMarkerIcon
    : LightMarkerIcon;
};
 
//=======================================================
// MAP CLICK HANDLER PROPS
//=======================================================
 
interface MapClickHandlerProps {
  onLocationChange: (
    lat: number | null,
    lng: number | null
  ) => void;
}
 
//=======================================================
// MAP UPDATER PROPS
//=======================================================
 
interface MapUpdaterProps {
 latitude: string | number | null;
  longitude: string | number | null;
}
 
//=======================================================
// LOCATION PICKER PROPS
//=======================================================
 
interface LocationPickerProps {
  latitude: string | number | null;

  longitude: string | number | null;

  theme: any;

  onLocationChange: (
    lat: number | null,
    lng: number | null
  ) => void;
}
 
//=======================================================
// DISABLE MAP EVENTS PROPS
//=======================================================
 
interface DisableMapEventsProps {
  children: ReactNode;
}
 
//=======================================================
// MAP CLICK HANDLER
//=======================================================
 
function MapClickHandler({
  onLocationChange,
}: MapClickHandlerProps): null {
  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
 
      onLocationChange(lat, lng);
    },
  });
 
  return null;
}
 
//=======================================================
// AUTO CENTER WHEN COORDINATES CHANGE
//=======================================================
 
function MapUpdater({
  latitude,
  longitude,
}: MapUpdaterProps): null {
  const map = useMap();
 
  useEffect(() => {
    const INDIA_CENTER: [number, number] = [
      20.5937,
      78.9629,
    ];
 
    //===================================================
    // NO COORDINATES
    //===================================================
 
    if (
      latitude === null ||
      longitude === null ||
      latitude === "" ||
      longitude === ""
    ) {
      map.flyTo(INDIA_CENTER, 5, {
        animate: true,
        duration: 1.2,
      });
 
      return;
    }
 
    //===================================================
    // CONVERT COORDINATES
    //===================================================
 
    const lat = Number(latitude);
    const lng = Number(longitude);
 
    //===================================================
    // INVALID COORDINATES
    //===================================================
 
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      map.flyTo(INDIA_CENTER, 5, {
        animate: true,
        duration: 1.2,
      });
 
      return;
    }
 
    //===================================================
    // VALID COORDINATES
    //===================================================
 
    map.flyTo(
      [lat, lng],
      Math.max(map.getZoom(), 15),
      {
        animate: true,
        duration: 1.2,
      }
    );
  }, [latitude, longitude, map]);
 
  return null;
}
 
//=======================================================
// DISABLE MAP EVENTS FOR INFO PANEL
//=======================================================
 
function DisableMapEvents({
  children,
}: DisableMapEventsProps) {
  const map = useMap();
 
  useEffect(() => {
    const container =
      document.getElementById(
        "location-panel"
      );
 
    if (!container) return;
 
    // Prevent map click events
    L.DomEvent.disableClickPropagation(
      container
    );
 
    // Prevent map zoom events
    L.DomEvent.disableScrollPropagation(
      container
    );
  }, [map]);
 
  return <>{children}</>;
}
 
//=======================================================
// GLASSMORPHISM BUTTON STYLE
//=======================================================
 
const getGlassButtonStyle = (
  theme: any
) => ({
  cursor: "pointer",
 
  padding: "8px 12px",
 
  borderRadius: 10,
 
  fontWeight: 700,
 
  fontSize: 12,
 
  transition: "all .3s ease",
 
  backdropFilter: "blur(20px)",
 
  WebkitBackdropFilter: "blur(20px)",
 
  boxShadow:
    theme.mode === "dark"
      ? "0 6px 18px rgba(0,0,0,.25)"
      : "0 6px 18px rgba(0,0,0,.08)",
});
 
//=======================================================
// COPY BUTTON STYLE
//=======================================================
 
const getCopyButtonStyle = (
  theme: any
) => ({
  ...getGlassButtonStyle(theme),
 
  border:
    theme.mode === "dark"
      ? "1px solid rgba(0,229,255,.35)"
      : "1px solid rgba(37,99,235,.25)",
 
  background:
    theme.mode === "dark"
      ? "rgba(0,229,255,.15)"
      : "rgba(37,99,235,.12)",
 
  color:
    theme.mode === "dark"
      ? "#00E5FF"
      : theme.colors.primary,
});
 
//=======================================================
// RESET BUTTON STYLE
//=======================================================
 
const getResetButtonStyle = (
  theme: any
) => ({
  ...getGlassButtonStyle(theme),
 
  border:
    theme.mode === "dark"
      ? "1px solid rgba(255,255,255,.12)"
      : `1px solid ${theme.colors.border}`,
 
  background:
    theme.mode === "dark"
      ? "rgba(255,255,255,.06)"
      : "rgba(255,255,255,.65)",
 
  color:
    theme.colors.textPrimary,
});
 
//=======================================================
// LOCATION PICKER COMPONENT
//=======================================================
 
export default function LocationPicker({
  latitude,
  longitude,
  theme,
  onLocationChange,
}: LocationPickerProps) {
 
  //=====================================================
  // DEFAULT MAP LOCATION
  //=====================================================
 
  const defaultCenter: [number, number] = [
    20.5937,
    78.9629,
  ];
 
  //=====================================================
  // STATES
  //=====================================================
 
  const [loadingLocation, setLoadingLocation] =
    useState(false);
 
  const [copied, setCopied] =
    useState(false);
 
  //=====================================================
  // GET CURRENT LOCATION
  //=====================================================
 
  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert(
        "Geolocation is not supported by your browser."
      );
 
      return;
    }
 
    setLoadingLocation(true);
 
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLoadingLocation(false);
 
        onLocationChange(
          position.coords.latitude,
          position.coords.longitude
        );
      },
 
      (error) => {
        setLoadingLocation(false);
 
        console.error(
          "Geolocation error:",
          error
        );
 
        alert(
          "Unable to fetch your location. Please allow location access and try again."
        );
      },
 
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };
 
  //=====================================================
  // COPY COORDINATES
  //=====================================================
 
  const handleCopy = async (
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
 
    if (!latitude || !longitude) {
      alert(
        "Please select a location first."
      );
 
      return;
    }
 
    const coordinates =
      `${Number(latitude).toFixed(6)}, ${Number(longitude).toFixed(6)}`;
 
    try {
      // Modern clipboard API
      if (
        navigator.clipboard &&
        window.isSecureContext
      ) {
        await navigator.clipboard.writeText(
          coordinates
        );
      } else {
        // Fallback for environments where
        // navigator.clipboard is unavailable
        const textArea =
          document.createElement("textarea");
 
        textArea.value = coordinates;
 
        textArea.style.position =
          "fixed";
 
        textArea.style.left = "-999999px";
 
        textArea.style.top = "-999999px";
 
        document.body.appendChild(
          textArea
        );
 
        textArea.focus();
 
        textArea.select();
 
        document.execCommand("copy");
 
        document.body.removeChild(
          textArea
        );
      }
 
      setCopied(true);
 
      setTimeout(() => {
        setCopied(false);
      }, 2000);
 
    } catch (error) {
      console.error(
        "Copy failed:",
        error
      );
 
      alert(
        "Unable to copy coordinates."
      );
    }
  };
 
  //=====================================================
  // RESET LOCATION
  //=====================================================
 
  const handleReset = (
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
 
    setCopied(false);
 
    onLocationChange(
      null,
      null
    );
  };
 
  //=====================================================
  // MAIN UI
  //=====================================================
 
  return (
    <>
      {/*=================================================
          DARK MAP CSS
          No external CSS file required
      =================================================*/}
 
      <style>
        {`
          .dark-leaflet-map .leaflet-tile-pane {
            filter:
              invert(90%)
              hue-rotate(180deg)
              brightness(70%)
              contrast(90%);
          }
 
          .dark-leaflet-map .leaflet-marker-pane {
            filter: none;
          }
 
          .dark-leaflet-map .leaflet-shadow-pane {
            filter: none;
          }
 
          .dark-leaflet-map .leaflet-overlay-pane {
            filter: none;
          }
 
          .dark-leaflet-map .leaflet-control-container {
            filter: none;
          }
 
          .dark-leaflet-map .leaflet-popup-content-wrapper,
          .dark-leaflet-map .leaflet-popup-tip {
            background: #1a1a1a;
            color: #ffffff;
          }
 
          .dark-leaflet-map .leaflet-popup-close-button {
            color: #ffffff !important;
          }
 
          .leaflet-container {
            font-family: inherit;
          }
 
          .leaflet-control-zoom {
            border: none !important;
            box-shadow: 0 4px 12px rgba(0,0,0,.15) !important;
          }
 
          .leaflet-control-zoom a {
            width: 30px !important;
            height: 30px !important;
            line-height: 30px !important;
            font-size: 16px !important;
          }
 
          .leaflet-control-attribution {
            font-size: 9px !important;
          }
 
          .location-picker-button:hover {
            transform: translateY(-1px);
          }
 
          .location-picker-button:active {
            transform: translateY(0);
          }
 
          .location-picker-button:disabled {
            cursor: not-allowed !important;
            opacity: .7;
            transform: none !important;
          }
        `}
      </style>
 
      {/*=================================================
                  MAIN LOCATION PICKER
      =================================================*/}
 
      <div
        style={{
          width: "100%",
 
          // SMALLER HEIGHT
          height: "480px",
 
          display: "flex",
 
          flexDirection: "column",
 
          overflow: "hidden",
 
          borderRadius: 12,
 
          background:
            theme.colors.surface,
 
          border:
            `1px solid ${theme.colors.border}`,
 
          boxSizing: "border-box",
        }}
      >
 
        {/*=================================================
                          HEADER
        =================================================*/}
 
        <div
          style={{
            padding:
              "10px 12px",
 
            display: "flex",
 
            justifyContent:
              "space-between",
 
            alignItems: "center",
 
            gap: 10,
 
            borderBottom:
              `1px solid ${theme.colors.border}`,
 
            background:
              theme.colors.surface,
 
            minHeight: 58,
 
            boxSizing: "border-box",
          }}
        >
 
          {/* TITLE */}
 
          <div
            style={{
              minWidth: 0,
            }}
          >
            <div
              style={{
                fontSize: 14,
 
                fontWeight: 700,
 
                color:
                  theme.colors
                    .textPrimary,
 
                whiteSpace: "nowrap",
              }}
            >
              📍 Location Picker
            </div>
 
            <div
              style={{
                marginTop: 3,
 
                fontSize: 10,
 
                color:
                  theme.colors
                    .textSecondary,
 
                whiteSpace:
                  "nowrap",
              }}
            >
              Click on the map to select
              coordinates
            </div>
          </div>
 
          {/*=================================================
                       MY LOCATION BUTTON
          =================================================*/}
 
          <button
            type="button"
            className="location-picker-button"
            onClick={
              useCurrentLocation
            }
            disabled={
              loadingLocation
            }
            style={{
              cursor: "pointer",
 
              border: "none",
 
              padding:
                "7px 12px",
 
              borderRadius: 9,
 
              fontWeight: 700,
 
              fontSize: 11,
 
              color: "#ffffff",
 
              transition:
                "all .3s ease",
 
              whiteSpace:
                "nowrap",
 
              background:
                theme.mode ===
                "dark"
                  ? "linear-gradient(135deg,#00E5FF,#0077FF)"
                  : "linear-gradient(135deg,#2563EB,#3B82F6)",
 
              boxShadow:
                theme.mode ===
                "dark"
                  ? "0 5px 15px rgba(0,229,255,.20)"
                  : "0 5px 15px rgba(37,99,235,.15)",
            }}
          >
            {loadingLocation
              ? "Finding..."
              : "◎ My Location"}
          </button>
 
        </div>
 
        {/*=================================================
                            MAP
        =================================================*/}
 
        <div
          style={{
            flex: 1,
 
            width: "100%",
 
            minHeight: 0,
 
            position: "relative",
          }}
        >
 
          <MapContainer
            center={
              defaultCenter
            }
 
            zoom={5}
 
            zoomControl={false}
 
            className={
              theme.mode ===
              "dark"
                ? "dark-leaflet-map"
                : ""
            }
 
            style={{
              width: "100%",
 
              height: "100%",
            }}
          >
 
            {/*=================================================
                              ZOOM
            =================================================*/}
 
            <ZoomControl
              position="bottomright"
            />
 
            {/*=================================================
                              SCALE
            =================================================*/}
 
            <ScaleControl />
 
            {/*=================================================
                       OPENSTREETMAP TILE LAYER
 
                       NO CARTO
                       NO API KEY
            =================================================*/}
 
            <TileLayer
              attribution='&copy; OpenStreetMap contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
 
            {/*=================================================
                         MAP CLICK EVENTS
            =================================================*/}
 
            <MapClickHandler
              onLocationChange={
                onLocationChange
              }
            />
 
            {/*=================================================
                         AUTO CENTER
            =================================================*/}
 
            <MapUpdater
              latitude={
                latitude
              }
 
              longitude={
                longitude
              }
            />
 
            {/*=================================================
                         DRAGGABLE MARKER
            =================================================*/}
 
            {latitude &&
              longitude &&
              Number.isFinite(
                Number(latitude)
              ) &&
              Number.isFinite(
                Number(longitude)
              ) && (
 
                <Marker
                  icon={
                    getMapMarkerIcon(
                      theme.mode
                    )
                  }
 
                  position={[
                    Number(
                      latitude
                    ),
 
                    Number(
                      longitude
                    ),
                  ]}
 
                  draggable={true}
 
                  eventHandlers={{
                    dragend(e) {
                      const point =
                        e.target.getLatLng();
 
                      onLocationChange(
                        point.lat,
                        point.lng
                      );
                    },
                  }}
                >
 
                  {/*=================================================
                                  POPUP
                  =================================================*/}
 
                  <Popup>
 
                    <div
                      style={{
                        fontSize: 12,
 
                        lineHeight: 1.5,
 
                        minWidth: 150,
                      }}
                    >
 
                      <div
                        style={{
                          fontWeight: 700,
 
                          marginBottom: 8,
                        }}
                      >
                        📍 Selected Location
                      </div>
 
                      <div>
                        <b>
                          Latitude
                        </b>
 
                        <br />
 
                        {Number(
                          latitude
                        ).toFixed(6)}
                      </div>
 
                      <div
                        style={{
                          marginTop: 8,
                        }}
                      >
                        <b>
                          Longitude
                        </b>
 
                        <br />
 
                        {Number(
                          longitude
                        ).toFixed(6)}
                      </div>
 
                    </div>
 
                  </Popup>
 
                </Marker>
              )}
 
            {/*=================================================
                       BOTTOM INFO PANEL
            =================================================*/}
 
            <DisableMapEvents>
 
              <div
                id="location-panel"
 
                onClick={(e) =>
                  e.stopPropagation()
                }
 
                onMouseDown={(e) =>
                  e.stopPropagation()
                }
 
                onMouseUp={(e) =>
                  e.stopPropagation()
                }
 
                onDoubleClick={(e) =>
                  e.stopPropagation()
                }
 
                onWheel={(e) =>
                  e.stopPropagation()
                }
 
                style={{
                  position:
                    "absolute",
 
                  left: 10,
 
                  bottom: 10,
 
                  zIndex: 1000,
 
                  width: 220,
 
                  maxWidth:
                    "calc(100% - 20px)",
 
                  boxSizing:
                    "border-box",
 
                  background:
                    theme.mode ===
                    "dark"
                      ? "rgba(18,18,18,0.88)"
                      : "rgba(255,255,255,0.90)",
 
                  backdropFilter:
                    "blur(20px)",
 
                  WebkitBackdropFilter:
                    "blur(20px)",
 
                  border:
                    theme.mode ===
                    "dark"
                      ? "1px solid rgba(255,255,255,.12)"
                      : "1px solid rgba(255,255,255,.85)",
 
                  borderRadius: 12,
 
                  padding: 12,
 
                  boxShadow:
                    theme.mode ===
                    "dark"
                      ? "0 10px 25px rgba(0,0,0,.40)"
                      : "0 10px 25px rgba(0,0,0,.12)",
                }}
              >
 
                {/*=================================================
                                  TITLE
                =================================================*/}
 
                <div
                  style={{
                    fontWeight: 700,
 
                    fontSize: 13,
 
                    marginBottom: 10,
 
                    color:
                      theme.colors
                        .textPrimary,
                  }}
                >
                  📍 Selected Coordinates
                </div>
 
                {/*=================================================
                                  LATITUDE
                =================================================*/}
 
                <div
                  style={{
                    fontSize: 10,
 
                    marginBottom: 3,
 
                    color:
                      theme.colors
                        .textSecondary,
                  }}
                >
                  Latitude
                </div>
 
                <div
                  style={{
                    fontSize: 12,
 
                    fontWeight: 600,
 
                    wordBreak:
                      "break-word",
 
                    color:
                      theme.colors
                        .textPrimary,
                  }}
                >
                  {latitude
                    ? Number(
                        latitude
                      ).toFixed(6)
                    : "--"}
                </div>
 
                {/*=================================================
                                  LONGITUDE
                =================================================*/}
 
                <div
                  style={{
                    marginTop: 9,
 
                    marginBottom: 3,
 
                    fontSize: 10,
 
                    color:
                      theme.colors
                        .textSecondary,
                  }}
                >
                  Longitude
                </div>
 
                <div
                  style={{
                    fontSize: 12,
 
                    fontWeight: 600,
 
                    wordBreak:
                      "break-word",
 
                    color:
                      theme.colors
                        .textPrimary,
                  }}
                >
                  {longitude
                    ? Number(
                        longitude
                      ).toFixed(6)
                    : "--"}
                </div>
 
                {/*=================================================
                              BUTTONS
                =================================================*/}
 
                <div
                  style={{
                    display: "flex",
 
                    gap: 7,
 
                    marginTop: 12,
                  }}
                >
 
                  {/*=================================================
                              COPY BUTTON
                  =================================================*/}
 
                  <button
                    type="button"
 
                    className="location-picker-button"
 
                    onClick={
                      handleCopy
                    }
 
                    onMouseDown={(e) =>
                      e.stopPropagation()
                    }
 
                    onMouseUp={(e) =>
                      e.stopPropagation()
                    }
 
                    onDoubleClick={(e) =>
                      e.stopPropagation()
                    }
 
                    style={{
                      ...getCopyButtonStyle(
                        theme
                      ),
 
                      flex: 1,
 
                      padding:
                        "7px 8px",
 
                      borderRadius: 8,
 
                      fontSize: 11,
                    }}
                  >
                    {copied
                      ? "✓ Copied!"
                      : "Copy"}
                  </button>
 
                  {/*=================================================
                              RESET BUTTON
                  =================================================*/}
 
                  <button
                    type="button"
 
                    className="location-picker-button"
 
                    onClick={
                      handleReset
                    }
 
                    onMouseDown={(e) =>
                      e.stopPropagation()
                    }
 
                    onMouseUp={(e) =>
                      e.stopPropagation()
                    }
 
                    onDoubleClick={(e) =>
                      e.stopPropagation()
                    }
 
                    style={{
                      ...getResetButtonStyle(
                        theme
                      ),
 
                      flex: 1,
 
                      padding:
                        "7px 8px",
 
                      borderRadius: 8,
 
                      fontSize: 11,
                    }}
                  >
                    Reset
                  </button>
 
                </div>
 
              </div>
 
            </DisableMapEvents>
 
          </MapContainer>
 
        </div>
 
        {/*=================================================
                            FOOTER
        =================================================*/}
 
        <div
          style={{
            padding:
              "8px 12px",
 
            display: "flex",
 
            gap: 8,
 
            flexWrap: "wrap",
 
            alignItems: "center",
 
            justifyContent:
              "space-between",
 
            background:
              theme.colors.surface,
 
            borderTop:
              `1px solid ${theme.colors.border}`,
 
            minHeight: 36,
 
            boxSizing:
              "border-box",
          }}
        >
 
          {/* FOOTER TEXT */}
 
          <div
            style={{
              fontSize: 10,
 
              color:
                theme.colors
                  .textSecondary,
            }}
          >
            Click map or drag marker
            to update coordinates.
          </div>
 
          {/* READY STATUS */}
 
          <div
            style={{
              display: "flex",
 
              gap: 5,
 
              alignItems: "center",
            }}
          >
 
            <div
              style={{
                width: 7,
 
                height: 7,
 
                borderRadius:
                  "50%",
 
                background:
                  "#2ECC71",
              }}
            />
 
            <div
              style={{
                fontSize: 10,
 
                color:
                  theme.colors
                    .textSecondary,
              }}
            >
              Ready
            </div>
 
          </div>
 
        </div>
 
      </div>
    </>
  );
}