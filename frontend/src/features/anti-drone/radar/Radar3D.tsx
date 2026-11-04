/**
 * Radar3D — WebGL radar scope using Three.js
 *
 * Features:
 *   - Grid plane (XZ) with neon lines
 *   - Concentric range rings on the ground plane
 *   - Glowing sphere per target, positioned at (x, z, altitude)
 *   - Heading arrow per target
 *   - Threat-color coded (LOW/MEDIUM/HIGH/CRITICAL)
 *   - OrbitControls: rotate, zoom, pan
 *   - Responsive canvas via ResizeObserver
 *   - 60 FPS rAF loop
 */
import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ScopeTarget } from "./RadarCanvas";
export { default as Radar3DView } from "./Radar3DView";

const THREAT_HEX: Record<string, number> = {
  LOW:      0x00ff9c,
  MEDIUM:   0xffd700,
  HIGH:     0xff8c00,
  CRITICAL: 0xff3b3b,
};

const BASE_COLOR  = 0x00e5ff;
const GRID_COLOR  = 0x1e3a5f;
const RING_COLOR  = 0x00e5ff;
const BG_COLOR    = 0x061726;
const MAX_RANGE_M = 15_000; // 15 km in metres

interface Props {
  targets:   ScopeTarget[];
  maxRangeKm: number;
}

