import { getRawIconSvg } from "../../../components/assetIconRegistry";
import type { AssetRecord } from "../../../api/assets";

/**
 * Renders the two "appearance" table cells (Icon + Color) for an asset row.
 * Read-only: shows the asset's custom icon/color when set, otherwise the
 * default icon for the asset type.
 */
export default function AssetAppearanceCells({ asset }: { asset: AssetRecord }) {
  const icon = asset.icon ?? null;
  const color = asset.color ?? null;
  // A custom icon picked in the form is a registry key; fall back to the type's default.
  const typeSvg =
    (icon && !icon.startsWith("data:") && getRawIconSvg(icon)) ||
    getRawIconSvg(asset.type ?? "");

  const isImage =
    !!icon &&
    (icon.startsWith("data:") || icon.startsWith("http") || icon.startsWith("/"));

  return (
    <>
      {/* Icon */}
      <td style={{ padding: "8px 10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {isImage ? (
            <img
              src={icon as string}
              alt={`${asset.name} icon`}
              width={28}
              height={28}
              style={{ objectFit: "contain" }}
            />
          ) : typeSvg ? (
            <span
              aria-label={`${asset.name} icon`}
              style={{
                display: "inline-flex",
                width: 28,
                height: 28,
                color: color ?? "currentColor",
              }}
              dangerouslySetInnerHTML={{ __html: typeSvg }}
            />
          ) : (
            <small>—</small>
          )}
        </div>
      </td>

      {/* Color */}
      <td style={{ padding: "8px 10px" }}>
        {color ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 4,
                background: color,
                border: "1px solid rgba(0,0,0,0.2)",
                display: "inline-block",
              }}
            />
            <small>{color}</small>
          </div>
        ) : (
          <small>Default</small>
        )}
      </td>
    </>
  );
}
