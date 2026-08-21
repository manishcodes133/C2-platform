import React, {
  ReactNode,
  useEffect,
  useMemo,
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


// LIGHT THEME MARKER
const LightMarkerIcon = L.icon({

  iconRetinaUrl: markerIcon2x,

  iconUrl: markerIcon,

  shadowUrl: markerShadow,

  iconSize: [25, 41],

  iconAnchor: [12, 41],

});


// DARK THEME MARKER
const DarkMarkerIcon = L.icon({

  iconUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",

  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",

  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",

  iconSize: [30, 46],

  iconAnchor: [15, 46],

});


// CHANGE ICON BASED ON THEME
export const getMapMarkerIcon = (mode: string) => {

  return mode === "dark"
    ? DarkMarkerIcon
    : LightMarkerIcon;

};

//=======================================================
// MAP CLICK HANDLER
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
  latitude: string | null;
  longitude: string | null;
}

//=======================================================
// LOCATION PICKER PROPS
//=======================================================

interface LocationPickerProps {
  latitude: string | null;

  longitude: string | null;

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
    // ================================
    // DEFAULT INDIA CENTER
    // ================================
    const INDIA_CENTER: [number, number] = [
      20.5937,
      78.9629,
    ];

    // ================================
    // NO COORDINATES
    // → CENTER MAP ON INDIA
    // ================================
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

    // ================================
    // CONVERT COORDINATES
    // ================================
    const lat = Number(latitude);
    const lng = Number(longitude);

    // ================================
    // INVALID COORDINATES
    // → CENTER INDIA
    // ================================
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

    // ================================
    // VALID COORDINATES
    // → CENTER SELECTED LOCATION
    // ================================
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

  padding: "10px 15px",

  borderRadius: 14,

  fontWeight: 700,

  transition: "all .3s ease",

  backdropFilter: "blur(20px)",

  WebkitBackdropFilter: "blur(20px)",

  boxShadow:
    theme.mode === "dark"
      ? "0 8px 25px rgba(0,0,0,.25)"
      : "0 8px 25px rgba(0,0,0,.08)",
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
  // DEFAULT MAP LOCATION (INDIA)
  //=====================================================

  const defaultCenter: [number, number] = [20.5937, 78.9629];



  //=====================================================
  // CURRENT POSITION
  //=====================================================
  const currentPosition: [number, number] =
    latitude && longitude
      ? [
        Number(latitude),
        Number(longitude),
      ]
      : defaultCenter;

  //=====================================================
  // STATES
  //=====================================================

  const [loadingLocation, setLoadingLocation] =
    useState(false);

