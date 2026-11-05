
import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface Apu3DViewerProps {
  azimuth: number;
  elevation: number;
  isDark: boolean;
  accent: string;
  onGoTo?: (angle: number) => void;
}

type CameraView = "iso" | "top" | "front" | "side";

export default function Apu3DViewer({
  azimuth,
  elevation,
  isDark,
  accent,
  onGoTo,
}: Apu3DViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const azimuthRef = useRef<THREE.Group | null>(null);
  const elevationRef = useRef<THREE.Group | null>(null);
  const beamRef = useRef<THREE.Mesh | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const frameRef = useRef<number | null>(null);
  const [view, setView] = useState<CameraView>("iso");
  const [showBeam, setShowBeam] = useState(true);
  const [webglError, setWebglError] = useState(false);
  const [selectedAngle, setSelectedAngle] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(
      Math.max(host.clientWidth, 1),
      Math.max(host.clientHeight, 1)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = null;
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(host.clientWidth, 1) /
        Math.max(host.clientHeight, 1),
      0.1,
      100
    );
    camera.position.set(6.5, 5.2, 8);
    cameraRef.current = camera;

    const controls = new OrbitControls(
      camera,
      renderer.domElement
    );
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 5;
    controls.maxDistance = 17;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(0, 1.8, 0);
    controlsRef.current = controls;

    const model = new THREE.Group();
    scene.add(model);

    const metal = new THREE.MeshStandardMaterial({
      color: isDark ? 0x24394d : 0x607487,
      metalness: 0.82,
      roughness: 0.3,
    });

    const darkMetal = new THREE.MeshStandardMaterial({
      color: isDark ? 0x101c2b : 0x344657,
      metalness: 0.76,
      roughness: 0.35,
    });

    const accentMaterial = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.22,
      metalness: 0.5,
      roughness: 0.28,
    });

    const antennaMaterial = new THREE.MeshStandardMaterial({
      color: isDark ? 0xd9e6f2 : 0xe7edf2,
      metalness: 0.68,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });

    const addMesh = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      parent: THREE.Object3D,
      position: [number, number, number],
      rotation?: [number, number, number]
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // Ground platform and mounting feet.
    addMesh(
      new THREE.CylinderGeometry(1.45, 1.55, 0.24, 64),
      darkMetal,
      model,
      [0, 0.22, 0]
    );

    addMesh(
      new THREE.CylinderGeometry(1.2, 1.35, 0.16, 64),
      metal,
      model,
      [0, 0.42, 0]
    );

    addMesh(
      new THREE.CylinderGeometry(0.95, 1.0, 0.12, 48),
      accentMaterial,
      model,
      [0, 0.56, 0]
    );

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addMesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.08, 16),
        antennaMaterial,
        model,
        [
          1.17 * Math.cos(a),
          0.36,
          1.17 * Math.sin(a),
        ]
      );
    }

    // Azimuth assembly: this group rotates around the vertical axis.
    const azimuthGroup = new THREE.Group();
    azimuthGroup.position.y = 0.62;
    model.add(azimuthGroup);
    azimuthRef.current = azimuthGroup;

    addMesh(
      new THREE.CylinderGeometry(0.76, 0.82, 0.2, 48),
      darkMetal,
      azimuthGroup,
      [0, 0.12, 0]
    );

    addMesh(
      new THREE.CylinderGeometry(0.46, 0.54, 0.65, 40),
      metal,
      azimuthGroup,
      [0, 0.52, 0]
    );

    addMesh(
      new THREE.CylinderGeometry(0.34, 0.46, 0.12, 40),
      accentMaterial,
      azimuthGroup,
      [0, 0.89, 0]
    );

    // Elevation pivot and supporting fork.
    const forkHeight = 1.95;

    for (const side of [-1, 1]) {
      addMesh(
        new THREE.BoxGeometry(0.14, 1.05, 0.18),
        metal,
        azimuthGroup,
        [side * 0.48, 1.42, 0]
      );

      addMesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.14, 32),
        darkMetal,
        azimuthGroup,
        [side * 0.53, forkHeight, 0],
        [0, 0, Math.PI / 2]
      );
    }

    // Antenna assembly pivots around its horizontal elevation axis.
    const elevationGroup = new THREE.Group();
    elevationGroup.position.set(0, forkHeight, 0);
    azimuthGroup.add(elevationGroup);
    elevationRef.current = elevationGroup;

    // Rear motor housing.
    addMesh(
      new THREE.CylinderGeometry(0.28, 0.3, 0.48, 32),
      darkMetal,
      elevationGroup,
      [0, 0, -0.35],
      [Math.PI / 2, 0, 0]
    );

    // Antenna support arm.
    addMesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.95),
      metal,
      elevationGroup,
      [0, 0, 0.35]
    );

    // Dish represented by a shallow curved surface.
    const dishGeometry = new THREE.SphereGeometry(
      0.95,
      48,
      32,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.32
    );

    const dish = addMesh(
      dishGeometry,
      antennaMaterial,
      elevationGroup,
      [0, 0, 1.05],
      [Math.PI, 0, 0]
    );

    // Rim around the antenna dish.
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.94, 0.035, 10, 64),
      accentMaterial
    );
    rim.position.set(0, 0, 1.05);
    elevationGroup.add(rim);

    // Feed support and antenna feed.
    addMesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.7, 12),
      darkMetal,
      elevationGroup,
      [0, 0, 0.7],
      [Math.PI / 2, 0, 0]
    );

    addMesh(
      new THREE.SphereGeometry(0.12, 24, 16),
      accentMaterial,
      elevationGroup,
      [0, 0, 0.32]
    );

    // Decorative azimuth index.
    addMesh(
      new THREE.BoxGeometry(0.07, 0.06, 0.5),
      accentMaterial,
      azimuthGroup,
      [0, 0.24, 0.92]
    );

    // Beam visualization; visual only, not a real RF simulation.
    const beamGeometry = new THREE.ConeGeometry(
      0.48,
      3.8,
      32,
      1,
      true
    );

    const beamMaterial = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const beam = new THREE.Mesh(
      beamGeometry,
      beamMaterial
    );
    beam.position.set(0, 0, 2.8);
    beam.rotation.x = Math.PI / 2;
    elevationGroup.add(beam);
    beamRef.current = beam;

    // Lighting.
    scene.add(new THREE.HemisphereLight(0xd9ecff, 0x182435, 2.1));

    const keyLight = new THREE.DirectionalLight(
      0xffffff,
      3.0
    );
    keyLight.position.set(5, 9, 6);
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(accent, 24, 18);
    fillLight.position.set(-4, 4, -3);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(
      0x69aaff,
      1.5
    );
    rimLight.position.set(-5, 3, 5);
    scene.add(rimLight);

    // Ground grid.
    const grid = new THREE.GridHelper(
      12,
      24,
      accent,
      isDark ? 0x24354a : 0xc6d4e0
    );
    grid.position.y = 0.04;
    const gridMaterials = Array.isArray(grid.material)
      ? grid.material
      : [grid.material];

    gridMaterials.forEach((material) => {
      material.transparent = true;
      material.opacity = isDark ? 0.3 : 0.45;
    });
    scene.add(grid);

    // Subtle ground shadow disc.
    const groundDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.7, 64),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
      })
    );
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = 0.055;
    scene.add(groundDisc);

    const resizeObserver = new ResizeObserver(() => {
      if (!host || !cameraRef.current || !rendererRef.current) {
        return;
      }

      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);

      cameraRef.current.aspect = width / height;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(width, height);
    });

    resizeObserver.observe(host);

    let disposed = false;

    const animate = () => {
      if (disposed) return;
      frameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      disposed = true;
      resizeObserver.disconnect();

      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }

      controls.dispose();

      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();

          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];

          materials.forEach((material) => material.dispose());
        }
      });

      renderer.dispose();
      renderer.domElement.remove();

      azimuthRef.current = null;
      elevationRef.current = null;
      beamRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;
      cameraRef.current = null;
      sceneRef.current = null;
    };
  }, [accent, isDark]);

  // Follow the live position reported by the existing APU status API.
  useEffect(() => {
    if (azimuthRef.current) {
      azimuthRef.current.rotation.y =
        THREE.MathUtils.degToRad(azimuth);
    }

    if (elevationRef.current) {
      elevationRef.current.rotation.x =
        THREE.MathUtils.degToRad(elevation);
    }
  }, [azimuth, elevation]);

  useEffect(() => {
    if (beamRef.current) {
      beamRef.current.visible = showBeam;
    }
  }, [showBeam]);

  const setCameraView = (nextView: CameraView) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const target = new THREE.Vector3(0, 1.8, 0);
    const distance = 10;

    const positions: Record<CameraView, THREE.Vector3> = {
      iso: new THREE.Vector3(6.5, 5.2, 8),
      top: new THREE.Vector3(0, distance, 0.001),
      front: new THREE.Vector3(0, 3.3, distance),
      side: new THREE.Vector3(distance, 3.3, 0),
    };

    camera.position.copy(target).add(positions[nextView]);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    controls.target.copy(target);
    controls.update();
    setView(nextView);
  };

  const handleModelClick = (
    event: React.MouseEvent<HTMLDivElement>
  ) => {
    if (!onGoTo || !hostRef.current) return;

    const rect = hostRef.current.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;

    // Clicking the viewer selects an azimuth target.
    // Dragging to orbit is handled by OrbitControls.
    if (Math.hypot(x, y) < 12) return;

    const angle = THREE.MathUtils.radToDeg(
      Math.atan2(x, -y)
    );

    const normalized = THREE.MathUtils.euclideanModulo(
      angle + 180,
      360
    ) - 180;

    setSelectedAngle(normalized);
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "min(430px, 58vw)",
        minHeight: 270,
        overflow: "hidden",
        borderRadius: 12,
        border: `1px solid ${
          isDark
            ? "rgba(0,229,255,.24)"
            : "rgba(0,135,175,.22)"
        }`,
        background: isDark
          ? "radial-gradient(ellipse at 50% 35%, #172c43 0%, #081321 72%)"
          : "radial-gradient(ellipse at 50% 35%, #f5faff 0%, #dfe9f2 100%)",
      }}
    >
      <div
        ref={hostRef}
        onDoubleClick={() => setCameraView("iso")}
        onClick={handleModelClick}
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
        }}
      />

      {webglError && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            padding: 20,
            color: isDark ? "#dceaff" : "#253b50",
            textAlign: "center",
          }}
        >
          WebGL is unavailable in this browser. Your APU controls
          remain available.
        </div>
      )}

      <div
        style={{
          position: "absolute",
          top: 10,
          left: 10,
          pointerEvents: "none",
          color: isDark ? "#dceaff" : "#253b50",
          fontSize: 10,
          fontWeight: 800,
          letterSpacing: 1,
        }}
      >
        APU POSITIONER · 3D VIEW
      </div>

      <div
        style={{
          position: "absolute",
          top: 30,
          left: 10,
          pointerEvents: "none",
          color: accent,
          fontFamily: "monospace",
          fontSize: 11,
        }}
      >
        AZ {azimuth.toFixed(1)}° · EL {elevation.toFixed(1)}°
      </div>

      <div
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "flex-end",
          gap: 4,
        }}
      >
        {(["iso", "top", "front", "side"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setCameraView(item)}
            style={{
              padding: "5px 8px",
              borderRadius: 6,
              border: `1px solid ${
                view === item ? accent : "rgba(128,150,170,.35)"
              }`,
              background:
                view === item ? accent : isDark
                  ? "rgba(8,20,35,.8)"
                  : "rgba(255,255,255,.85)",
              color: view === item ? "#071522" : isDark ? "#dceaff" : "#253b50",
              fontSize: 9,
              fontWeight: 800,
              cursor: "pointer",
              textTransform: "uppercase",
            }}
          >
            {item === "iso" ? "3D" : item}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setShowBeam((current) => !current)}
          style={{
            padding: "5px 8px",
            borderRadius: 6,
            border: `1px solid ${accent}`,
            background: showBeam ? accent : "transparent",
            color: showBeam ? "#071522" : isDark ? "#dceaff" : "#253b50",
            fontSize: 9,
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          BEAM {showBeam ? "ON" : "OFF"}
        </button>
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 10,
          left: 10,
          right: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          color: isDark ? "#9cb2c9" : "#536b80",
          fontSize: 10,
          pointerEvents: "none",
        }}
      >
        <span>Drag to orbit · Scroll to zoom · Double-click to reset</span>
        {onGoTo && (
          <button
            type="button"
            onClick={() => onGoTo(selectedAngle)}
            style={{
              pointerEvents: "auto",
              padding: "6px 10px",
              border: `1px solid ${accent}`,
              borderRadius: 7,
              background: accent,
              color: "#071522",
              fontSize: 10,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            GO TO {selectedAngle.toFixed(1)}°
          </button>
        )}
      </div>
    </div>
  );
}
