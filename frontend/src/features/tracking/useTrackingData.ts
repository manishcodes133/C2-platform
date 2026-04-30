/**
 * Tracking Intelligence — simulated real-time data for assets, vehicles, personnel.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type EntityCategory = "asset" | "vehicle" | "person";

export type AssetStatus   = "ACTIVE" | "IDLE" | "LOST";
export type VehicleStatus = "MOVING" | "STOPPED" | "OVERSPEED" | "OFFLINE";
export type PersonStatus  = "SAFE" | "IN_DANGER" | "SOS" | "OFFLINE";

export interface Asset {
  id: string;
  name: string;
  type: "equipment" | "container" | "device";
  status: AssetStatus;
  lat: number;
  lon: number;
  lastSeen: string;
  battery?: number;
}

export interface Vehicle {
  id: string;
  name: string;
  type: "truck" | "jeep" | "drone_carrier" | "ambulance";
  status: VehicleStatus;
  lat: number;
  lon: number;
  speed: number;       // km/h
  heading: number;     // degrees
  fuel: number;        // 0-100%
  path: [number, number][];
  lastSeen: string;
}

export interface Person {
  id: string;
  name: string;
  role: "soldier" | "officer" | "medic" | "engineer";
  status: PersonStatus;
  lat: number;
  lon: number;
  lastActivity: string;
  battery: number;
  sosActive: boolean;
  path: [number, number][];
}

export interface GeoFence {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusKm: number;
  type: "restricted" | "safe" | "alert";
}

export interface TrackingAlert {
  id: string;
  time: string;
  category: EntityCategory;
  entityId: string;
  type: "OVERSPEED" | "GEOFENCE_BREACH" | "SOS" | "ASSET_MOVED" | "OFFLINE" | "BATTERY_LOW";
  message: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

export interface TrackingState {
  assets: Asset[];
  vehicles: Vehicle[];
  people: Person[];
  fences: GeoFence[];
  alerts: TrackingAlert[];
}

// ── Base coordinates (Bangalore area) ────────────────────────────────────────
const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;

function rand(a: number, b: number) { return a + Math.random() * (b - a); }
function randInt(a: number, b: number) { return Math.floor(rand(a, b)); }
function offset(base: number, km: number) { return base + rand(-km, km) * 0.009; }
function ts() { return new Date().toLocaleTimeString(); }

function makeAssets(): Asset[] {
  return [
    { id: "AST_001", name: "Radar Unit Alpha",   type: "equipment", status: "ACTIVE", lat: offset(BASE_LAT, 2), lon: offset(BASE_LON, 2), lastSeen: ts(), battery: 87 },
    { id: "AST_002", name: "Supply Container 1", type: "container", status: "IDLE",   lat: offset(BASE_LAT, 3), lon: offset(BASE_LON, 3), lastSeen: ts(), battery: 100 },
    { id: "AST_003", name: "Comms Device B7",    type: "device",    status: "ACTIVE", lat: offset(BASE_LAT, 1), lon: offset(BASE_LON, 1), lastSeen: ts(), battery: 42 },
    { id: "AST_004", name: "Sensor Node 12",     type: "device",    status: "LOST",   lat: offset(BASE_LAT, 5), lon: offset(BASE_LON, 5), lastSeen: ts(), battery: 0  },
  ];
}

function makeVehicles(): Vehicle[] {
  return [
    { id: "VEH_01", name: "Patrol Jeep Alpha",  type: "jeep",          status: "MOVING",   lat: offset(BASE_LAT, 2), lon: offset(BASE_LON, 2), speed: rand(30, 60),  heading: randInt(0, 360), fuel: rand(40, 90), path: [], lastSeen: ts() },
    { id: "VEH_02", name: "Supply Truck Bravo", type: "truck",         status: "STOPPED",  lat: offset(BASE_LAT, 4), lon: offset(BASE_LON, 4), speed: 0,             heading: randInt(0, 360), fuel: rand(20, 60), path: [], lastSeen: ts() },
    { id: "VEH_03", name: "Drone Carrier C",    type: "drone_carrier", status: "MOVING",   lat: offset(BASE_LAT, 3), lon: offset(BASE_LON, 3), speed: rand(40, 80),  heading: randInt(0, 360), fuel: rand(50, 95), path: [], lastSeen: ts() },
    { id: "VEH_04", name: "Medic Unit Delta",   type: "ambulance",     status: "OVERSPEED",lat: offset(BASE_LAT, 1), lon: offset(BASE_LON, 1), speed: rand(90, 120), heading: randInt(0, 360), fuel: rand(30, 70), path: [], lastSeen: ts() },
  ];
}

function makePeople(): Person[] {
  return [
    { id: "PRS_01", name: "Sgt. Rajan Kumar",   role: "soldier",  status: "SAFE",      lat: offset(BASE_LAT, 1), lon: offset(BASE_LON, 1), lastActivity: ts(), battery: 78, sosActive: false, path: [] },
    { id: "PRS_02", name: "Lt. Priya Sharma",   role: "officer",  status: "SAFE",      lat: offset(BASE_LAT, 2), lon: offset(BASE_LON, 2), lastActivity: ts(), battery: 91, sosActive: false, path: [] },
    { id: "PRS_03", name: "Cpl. Arjun Singh",   role: "medic",    status: "IN_DANGER", lat: offset(BASE_LAT, 3), lon: offset(BASE_LON, 3), lastActivity: ts(), battery: 34, sosActive: false, path: [] },
    { id: "PRS_04", name: "Pvt. Meena Patel",   role: "engineer", status: "SAFE",      lat: offset(BASE_LAT, 2), lon: offset(BASE_LON, 2), lastActivity: ts(), battery: 55, sosActive: false, path: [] },
    { id: "PRS_05", name: "Maj. Vikram Nair",   role: "officer",  status: "SOS",       lat: offset(BASE_LAT, 4), lon: offset(BASE_LON, 4), lastActivity: ts(), battery: 12, sosActive: true,  path: [] },
  ];
}

const DEFAULT_FENCES: GeoFence[] = [
  { id: "FNC_01", name: "HQ Perimeter",    lat: BASE_LAT,           lon: BASE_LON,           radiusKm: 1.5, type: "safe"       },
  { id: "FNC_02", name: "Restricted Zone", lat: BASE_LAT + 0.03,    lon: BASE_LON + 0.03,    radiusKm: 0.8, type: "restricted" },
  { id: "FNC_03", name: "Alert Zone",      lat: BASE_LAT - 0.025,   lon: BASE_LON - 0.025,   radiusKm: 1.0, type: "alert"      },
];

function alert(category: EntityCategory, entityId: string, type: TrackingAlert["type"], message: string, severity: TrackingAlert["severity"]): TrackingAlert {
  return { id: Date.now().toString() + Math.random(), time: ts(), category, entityId, type, message, severity };
}

function distKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  return Math.sqrt((lat1 - lat2) ** 2 + (lon1 - lon2) ** 2) / 0.009;
}

export function useTrackingData() {
  const [state, setState] = useState<TrackingState>({
    assets: makeAssets(), vehicles: makeVehicles(), people: makePeople(),
    fences: DEFAULT_FENCES, alerts: [],
  });

  const tickRef = useRef(0);

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 1;
      const tick = tickRef.current;

      setState((prev) => {
        const newAlerts: TrackingAlert[] = [];

        // ── Move vehicles ─────────────────────────────────────────────
        const vehicles = prev.vehicles.map((v) => {
          if (v.status === "STOPPED" || v.status === "OFFLINE") return v;
          const rad  = (v.heading * Math.PI) / 180;
          const step = (v.speed / 3600) * 0.8 * 0.009;
          const newLat = v.lat + step * Math.cos(rad);
          const newLon = v.lon + step * Math.sin(rad);
          const newPath: [number, number][] = [...v.path.slice(-30), [newLat, newLon]];
          const newSpeed = Math.max(0, Math.min(130, v.speed + rand(-5, 5)));
          const newStatus: VehicleStatus = newSpeed > 100 ? "OVERSPEED" : newSpeed > 0 ? "MOVING" : "STOPPED";
          if (newStatus === "OVERSPEED" && v.status !== "OVERSPEED") {
            newAlerts.push(alert("vehicle", v.id, "OVERSPEED", `${v.name} exceeding speed limit (${newSpeed.toFixed(0)} km/h)`, "HIGH"));
          }
          // Geo-fence check
          prev.fences.forEach((f) => {
            if (f.type === "restricted" && distKm(newLat, newLon, f.lat, f.lon) < f.radiusKm) {
              newAlerts.push(alert("vehicle", v.id, "GEOFENCE_BREACH", `${v.name} entered restricted zone ${f.name}`, "CRITICAL"));
            }
          });
          return { ...v, lat: newLat, lon: newLon, path: newPath, speed: newSpeed, status: newStatus, fuel: Math.max(0, v.fuel - 0.02), lastSeen: ts() };
        });

        // ── Move people ───────────────────────────────────────────────
        const people = prev.people.map((p) => {
          if (p.status === "OFFLINE") return p;
          const heading = rand(0, 360);
          const step    = 0.0002;
          const newLat  = p.lat + step * Math.cos((heading * Math.PI) / 180);
          const newLon  = p.lon + step * Math.sin((heading * Math.PI) / 180);
          const newPath: [number, number][] = [...p.path.slice(-30), [newLat, newLon]];
          const newBatt = Math.max(0, p.battery - 0.05);
          if (newBatt < 10 && p.battery >= 10) {
            newAlerts.push(alert("person", p.id, "BATTERY_LOW", `${p.name} battery critical (${newBatt.toFixed(0)}%)`, "HIGH"));
          }
          // Geo-fence
          prev.fences.forEach((f) => {
            if (f.type === "restricted" && distKm(newLat, newLon, f.lat, f.lon) < f.radiusKm) {
              newAlerts.push(alert("person", p.id, "GEOFENCE_BREACH", `${p.name} entered restricted zone ${f.name}`, "CRITICAL"));
            }
          });
          return { ...p, lat: newLat, lon: newLon, path: newPath, battery: newBatt, lastActivity: ts() };
        });

        // ── Occasional SOS ────────────────────────────────────────────
        let updatedPeople = people;
        if (tick % 40 === 0) {
          const idx = randInt(0, people.length);
          const p   = people[idx];
          if (p && !p.sosActive) {
            updatedPeople = people.map((pp, i) => i === idx ? { ...pp, sosActive: true, status: "SOS" as PersonStatus } : pp);
            newAlerts.push(alert("person", p.id, "SOS", `SOS ACTIVATED by ${p.name}`, "CRITICAL"));
          }
        }
        if (tick % 55 === 0) {
          updatedPeople = updatedPeople.map((p) => p.sosActive ? { ...p, sosActive: false, status: "SAFE" as PersonStatus } : p);
        }

        return {
          ...prev, vehicles, people: updatedPeople,
          alerts: [...newAlerts, ...prev.alerts].slice(0, 100),
        };
      });
    }, 800);
    return () => clearInterval(id);
  }, []);

  const triggerSOS = useCallback((personId: string) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.map((p) => p.id === personId ? { ...p, sosActive: true, status: "SOS" } : p),
      alerts: [alert("person", personId, "SOS", `Manual SOS: ${personId}`, "CRITICAL"), ...prev.alerts].slice(0, 100),
    }));
  }, []);

  const clearSOS = useCallback((personId: string) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.map((p) => p.id === personId ? { ...p, sosActive: false, status: "SAFE" } : p),
    }));
  }, []);

  return { state, triggerSOS, clearSOS };
}
