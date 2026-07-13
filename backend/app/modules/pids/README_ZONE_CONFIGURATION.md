# PIDS Zone Configuration

## 1. Purpose

The Zone Configuration module manages the geographic mapping of logical PIDS (Perimeter Intrusion Detection System) zones and paths. 
This configuration enables the system to map raw sensor alarms (e.g., "Zone 2, 150m from Start") to real-world Latitude/Longitude coordinates for visualization on the Tactical Map and Perimeter Map.

Instead of drawing paths manually in the UI, operators bulk-import an Excel file containing sequential path coordinates. The backend instantly validates topology, prevents geographic duplication, and pre-calculates GIS metadata (such as Haversine distances, bounding boxes, and centroids) so that map rendering and alarm location interpolation are fast and efficient.

---

## 2. Accepted Excel Format

The system supports Excel files (`.xlsx`, `.xls`). The first row must be the header row. 
The importer is robust against formatting differences, automatically collapsing spaces, ignoring underscores, and ignoring capitalization.

| Canonical Field  | Accepted Aliases               | Required | Data Type | Example |
| --------------- | ------------------------------ | -------- | ------- | ------- |
| `ZONE_NUMBER`     | Zone, Zone No, Zone Number       | **Yes**  | Integer | 1       |
| `PATH_NAME`       | Path, Path Name                  | **Yes**  | String  | Sector A|
| `START_POINT`     | Start Point, Start Point Number, StartPoint | **Yes**  | Integer | 101     |
| `START_LATITUDE`  | Start Latitude, Latitude Start, StartLat | **Yes**  | Float   | 28.7041 |
| `START_LONGITUDE` | Start Longitude, Longitude Start, StartLon | **Yes**  | Float   | 77.1025 |
| `START_ALTITUDE`  | Start Altitude, Altitude Start, StartAlt | Optional | Float   | 0       |
| `END_POINT`       | End Point, End Point Number, EndPoint | **Yes**  | Integer | 102     |
| `END_LATITUDE`    | End Latitude, Latitude End, EndLat | **Yes**  | Float   | 28.7055 |
| `END_LONGITUDE`   | End Longitude, Longitude End, EndLon | **Yes**  | Float   | 77.1032 |
| `END_ALTITUDE`    | End Altitude, Altitude End, EndAlt | Optional | Float   | 0       |
| `ENABLED`         | Enabled, Active, Is Enabled      | Optional | Boolean | TRUE    |

---

## 3. Example Excel Structure

| Zone Number | Path Name | Start Point | Start Latitude | Start Longitude | End Point | End Latitude | End Longitude | Enabled |
|---|---|---|---|---|---|---|---|---|
| 1 | Segment A | 1 | 45.1230 | -75.1230 | 2 | 45.1235 | -75.1231 | TRUE |
| 1 | Segment B | 2 | 45.1235 | -75.1231 | 3 | 45.1240 | -75.1228 | TRUE |
| 2 | Sector X  | 1 | 46.0001 | -76.0001 | 2 | 46.0005 | -76.0005 | TRUE |

*(Note: Altitudes are safely omitted in this example).*

---

## 4. Validation Rules

The backend importer rigorously enforces data integrity before committing to the database:

- **Missing Values & Aliases:** If a required canonical field is missing, the API rejects the file and lists the missing field along with all its accepted aliases.
- **Topological Continuity:** Sequential paths within the same zone must connect. If Path 1 ends at Point `2`, Path 2 must begin at Point `2`. Broken chains are immediately rejected.
- **Duplicate Points with Conflicting Coordinates:** Point coordinates are natively deduplicated using `(Zone Number, Point Number)`. If the same Point Number is defined later with *different* coordinates, the upload is rejected.
- **Duplicate Paths:** Two paths within the same zone cannot share the exact same `Path Name`.
- **Coordinate Bounds:** Latitude must be strictly between -90 and 90, and Longitude strictly between -180 and 180.
- **Sequence Preservation:** The `sequence_no` in the database is automatically assigned based on the exact sequential upload order found in the Excel rows.

---

## 5. Import Workflow

The backend follows a strict multi-pass pipeline:

1. **Excel Upload** via `POST /api/pids/map-config/upload`
2. **Header Normalization:** Reads the top row and standardizes every column name into canonical keys using the Alias Registry (e.g., `"start point number"` ➔ `START_POINT`).
3. **Validation:** Iterates the rows, verifying coordinate boundaries, point deduplication, and topological continuity.
4. **Previous Data Wipe:** Deletes the existing configuration globally.
5. **GIS Parsing:** Converts Lat/Lon coordinates into Earth distances (meters) using the Haversine formula, maintaining a running `cumulative_start_m` and `cumulative_end_m` for each path sequence.
6. **Bounds & Centroid Computation:** Calculates the bounding box (Min/Max Lat/Lon) and the mathematical centroid for every Zone.
7. **Database Storage:** Inserts normalized data into `pids_map_zones`, `pids_map_points`, and `pids_map_paths`.

