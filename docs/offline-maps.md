# Offline map configuration

The operator map keeps a built-in grid beneath map tiles so network timeouts or missing tile coverage do not leave an empty background. When online tiles fail, it switches to enabled local tiles, then to the grid if local tiles also fail or time out. The fallback stays selected; use Map Layers to select an online provider after internet access returns. The grid contains no roads or imagery. For geographic detail without internet, provision a local tile dataset as described below.

## Esri ArcGIS World Imagery

The same administrator page has an **Esri ArcGIS World Imagery** section. Enter an ArcGIS browser API key with basemap privileges, restrict its allowed referrers to your C2 website origins, enable the provider and save. Refresh the operator map and select **Esri ArcGIS World Imagery** under Map Layers. This is an online service, separate from offline tiles.

The key is intentionally delivered to authorized map browsers and is stored in the private map configuration file. Do not use an application secret or administrator token. The provider remains hidden while disabled or missing a key. Service authentication, quota and imagery coverage require validation with your actual account.

Service reference: https://developers.arcgis.com/rest/basemap-styles/service-data/

Open **Admin → Geospatial → Offline maps** (`/admin/geospatial`). Configure an HTTPS raster tile service reachable from operator computers, for example `https://maps.internal/tiles/{z}/{x}/{y}.png`. Its certificate must be trusted by those computers. The service must already contain map data; the portal does not download or upload datasets.

Set the attribution required by your dataset, supported zoom range, and XYZ numbering (default) or TMS numbering. Test a tile within the dataset's coverage and visually check its preview: some providers return error messages as successful image responses. Enable and save the configuration. Refresh the operator map and choose **Map Layers → Offline Local Tiles**.

Settings persist in the deployment's `auth_configuration` volume in `offline-maps.json`. Only administrators can change them; reading requires geospatial access and the corresponding license. Updates detect stale revisions to prevent silently overwriting another administrator's changes. Tile URLs must not contain credentials or API keys.

For same-origin `/tiles/` URLs, the deployment administrator must provision tile serving at that path; this deployment does not include map data or a tile server. An external local-network HTTPS tile service works without changing C2's deployment. Offline Grid remains available without geographic data. Internet-free operation still requires access to the C2 server and the local tile server.
