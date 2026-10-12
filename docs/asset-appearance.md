# Asset icons and colors

In Admin ? Assets & Systems, select an asset type. Use the Icon and Color columns in each registered asset row. Uploads and color changes save immediately. Each column has a Reset control. PNG, JPEG and WebP uploads up to 2 MB are resized to 64 × 64 PNGs in the browser. The server accepts only bounded PNG data and six-digit hex colors.

Uploaded images preserve their original colors; marker borders use the chosen color. Without an uploaded icon, the existing type symbol remains. Operational status styling still applies to standard markers. Reset in the Icon column keeps the chosen color; Reset in the Color column keeps the icon. Refresh an open map if the new marker has not appeared.

Overrides are shared between users and stored by asset ID in `asset-appearance.json` within the persistent `auth_configuration` volume. They are not device connection settings and survive ordinary asset edits. Back up that volume with the installation. Appearance writes require the existing assets write permission and license checks.
