import React, { useMemo } from "react";
import { Polygon, Popup, Tooltip } from "react-leaflet";
import {
  AOALocalizationResult,
} from "../services/dfIntelligenceApi";
import {
  formatOrientationAzimuth,
  generateEllipseCoordinates,
  getQualityBadgeStyles,
} from "../utils/uncertainty";

interface ConfidenceEllipseLayerProps {
  aoaResult: AOALocalizationResult;
  confidenceLevel?: number;
}

export const ConfidenceEllipseLayer: React.FC<ConfidenceEllipseLayerProps> = ({
  aoaResult,
  confidenceLevel = 0.95,
}) => {
  const centerLat = aoaResult.latitude ?? aoaResult.estimated_lat;
  const centerLon = aoaResult.longitude ?? aoaResult.estimated_lon;
  const uncertainty = aoaResult.uncertainty;

  const majorM =
    aoaResult.uncertainty_major_m ??
    uncertainty?.major_m ??
    uncertainty?.semi_major_m ??
    0;

  const minorM =
    aoaResult.uncertainty_minor_m ??
    uncertainty?.minor_m ??
    uncertainty?.semi_minor_m ??
    0;

  const orientationDeg =
    aoaResult.uncertainty_orientation_deg ??
    uncertainty?.orientation_deg ??
    uncertainty?.angle_deg ??
    0;

  const quality = aoaResult.quality ?? "UNKNOWN";
  const qualityScore = aoaResult.quality_score;
  const qualityDetails = aoaResult.quality_details;

  const polygonCoords = useMemo(() => {
    if (!centerLat || !centerLon || majorM <= 0 || minorM <= 0) {
      return null;
    }
    return generateEllipseCoordinates({
      centerLat,
      centerLon,
      majorM,
      minorM,
      orientationDeg,
      numPoints: 48,
    });
  }, [centerLat, centerLon, majorM, minorM, orientationDeg]);

  const badgeStyles = useMemo(() => getQualityBadgeStyles(quality), [quality]);

  if (!polygonCoords || polygonCoords.length < 3) {
    return null;
  }

  const confidencePct = Math.round(
    (aoaResult.confidence_level ?? uncertainty?.confidence_level ?? confidenceLevel) * 100
  );

  return (
    <Polygon
      positions={polygonCoords}
      pathOptions={{
        color: badgeStyles.strokeColor,
        weight: 2,
        dashArray: "6, 6",
        fillColor: badgeStyles.fillColor,
        fillOpacity: 0.12,
      }}
    >
      <Tooltip direction="top" offset={[0, -10]} opacity={0.95} sticky>
        <div style={{ padding: "4px 6px", fontSize: "11px", color: "#f3f4f6" }}>
          <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                backgroundColor: badgeStyles.text,
                display: "inline-block",
              }}
            />
            {confidencePct}% Confidence Error Ellipse
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "2px 8px" }}>
            <span style={{ color: "#9ca3af" }}>Quality:</span>
            <span style={{ color: badgeStyles.text, fontWeight: 600 }}>
              {quality} {qualityScore !== null && qualityScore !== undefined ? `(${qualityScore.toFixed(0)}/100)` : ""}
            </span>
            <span style={{ color: "#9ca3af" }}>Major Axis:</span>
            <span style={{ fontWeight: 600 }}>{majorM.toFixed(1)} m</span>
            <span style={{ color: "#9ca3af" }}>Minor Axis:</span>
            <span style={{ fontWeight: 600 }}>{minorM.toFixed(1)} m</span>
            <span style={{ color: "#9ca3af" }}>Orientation:</span>
            <span style={{ fontWeight: 600 }}>{formatOrientationAzimuth(orientationDeg)}</span>
            {uncertainty?.cep50_m ? (
              <>
                <span style={{ color: "#9ca3af" }}>CEP50:</span>
                <span style={{ fontWeight: 600 }}>{uncertainty.cep50_m.toFixed(1)} m</span>
              </>
            ) : null}
          </div>
        </div>
      </Tooltip>

      <Popup>
        <div style={{ width: "260px", fontSize: "12px", color: "#1f2937", lineHeight: 1.4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
            <strong style={{ fontSize: "13px", color: "#111827" }}>
              {confidencePct}% Position Uncertainty
            </strong>
            <span
              style={{
                padding: "2px 6px",
                borderRadius: "4px",
                fontSize: "10px",
                fontWeight: 700,
                backgroundColor: badgeStyles.bg,
                color: badgeStyles.text,
                border: `1px solid ${badgeStyles.border}`,
              }}
            >
              {quality}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: "3px 8px", fontSize: "11px", marginBottom: "8px" }}>
            <span style={{ color: "#6b7280" }}>Semi-Major Axis:</span>
            <span style={{ fontWeight: 600 }}>{majorM.toFixed(1)} m</span>

            <span style={{ color: "#6b7280" }}>Semi-Minor Axis:</span>
            <span style={{ fontWeight: 600 }}>{minorM.toFixed(1)} m</span>

            <span style={{ color: "#6b7280" }}>Orientation (TN):</span>
            <span style={{ fontWeight: 600 }}>{formatOrientationAzimuth(orientationDeg)}</span>

            <span style={{ color: "#6b7280" }}>Scaling (k_p):</span>
            <span>{uncertainty?.scaling_factor ? uncertainty.scaling_factor.toFixed(4) : "2.4477"}</span>

            {uncertainty?.sigma_major_m ? (
              <>
                <span style={{ color: "#6b7280" }}>1-Sigma Major:</span>
                <span>{uncertainty.sigma_major_m.toFixed(1)} m</span>
              </>
            ) : null}

            {uncertainty?.sigma_minor_m ? (
              <>
                <span style={{ color: "#6b7280" }}>1-Sigma Minor:</span>
                <span>{uncertainty.sigma_minor_m.toFixed(1)} m</span>
              </>
            ) : null}

            {uncertainty?.cep50_m ? (
              <>
                <span style={{ color: "#6b7280" }}>CEP50:</span>
                <span>{uncertainty.cep50_m.toFixed(1)} m</span>
              </>
            ) : null}

            <span style={{ color: "#6b7280" }}>Condition (κ):</span>
            <span>
              {uncertainty?.condition_number
                ? uncertainty.condition_number.toFixed(1)
                : aoaResult.condition_number
                ? aoaResult.condition_number.toFixed(1)
                : "1.0"}
            </span>

            {uncertainty?.gdop || aoaResult.gdop_m ? (
              <>
                <span style={{ color: "#6b7280" }}>GDOP:</span>
                <span>{(uncertainty?.gdop ?? aoaResult.gdop_m)?.toFixed(1)} m</span>
              </>
            ) : null}
          </div>

          {qualityDetails?.reasons && qualityDetails.reasons.length > 0 ? (
            <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: "6px" }}>
              <span style={{ fontSize: "10px", fontWeight: 700, color: "#4b5563", textTransform: "uppercase" }}>
                Quality Assessment:
              </span>
              <ul style={{ margin: "4px 0 0 0", paddingLeft: "16px", fontSize: "10px", color: "#6b7280" }}>
                {qualityDetails.reasons.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Popup>
    </Polygon>
  );
};
