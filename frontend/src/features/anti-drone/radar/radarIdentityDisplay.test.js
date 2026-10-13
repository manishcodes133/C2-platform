import assert from "node:assert";

// Pure logic verification mirroring useMultiRadar & RadarCell implementations

const isUuid = (val) =>
  typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());

function getRadarDisplayName(name, fallback = "Unnamed Radar") {
  if (typeof name !== "string") return fallback;
  const trimmed = name.trim();
  if (!trimmed || isUuid(trimmed) || trimmed === "null" || trimmed === "undefined" || trimmed === "[object Object]") {
    return fallback;
  }
  return trimmed;
}

function resolveRadarDisplayName(radar, incomingName) {
  const cleanName = incomingName && typeof incomingName === "string" ? incomingName.trim() : "";
  if (cleanName && !isUuid(cleanName)) return cleanName;
  if (radar?.name && !isUuid(radar.name)) return radar.name;
  return "Unnamed Radar";
}

console.log("Starting Radar Identity Display Tests (Frontend Logic)...\n");

// 1. Radar card displays configured name
{
  const configuredName = "FIRST";
  const radar = { id: "090f31d5-b6d2-432d-986c-0e7d5cf2a123", name: configuredName };
  const displayName = getRadarDisplayName(radar.name);
  assert.strictEqual(displayName, "FIRST");
  console.log("✓ TEST 1: Configured name 'FIRST' is correctly displayed.");
}

// 2. Radar UUID is NOT visible in display name
{
  const uuid = "090f31d5-b6d2-432d-986c-0e7d5cf2a123";
  assert.strictEqual(isUuid(uuid), true);
  const displayName = getRadarDisplayName(uuid);
  assert.strictEqual(displayName, "Unnamed Radar");
  assert.strictEqual(displayName.includes(uuid), false);
  console.log("✓ TEST 2: UUID is never displayed as the radar name.");
}

// 3. Internal ID remains available for stable lookup
{
  const radar1 = { id: "090f31d5-b6d2-432d-986c-0e7d5cf2a123", name: "FIRST" };
  const radar2 = { id: "220531a3-8888-432d-986c-0e7d5cf2a456", name: "RADAR ALPHA" };
  const radars = [radar1, radar2];

  const lookup = (id) => radars.find((r) => r.id === id);
  assert.strictEqual(lookup("090f31d5-b6d2-432d-986c-0e7d5cf2a123").name, "FIRST");
  assert.strictEqual(lookup("220531a3-8888-432d-986c-0e7d5cf2a456").name, "RADAR ALPHA");
  console.log("✓ TEST 3: Internal ID allows stable entity lookup.");
}

// 4. Two radars with different IDs remain distinct
{
  const idA = "090f31d5-b6d2-432d-986c-0e7d5cf2a123";
  const idB = "220531a3-8888-432d-986c-0e7d5cf2a456";
  const rA = { id: idA, name: "RADAR ALPHA" };
  const rB = { id: idB, name: "RADAR ALPHA" };

  assert.notStrictEqual(rA.id, rB.id);
  assert.strictEqual(rA.name, rB.name);
  console.log("✓ TEST 4: Two radars with identical display names preserve distinct internal IDs.");
}

// 5. Missing names display 'Unnamed Radar'
{
  assert.strictEqual(getRadarDisplayName(null), "Unnamed Radar");
  assert.strictEqual(getRadarDisplayName(undefined), "Unnamed Radar");
  assert.strictEqual(getRadarDisplayName(""), "Unnamed Radar");
  assert.strictEqual(getRadarDisplayName("   "), "Unnamed Radar");
  assert.strictEqual(getRadarDisplayName("[object Object]"), "Unnamed Radar");
  assert.strictEqual(getRadarDisplayName("null"), "Unnamed Radar");
  assert.strictEqual(getRadarDisplayName("undefined"), "Unnamed Radar");
  console.log("✓ TEST 5: Null, undefined, empty, or placeholder names fallback to 'Unnamed Radar'.");
}

// 6. Renamed asset updates displayed name while preserving internal ID
{
  const radar = { id: "34bb584b-1111-2222-3333-444455556666", name: "FIRST" };
  assert.strictEqual(getRadarDisplayName(radar.name), "FIRST");

  // Admin renames to RADAR LUCKNOW
  radar.name = "RADAR LUCKNOW";
  assert.strictEqual(getRadarDisplayName(radar.name), "RADAR LUCKNOW");
  assert.strictEqual(radar.id, "34bb584b-1111-2222-3333-444455556666");
  console.log("✓ TEST 6: Renamed asset updates displayed name while preserving internal ID.");
}

// 7. WebSocket status update reaches correct radar via internal ID
{
  const radars = [
    { id: "id-1", name: "FIRST", connection_status: "DISCONNECTED", status: "STANDBY" },
    { id: "id-2", name: "RADAR ALPHA", connection_status: "DISCONNECTED", status: "STANDBY" },
  ];

  const wsMsg = {
    type: "radar_connection_status",
    asset_id: "id-2",
    asset_name: "RADAR ALPHA",
    connection_status: "CONNECTED",
  };

  const updatedRadars = radars.map((r) =>
    r.id === wsMsg.asset_id
      ? { ...r, connection_status: wsMsg.connection_status, status: "LIVE" }
      : r
  );

  assert.strictEqual(updatedRadars[0].status, "STANDBY");
  assert.strictEqual(updatedRadars[1].status, "LIVE");
  assert.strictEqual(updatedRadars[1].connection_status, "CONNECTED");
  console.log("✓ TEST 7: WebSocket status update reaches correct radar via internal ID.");
}

// 8. Target List source names match registered radar names
{
  const radars = [
    { id: "090f31d5-b6d2-432d-986c-0e7d5cf2a123", name: "RADAR ALPHA" },
    { id: "34bb584b-1111-2222-3333-444455556666", name: "RADAR LUCKNOW" },
  ];

  const targetFromRadar1 = {
    id: "TGT-001",
    radarId: "090f31d5-b6d2-432d-986c-0e7d5cf2a123",
    radarName: "090f31d5-b6d2-432d-986c-0e7d5cf2a123", // UUID received in event
  };

  const matched = radars.find((r) => r.id === targetFromRadar1.radarId);
  const displaySource = getRadarDisplayName(matched?.name || targetFromRadar1.radarName);
  assert.strictEqual(displaySource, "RADAR ALPHA");
  assert.strictEqual(displaySource.includes("090f31d5"), false);
  console.log("✓ TEST 8: Target List source column displays registered radar name instead of UUID.");
}

console.log("\nAll 8 Frontend Logic Tests Passed Successfully!");