  //=====================================================
  // GET CURRENT LOCATION
  //=====================================================

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert(
        "Geolocation is not supported."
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

      () => {
        setLoadingLocation(false);

        alert(
          "Unable to fetch your location."
        );
      },

      {
        enableHighAccuracy: true,
      }
    );
  };

  //=====================================================
  // MAIN UI
  //=====================================================

  return (
    <div
      style={{
        width: "100%",
        height: "700px",

        display: "flex",
        flexDirection: "column",

        overflow: "hidden",

        borderRadius: 12,

        background:
          theme.colors.surface,

        border: `1px solid ${theme.colors.border}`,
      }}
    >
      {/*=================================================
                        HEADER
      =================================================*/}

      <div
        style={{
          padding: 14,

          display: "flex",

          justifyContent:
            "space-between",

          alignItems: "center",

          borderBottom: `1px solid ${theme.colors.border}`,

          background:
            theme.colors.surface,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 16,

              fontWeight: 700,

              color:
                theme.colors
                  .textPrimary,
            }}
          >
            📍 Location Picker
          </div>

          <div
            style={{
              marginTop: 4,

              fontSize: 12,

              color:
                theme.colors
                  .textSecondary,
            }}
          >
            Click anywhere on the
            map to select coordinates.
          </div>
        </div>

        {/* MY LOCATION BUTTON */}

        <button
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
              "10px 18px",

            borderRadius: 14,

            fontWeight: 700,

            color: "#ffffff",

            transition:
              "all .3s ease",

            background:
              theme.mode ===
                "dark"
                ? "linear-gradient(135deg,#00E5FF,#0077FF)"
                : "linear-gradient(135deg,#2563EB,#3B82F6)",

            boxShadow:
              theme.mode ===
                "dark"
                ? "0 8px 25px rgba(0,229,255,.25)"
                : "0 8px 25px rgba(37,99,235,.20)",
          }}
        >
          {loadingLocation
            ? "Finding Location..."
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

          height: "100%",
        }}
      >
        <MapContainer
          center={defaultCenter}
          zoom={5}
          zoomControl={false}
          style={{
            width: "100%",
            height: "100%",
            minHeight: "500px",
          }}
        >
          {/* ZOOM */}

          <ZoomControl
            position="bottomright"
          />

          {/* SCALE */}

          <ScaleControl />

          {/*=================================================
                        MAP THEME
          =================================================*/}

          <TileLayer
            attribution="Stadia Maps"
            url={
              theme.mode === "dark"
                ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            }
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
                     AUTO CENTER MAP
          =================================================*/}

          <MapUpdater
            latitude={latitude}
            longitude={longitude}
          />

          {/*=================================================
                       DRAGGABLE MARKER
          =================================================*/}

          {latitude &&
            longitude && (
              <Marker
                icon={getMapMarkerIcon(theme.mode)}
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
                  dragend(
                    e
                  ) {
                    const point =
                      e.target.getLatLng();

                    onLocationChange(
                      point.lat,
                      point.lng
                    );
                  },
                }}
              >
                <Popup>
                  <div
                    style={{
                      fontSize:
                        13,
                    }}
                  >
                    <b>
                      Selected
                      Location
                    </b>

                    <br />
                    <br />

                    Latitude
                    <br />

                    {Number(
                      latitude
                    ).toFixed(
                      6
                    )}

                    <br />
                    <br />

                    Longitude
                    <br />

                    {Number(
                      longitude
                    ).toFixed(
                      6
                    )}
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
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                left: 15,
                bottom: 15,

                zIndex: 1000,

                minWidth: 260,

                background:
                  theme.mode === "dark"
                    ? "rgba(18,18,18,0.75)"
                    : "rgba(255,255,255,0.75)",

                backdropFilter: "blur(25px)",
                WebkitBackdropFilter:
                  "blur(25px)",

                border:
                  theme.mode === "dark"
                    ? "1px solid rgba(255,255,255,.12)"
                    : "1px solid rgba(255,255,255,.85)",

                borderRadius: 18,

                padding: 18,

                boxShadow:
                  theme.mode === "dark"
                    ? "0 15px 40px rgba(0,0,0,.45)"
                    : "0 15px 40px rgba(0,0,0,.15)",
              }}
            >
              {/* TITLE */}

              <div
                style={{
                  fontWeight: 700,
                  fontSize: 16,

                  marginBottom: 15,

                  color:
                    theme.colors.textPrimary,
                }}
              >
                📍 Selected Coordinates
              </div>

              {/* LATITUDE */}

              <div
                style={{
                  fontSize: 13,

                  marginBottom: 5,

                  color:
                    theme.colors
                      .textSecondary,
                }}
              >
                Latitude
              </div>

              <div
                style={{
                  fontSize: 14,

                  fontWeight: 600,

                  wordBreak: "break-word",

                  color:
                    theme.colors.textPrimary,
                }}
              >
                {latitude || "--"}
              </div>

              {/* LONGITUDE */}

              <div
                style={{
                  marginTop: 15,

                  marginBottom: 5,

                  fontSize: 13,

                  color:
                    theme.colors
                      .textSecondary,
                }}
              >
                Longitude
              </div>

              <div
                style={{
                  fontSize: 14,

                  fontWeight: 600,

                  wordBreak: "break-word",

                  color:
                    theme.colors.textPrimary,
                }}
              >
                {longitude || "--"}
              </div>

              {/*=================================================
                             BUTTONS
              =================================================*/}

              <div
                style={{
                  display: "flex",

                  gap: 10,

                  marginTop: 20,
                }}
              >
                {/* COPY BUTTON */}

                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();

                    if (
                      !latitude ||
                      !longitude
                    ) {
                      return;
                    }

                    navigator.clipboard.writeText(
                      `${latitude}, ${longitude}`
                    );
                  }}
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
                  }}
                >
                  Copy
                </button>

                {/* RESET BUTTON */}

                <button
                  onClick={(e) => {
                    e.stopPropagation();

                    onLocationChange(
                      null,
                      null
                    );
                  }}
                  onMouseDown={(e) =>
                    e.stopPropagation()
                  }
                  onMouseUp={(e) =>
                    e.stopPropagation()
                  }
                  style={{
                    ...getResetButtonStyle(
                      theme
                    ),

                    flex: 1,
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
          padding: 14,

          display: "flex",

          gap: 10,

          flexWrap: "wrap",

          alignItems: "center",

          justifyContent:
            "space-between",

          background:
            theme.colors.surface,

          borderTop: `1px solid ${theme.colors.border}`,
        }}
      >
        <div
          style={{
            fontSize: 13,

            color:
              theme.colors.textSecondary,
          }}
        >
          Click anywhere on the map
          or drag the marker to
          update the Latitude &
          Longitude fields.
        </div>

        <div
          style={{
            display: "flex",

            gap: 8,

            alignItems: "center",
          }}
        >
          <div
            style={{
              width: 10,
              height: 10,

              borderRadius: "50%",

              background: "#2ECC71",
            }}
          />

          <div
            style={{
              fontSize: 12,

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
  );
}