export default function Radar3D({ targets, maxRangeKm }: Props) {
  const mountRef   = useRef<HTMLDivElement>(null);
  const sceneRef   = useRef<THREE.Scene | null>(null);
  const rendRef    = useRef<THREE.WebGLRenderer | null>(null);
  const camRef     = useRef<THREE.PerspectiveCamera | null>(null);
  const ctrlRef    = useRef<OrbitControls | null>(null);
  const rafRef     = useRef<number | null>(null);
  const targGrpRef = useRef<THREE.Group | null>(null);

  const SCALE = 1 / 100; // 1 unit = 100 m → 15 km = 150 units

  // ── Init Three.js scene (once) ────────────────────────────────────────────
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const W = mount.clientWidth  || 400;
    const H = mount.clientHeight || 400;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    scene.fog = new THREE.FogExp2(BG_COLOR, 0.004);
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 2000);
    camera.position.set(0, 120, 120);
    camera.lookAt(0, 0, 0);
    camRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = false;
    mount.appendChild(renderer.domElement);
    rendRef.current = renderer;

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance   = 20;
    controls.maxDistance   = 400;
    controls.maxPolarAngle = Math.PI / 2.1;
    ctrlRef.current = controls;

    // ── Ground grid ───────────────────────────────────────────────────────
    const gridHelper = new THREE.GridHelper(300, 30, GRID_COLOR, GRID_COLOR);
    (gridHelper.material as THREE.LineBasicMaterial).opacity = 0.3;
    (gridHelper.material as THREE.LineBasicMaterial).transparent = true;
    scene.add(gridHelper);

    // ── Range rings on ground plane ───────────────────────────────────────
    const ringMat = new THREE.LineBasicMaterial({ color: RING_COLOR, opacity: 0.25, transparent: true });
    [0.33, 0.66, 1.0].forEach((frac) => {
      const r = 150 * frac;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      scene.add(new THREE.Line(geo, ringMat));
    });

    // ── Azimuth spokes ────────────────────────────────────────────────────
    const spokeMat = new THREE.LineBasicMaterial({ color: GRID_COLOR, opacity: 0.2, transparent: true });
    for (let a = 0; a < 360; a += 30) {
      const rad = (a * Math.PI) / 180;
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(rad) * 150, 0, Math.sin(rad) * 150),
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      scene.add(new THREE.Line(geo, spokeMat));
    }

    // ── Base marker (centre pillar) ───────────────────────────────────────
    const baseGeo = new THREE.CylinderGeometry(0.5, 0.5, 8, 8);
    const baseMat = new THREE.MeshBasicMaterial({ color: BASE_COLOR });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set(0, 4, 0);
    scene.add(baseMesh);

    // Glow ring at base
    const baseRingGeo = new THREE.RingGeometry(2, 3, 32);
    const baseRingMat = new THREE.MeshBasicMaterial({ color: BASE_COLOR, side: THREE.DoubleSide, opacity: 0.3, transparent: true });
    const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
    baseRing.rotation.x = -Math.PI / 2;
    scene.add(baseRing);

    // ── Target group (rebuilt each frame) ────────────────────────────────
    const targGrp = new THREE.Group();
    scene.add(targGrp);
    targGrpRef.current = targGrp;

    // ── Ambient + directional light ───────────────────────────────────────
    scene.add(new THREE.AmbientLight(0x112233, 2));
    const dirLight = new THREE.DirectionalLight(0x00e5ff, 0.5);
    dirLight.position.set(50, 100, 50);
    scene.add(dirLight);

    // ── rAF loop ──────────────────────────────────────────────────────────
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // ── ResizeObserver ────────────────────────────────────────────────────
    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      console.log("[3D] Resized:", w, h);
    });
    ro.observe(mount);

    console.log("[3D] Scene initialized");

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Update targets every render ───────────────────────────────────────────
  useEffect(() => {
    const grp = targGrpRef.current;
    if (!grp) return;

    // Clear previous target meshes
    while (grp.children.length > 0) {
      const child = grp.children[0] as THREE.Mesh;
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else (child.material as THREE.Material)?.dispose();
      grp.remove(child);
    }

    const maxR = maxRangeKm * 1000; // metres

    targets.forEach((t) => {
      const color = THREAT_HEX[t.threatLevel] ?? 0x00ff9c;

      // Convert polar (azimuth, distance) → Cartesian (x, z)
      const distM  = t.distKm * 1000;
      const azRad  = ((t.azimuthDeg - 90) * Math.PI) / 180;
      const frac   = Math.min(distM / maxR, 0.97);
      const x      = Math.cos(azRad) * frac * 150;
      const z      = Math.sin(azRad) * frac * 150;
      const y      = Math.max(0.5, (t.altitude / 1000) * 30); // altitude → height

      // Sphere
      const geo  = new THREE.SphereGeometry(t.threatLevel === "CRITICAL" ? 1.8 : 1.2, 16, 16);
      const mat  = new THREE.MeshBasicMaterial({ color });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      grp.add(mesh);

      // Glow halo (larger transparent sphere)
      const haloGeo = new THREE.SphereGeometry(t.threatLevel === "CRITICAL" ? 4 : 2.8, 12, 12);
      const haloMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.BackSide });
      const halo    = new THREE.Mesh(haloGeo, haloMat);
      halo.position.set(x, y, z);
      grp.add(halo);

      // Vertical drop line to ground
      const linePts = [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, y, z)];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
      const lineMat = new THREE.LineBasicMaterial({ color, opacity: 0.3, transparent: true });
      grp.add(new THREE.Line(lineGeo, lineMat));

      // Heading arrow
      const headRad = ((t.heading - 90) * Math.PI) / 180;
      const arrowLen = 6;
      const arrowPts = [
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(x + Math.cos(headRad) * arrowLen, y, z + Math.sin(headRad) * arrowLen),
      ];
      const arrowGeo = new THREE.BufferGeometry().setFromPoints(arrowPts);
      const arrowMat = new THREE.LineBasicMaterial({ color, opacity: 0.7, transparent: true });
      grp.add(new THREE.Line(arrowGeo, arrowMat));
    });

    console.log("[3D] Targets:", targets.length, "| Mode: 3D ACTIVE");
  }, [targets, maxRangeKm]);

  return (
    <div
      ref={mountRef}
      style={{ width: "100%", height: "100%", background: "#061726", borderRadius: "50%", overflow: "hidden" }}
    />
  );
}
