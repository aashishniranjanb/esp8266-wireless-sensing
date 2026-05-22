"use client";

import { useRef, useEffect, useCallback, useMemo, useState } from "react";
import { normalizeRSSI, type SpatialMetrics } from "@/lib/signalProcessor";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface RFVisualizerProps {
  rssi: number;
  csiVariance?: number;
  metrics: SpatialMetrics;
  demoMode?: number;
}

// ── Shader: Floor wave displacement ─────────────────────────────────
const floorVertexShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uMovement;
  uniform vec2  uOrigin;
  uniform vec2  uHumanPos;
  varying vec2  vUv;
  varying float vElevation;
  varying float vDistToHuman;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float d = distance(pos.xz, uOrigin);
    float dH = distance(pos.xz, uHumanPos);
    vDistToHuman = dH;

    // Concentric ripples from transmitter
    float wave1 = sin(d * 4.0 - uTime * 2.5) * 0.12 * uIntensity;
    float wave2 = sin(d * 6.5 - uTime * 3.8) * 0.06 * uIntensity;
    float wave3 = sin(d * 2.0 + uTime * 1.2) * 0.04 * uIntensity;

    // Human body disturbance — waves scatter near the detected presence
    float humanDisturb = sin(dH * 8.0 - uTime * 4.0) * 0.08 * uMovement;
    float humanFalloff = 1.0 / (1.0 + dH * 0.8);
    humanDisturb *= humanFalloff;

    // Falloff from transmitter
    float falloff = 1.0 / (1.0 + d * 0.35);

    float elevation = (wave1 + wave2 + wave3) * falloff + humanDisturb;
    pos.y += elevation;
    vElevation = elevation;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const floorFragmentShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uMovement;
  uniform float uPresence;
  uniform vec2  uOrigin;
  uniform vec2  uHumanPos;
  varying vec2  vUv;
  varying float vElevation;
  varying float vDistToHuman;

  void main() {
    // Grid lines
    float gridX = abs(fract(vUv.x * 32.0 - 0.5) - 0.5);
    float gridZ = abs(fract(vUv.y * 32.0 - 0.5) - 0.5);
    float grid  = 1.0 - min(min(gridX, gridZ) * 20.0, 1.0);

    // Base color
    vec3 baseColor = vec3(0.02, 0.015, 0.05);

    // Grid glow
    vec3 gridColor = vec3(0.50, 0.20, 0.85) * grid * (0.25 + uIntensity * 0.45);

    // Elevation glow
    float glow = abs(vElevation) * 8.0 * uIntensity;
    vec3 waveGlow = vec3(0.70, 0.30, 1.0) * glow * 1.5;

    // Transmitter ripple rings
    float d = distance(vUv, vec2(0.5) + (uOrigin / 16.0));
    float ripple = sin(d * 80.0 - uTime * 3.0) * 0.5 + 0.5;
    ripple = pow(ripple, 8.0) * uIntensity * 0.35;
    float rippleFalloff = 1.0 / (1.0 + d * 12.0);
    vec3 rippleColor = vec3(0.85, 0.40, 1.0) * ripple * rippleFalloff * 2.0;

    // Human detection zone — warm glow near detected presence
    float humanGlow = exp(-vDistToHuman * 1.5) * uPresence;
    vec3 humanColor = mix(
      vec3(0.80, 0.30, 1.0),
      vec3(1.0, 0.4, 0.6),
      uMovement
    ) * humanGlow * 1.2;

    // Radar sweep overlay
    float angle = atan(vUv.y - 0.5, vUv.x - 0.5);
    float sweep = fract(uTime * 0.15);
    float sweepAngle = sweep * 6.28318;
    float angleDiff = mod(angle - sweepAngle + 6.28318, 6.28318);
    float sweepGlow = smoothstep(0.5, 0.0, angleDiff) * 0.15 * uPresence;
    vec3 sweepColor = vec3(0.7, 0.3, 1.0) * sweepGlow * 2.0;

    vec3 color = baseColor + gridColor + waveGlow + rippleColor + humanColor + sweepColor;
    float alpha = 0.88 + grid * 0.12;

    gl_FragColor = vec4(color, alpha);
  }
`;

// ── Shader: Wall panels ─────────────────────────────────────────────
const wallVertexShader = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const wallFragmentShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPresence;
  varying vec2  vUv;
  varying vec3  vWorldPos;

  void main() {
    // Vertical scanlines
    float scanline = abs(fract(vUv.y * 60.0 - uTime * 0.08) - 0.5);
    scanline = 1.0 - min(scanline * 30.0, 1.0);

    // Horizontal grid
    float hGrid = abs(fract(vUv.x * 40.0) - 0.5);
    hGrid = 1.0 - min(hGrid * 40.0, 1.0);

    float grid = max(scanline * 0.3, hGrid * 0.15);

    vec3 base = vec3(0.012, 0.012, 0.03);
    vec3 gridCol = vec3(0.38, 0.18, 0.60) * grid * (0.25 + uIntensity * 0.32);

    // Wall presence reflection — subtle glow on walls when human detected
    float presenceReflect = uPresence * 0.08 * (0.5 + sin(uTime * 2.0 + vUv.x * 10.0) * 0.5);
    vec3 presenceColor = vec3(0.8, 0.3, 1.0) * presenceReflect;

    float vFade = smoothstep(0.0, 0.5, vUv.y);
    vec3 color = base + gridCol + presenceColor;
    float alpha = 0.55 * (0.3 + vFade * 0.7);

    gl_FragColor = vec4(color, alpha);
  }
`;

// ── Human wireframe body builder ────────────────────────────────────
function createHumanFigure(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xc4b5fd,
    transparent: true,
    opacity: 0,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const solidMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), mat.clone());
  head.position.y = 1.65;
  group.add(head);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.1, 6), mat.clone());
  neck.position.y = 1.5;
  group.add(neck);

  // Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.55, 8), mat.clone());
  torso.position.y = 1.18;
  group.add(torso);

  // Hips
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.15, 8), mat.clone());
  hips.position.y = 0.85;
  group.add(hips);

  // Left upper leg
  const lUpperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.4, 6), mat.clone());
  lUpperLeg.position.set(-0.1, 0.58, 0);
  group.add(lUpperLeg);

  // Right upper leg
  const rUpperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.4, 6), mat.clone());
  rUpperLeg.position.set(0.1, 0.58, 0);
  group.add(rUpperLeg);

  // Left lower leg
  const lLowerLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.4, 6), mat.clone());
  lLowerLeg.position.set(-0.1, 0.2, 0);
  group.add(lLowerLeg);

  // Right lower leg
  const rLowerLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.4, 6), mat.clone());
  rLowerLeg.position.set(0.1, 0.2, 0);
  group.add(rLowerLeg);

  // Left upper arm
  const lUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.35, 6), mat.clone());
  lUpperArm.position.set(-0.25, 1.25, 0);
  lUpperArm.rotation.z = 0.15;
  group.add(lUpperArm);

  // Right upper arm
  const rUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.35, 6), mat.clone());
  rUpperArm.position.set(0.25, 1.25, 0);
  rUpperArm.rotation.z = -0.15;
  group.add(rUpperArm);

  // Left forearm
  const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.3, 6), mat.clone());
  lForearm.position.set(-0.28, 0.95, 0);
  lForearm.rotation.z = 0.1;
  group.add(lForearm);

  // Right forearm
  const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.3, 6), mat.clone());
  rForearm.position.set(0.28, 0.95, 0);
  rForearm.rotation.z = -0.1;
  group.add(rForearm);

  // Body aura glow
  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 16, 16),
    solidMat.clone()
  );
  aura.position.y = 1.0;
  aura.scale.set(1, 1.8, 1);
  group.add(aura);

  return group;
}

export default function RFVisualizer({ rssi, csiVariance = 0, metrics, demoMode = 0 }: RFVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const frameRef = useRef<number>(0);
  const rssiRef = useRef(rssi);
  const csiVarianceRef = useRef(csiVariance);
  const metricsRef = useRef(metrics);

  // Scene elements
  const floorMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const wallMatsRef = useRef<THREE.ShaderMaterial[]>([]);
  const sensorNodeRef = useRef<THREE.Group | null>(null);
  const phoneRef = useRef<THREE.Group | null>(null);
  const ripplesRef = useRef<THREE.Mesh[]>([]);
  const beamRef = useRef<THREE.Mesh | null>(null);
  const particlesRef = useRef<THREE.Points | null>(null);
  const dustRef = useRef<THREE.Points | null>(null);
  const humanRef = useRef<THREE.Group | null>(null);
  const human2Ref = useRef<THREE.Group | null>(null);
  const radarSweepRef = useRef<THREE.Mesh | null>(null);
  const detectionRingsRef = useRef<THREE.Mesh[]>([]);
  const breathRingRef = useRef<THREE.Mesh | null>(null);
  const ceilingEdgesRef = useRef<THREE.LineSegments | null>(null);

  rssiRef.current = rssi;
  csiVarianceRef.current = csiVariance;
  metricsRef.current = metrics;

  // ── Build the 3D Room Scene ───────────────────────────────────────
  const init = useCallback(() => {
    if (!containerRef.current) return;
    const w = containerRef.current.clientWidth;
    const h = containerRef.current.clientHeight;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x03030a, 0.04);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 120);
    camera.position.set(5.5, 5.2, 8.5);
    camera.lookAt(0, 0.3, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x03030a, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.05; // Don't go below floor
    controlsRef.current = controls;

    // ── Lighting ──────────────────────────────────────────────────
    scene.add(new THREE.AmbientLight(0x1a1030, 0.4));
    const dirLight = new THREE.DirectionalLight(0x6d28d9, 0.3);
    dirLight.position.set(3, 8, 4);
    scene.add(dirLight);
    const pl1 = new THREE.PointLight(0x8b5cf6, 0.5, 20);
    pl1.position.set(-2, 3, -1);
    scene.add(pl1);
    const pl2 = new THREE.PointLight(0x6d28d9, 0.3, 15);
    pl2.position.set(3, 2, 3);
    scene.add(pl2);

    // ── Floor ────────────────────────────────────────────────────
    const floorGeo = new THREE.PlaneGeometry(16, 16, 220, 220);
    const floorMat = new THREE.ShaderMaterial({
      vertexShader: floorVertexShader,
      fragmentShader: floorFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.5 },
        uMovement: { value: 0 },
        uPresence: { value: 0 },
        uOrigin: { value: new THREE.Vector2(-2, 1) },
        uHumanPos: { value: new THREE.Vector2(0, 1) },
      },
      transparent: true,
      side: THREE.DoubleSide,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    floorMatRef.current = floorMat;

    // ── Walls ────────────────────────────────────────────────────
    const wallHeight = 5.5;
    const wallWidth = 16;
    const wallMats: THREE.ShaderMaterial[] = [];
    const createWall = (px: number, py: number, pz: number, ry: number) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: wallVertexShader,
        fragmentShader: wallFragmentShader,
        uniforms: { uTime: { value: 0 }, uIntensity: { value: 0.5 }, uPresence: { value: 0 } },
        transparent: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wallWidth, wallHeight), mat);
      mesh.position.set(px, py, pz);
      mesh.rotation.y = ry;
      scene.add(mesh);
      wallMats.push(mat);
    };
    createWall(0, wallHeight / 2, -8, 0);
    createWall(-8, wallHeight / 2, 0, Math.PI / 2);
    createWall(8, wallHeight / 2, 0, -Math.PI / 2);
    wallMatsRef.current = wallMats;

    // ── Ceiling edge lines ───────────────────────────────────────
    const ceilY = wallHeight;
    const ceilPts = [
      -8, ceilY, -8,   8, ceilY, -8,
       8, ceilY, -8,   8, ceilY,  8,
      -8, ceilY, -8,  -8, ceilY,  8,
    ];
    const ceilGeo = new THREE.BufferGeometry();
    ceilGeo.setAttribute("position", new THREE.Float32BufferAttribute(ceilPts, 3));
    const ceilLines = new THREE.LineSegments(
      ceilGeo,
      new THREE.LineBasicMaterial({ color: 0x2d1b69, transparent: true, opacity: 0.25 })
    );
    scene.add(ceilLines);
    ceilingEdgesRef.current = ceilLines;

    // ── Sensor Node (ESP device) ─────────────────────────────────
    const sensorGroup = new THREE.Group();
    sensorGroup.position.set(3.5, 1.2, 2);
    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.12, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x0a3d20, roughness: 0.6, metalness: 0.3 })
    );
    sensorGroup.add(pcb);
    const chip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.06, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.6 })
    );
    chip.position.set(0.05, 0.09, 0);
    sensorGroup.add(chip);
    const antenna = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.2, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xc0c0c0, metalness: 0.8, roughness: 0.2 })
    );
    antenna.position.set(0.28, 0.16, 0);
    sensorGroup.add(antenna);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x8b5cf6 })
    );
    led.position.set(-0.15, 0.08, 0.12);
    sensorGroup.add(led);
    const sGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    sensorGroup.add(sGlow);
    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 1.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x1a1a2e, roughness: 0.8 })
    );
    stand.position.set(0, -0.66, 0);
    sensorGroup.add(stand);
    scene.add(sensorGroup);
    sensorNodeRef.current = sensorGroup;

    // ── Phone / Router Transmitter ───────────────────────────────
    const phoneGroup = new THREE.Group();
    phoneGroup.position.set(-3, 1.0, 1.5);
    const phoneBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.45, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0a0a18, roughness: 0.3, metalness: 0.7 })
    );
    phoneGroup.add(phoneBody);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.38),
      new THREE.MeshBasicMaterial({ color: 0x2d1f6e, transparent: true, opacity: 0.8 })
    );
    screen.position.z = 0.016;
    phoneGroup.add(screen);
    const pGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    phoneGroup.add(pGlow);
    scene.add(phoneGroup);
    phoneRef.current = phoneGroup;

    // ── Human Detection Figure ───────────────────────────────────
    const human = createHumanFigure();
    human.position.set(0, 0, 1.5);
    scene.add(human);
    humanRef.current = human;

    // ── Second Human Figure (for 2-person demo mode) ─────────────
    const human2 = createHumanFigure();
    human2.position.set(-2, 0, -1.5);
    human2.rotation.y = Math.PI / 4;
    scene.add(human2);
    human2Ref.current = human2;

    // ── Detection Zone Rings (floor) ─────────────────────────────
    const detRings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.0 + i * 0.8, 1.05 + i * 0.8, 64),
        new THREE.MeshBasicMaterial({
          color: 0x7c3aed, transparent: true, opacity: 0,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.01, 1.5);
      scene.add(ring);
      detRings.push(ring);
    }
    detectionRingsRef.current = detRings;

    // ── Breathing Ring ───────────────────────────────────────────
    const breathRing = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.38, 48),
      new THREE.MeshBasicMaterial({
        color: 0xa78bfa, transparent: true, opacity: 0,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    breathRing.rotation.x = -Math.PI / 2;
    breathRing.position.set(0, 0.02, 1.5);
    scene.add(breathRing);
    breathRingRef.current = breathRing;

    // ── Radar Sweep Plane ────────────────────────────────────────
    const sweepGeo = new THREE.CircleGeometry(7, 64, 0, 0.35);
    const sweepMat = new THREE.MeshBasicMaterial({
      color: 0x6d28d9, transparent: true, opacity: 0.06,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const sweepMesh = new THREE.Mesh(sweepGeo, sweepMat);
    sweepMesh.rotation.x = -Math.PI / 2;
    sweepMesh.position.set(0, 0.03, 1.5);
    scene.add(sweepMesh);
    radarSweepRef.current = sweepMesh;

    // ── Signal Propagation Ripple Rings ──────────────────────────
    const ripples: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.3, 0.35, 64),
        new THREE.MeshBasicMaterial({
          color: 0x7c3aed, transparent: true, opacity: 0,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(-3, 0.02, 1.5);
      ring.visible = false;
      scene.add(ring);
      ripples.push(ring);
    }
    ripplesRef.current = ripples;

    // ── Signal Beam ──────────────────────────────────────────────
    const beamGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 8);
    beamGeo.rotateZ(Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
      color: 0x8b5cf6, transparent: true, opacity: 0.15,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    scene.add(beam);
    beamRef.current = beam;
    const mid = new THREE.Vector3((-3 + 3.5) / 2, (1.0 + 1.2) / 2, (1.5 + 2) / 2);
    beam.position.copy(mid);
    const dir = new THREE.Vector3(3.5 - -3, 1.2 - 1.0, 2 - 1.5);
    beam.scale.set(dir.length(), 1, 1);
    beam.lookAt(new THREE.Vector3(3.5, 1.2, 2));

    // ── Atmospheric Dust ─────────────────────────────────────────
    const dustCount = 600;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 16;
      dustPos[i * 3 + 1] = Math.random() * 5.5;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0x9d7be6, size: 0.02, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    scene.add(dust);
    dustRef.current = dust;

    // ── Signal Field Particles ───────────────────────────────────
    const pCount = 400;
    const pPositions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const t = Math.random();
      pPositions[i * 3] = -3 + t * 6.5 + (Math.random() - 0.5) * 2;
      pPositions[i * 3 + 1] = 0.5 + Math.random() * 2.5;
      pPositions[i * 3 + 2] = 1.5 + (Math.random() - 0.5) * 3;
    }
    const pGeo2 = new THREE.BufferGeometry();
    pGeo2.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const particles = new THREE.Points(pGeo2, new THREE.PointsMaterial({
      color: 0x8b5cf6, size: 0.035, transparent: true, opacity: 0.1,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    scene.add(particles);
    particlesRef.current = particles;
  }, []);

  // ── Animation Loop ────────────────────────────────────────────────
  const animate = useCallback(() => {
    frameRef.current = requestAnimationFrame(animate);
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const renderer = rendererRef.current;
    if (!scene || !camera || !renderer) return;

    const t = performance.now() * 0.001;
    const m = metricsRef.current;
    const intensity = csiVarianceRef.current > 0
      ? Math.min(csiVarianceRef.current / 1000, 1.5)
      : normalizeRSSI(rssiRef.current);

    const presenceVal = m.presence !== "absent" ? m.presenceConfidence : 0;
    const movementVal = m.movementIndex;

    // ── Floor wave update ─────────────────────────────────────────
    if (floorMatRef.current) {
      const u = floorMatRef.current.uniforms;
      u.uTime.value = t;
      u.uIntensity.value = 0.15 + intensity * 0.85;
      u.uMovement.value = movementVal;
      u.uPresence.value = presenceVal;
    }

    // ── Wall update ───────────────────────────────────────────────
    wallMatsRef.current.forEach((mat) => {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = 0.1 + intensity * 0.6;
      mat.uniforms.uPresence.value = presenceVal;
    });

    // ── Human figure ──────────────────────────────────────────────
    if (humanRef.current) {
      const targetOpacity = m.presence === "absent" ? 0 : (m.presence === "moving" ? 0.95 : 0.75);
      humanRef.current.children.forEach((child) => {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity += (targetOpacity - mat.opacity) * 0.08;
      });

      // Subtle sway when moving
      if (m.presence === "moving") {
        humanRef.current.rotation.y = Math.sin(t * 1.5) * 0.12;
        humanRef.current.position.x = Math.sin(t * 0.7) * 0.3;
      } else {
        humanRef.current.rotation.y *= 0.97;
        humanRef.current.position.x *= 0.97;
      }

      // Breathing effect when still
      if (m.presence === "still" && m.breathingRate > 0) {
        const breathCycle = Math.sin(t * (m.breathingRate / 60) * Math.PI * 2);
        const torso = humanRef.current.children[2] as THREE.Mesh;
        if (torso) {
          torso.scale.x = 1 + breathCycle * 0.04 * m.breathingAmplitude;
          torso.scale.z = 1 + breathCycle * 0.06 * m.breathingAmplitude;
        }
      }
    }

    // ── Second Human figure (Demo Mode 2) ─────────────────────────
    if (human2Ref.current) {
      const targetOpacity2 = demoMode === 2 ? 0.8 : 0;
      human2Ref.current.children.forEach((child) => {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity += (targetOpacity2 - mat.opacity) * 0.08;
      });
      if (demoMode === 2) {
        // Person 2 stays perfectly still and breathes
        human2Ref.current.rotation.y = Math.PI / 4;
        human2Ref.current.position.x = -2;
        
        // Simulate breathing
        const breathCycle2 = Math.sin(t * (16 / 60) * Math.PI * 2); // 16 bpm
        const torso2 = human2Ref.current.children[2] as THREE.Mesh;
        if (torso2) {
          torso2.scale.x = 1 + breathCycle2 * 0.04;
          torso2.scale.z = 1 + breathCycle2 * 0.06;
        }
      }
    }

    // ── Radar sweep rotation ──────────────────────────────────────
    if (radarSweepRef.current) {
      radarSweepRef.current.rotation.z = t * 0.8;
      (radarSweepRef.current.material as THREE.MeshBasicMaterial).opacity = 0.08 + presenceVal * 0.15;
    }

    // ── Detection zone rings ──────────────────────────────────────
    detectionRingsRef.current.forEach((ring, i) => {
      const pulse = Math.sin(t * 1.5 - i * 0.8) * 0.5 + 0.5;
      (ring.material as THREE.MeshBasicMaterial).opacity = presenceVal * 0.35 * pulse;
      const sc = 1 + Math.sin(t * 1.2 + i) * 0.08 * presenceVal;
      ring.scale.set(sc, sc, 1);
    });

    // ── Breathing ring ────────────────────────────────────────────
    if (breathRingRef.current) {
      if (m.breathingRate > 0 && m.presence === "still") {
        const breathPhase = Math.sin(t * (m.breathingRate / 60) * Math.PI * 2);
        const scale = 1.0 + breathPhase * 0.3 * m.breathingAmplitude;
        breathRingRef.current.scale.set(scale, scale, 1);
        (breathRingRef.current.material as THREE.MeshBasicMaterial).opacity =
          0.35 * m.breathingAmplitude * (0.5 + breathPhase * 0.5);
      } else {
        (breathRingRef.current.material as THREE.MeshBasicMaterial).opacity *= 0.95;
      }
    }

    // ── Sensor node ───────────────────────────────────────────────
    if (sensorNodeRef.current) {
      sensorNodeRef.current.position.y = 1.2 + Math.sin(t * 1.5) * 0.06;
      const sLed = sensorNodeRef.current.children[3] as THREE.Mesh;
      if (sLed) {
        (sLed.material as THREE.MeshBasicMaterial).opacity =
          0.4 + Math.sin(t * 8) * 0.3 * intensity + intensity * 0.3;
      }
      const sGlow = sensorNodeRef.current.children[4] as THREE.Mesh;
      if (sGlow) {
        sGlow.scale.setScalar(0.8 + intensity * 0.6 + Math.sin(t * 2) * 0.1);
        (sGlow.material as THREE.MeshBasicMaterial).opacity = 0.03 + intensity * 0.08;
      }
    }

    // ── Phone ─────────────────────────────────────────────────────
    if (phoneRef.current) {
      phoneRef.current.position.y = 1.0 + Math.sin(t * 1.2 + 1) * 0.04;
      phoneRef.current.rotation.y = Math.sin(t * 0.3) * 0.1;
      const phGlow = phoneRef.current.children[2] as THREE.Mesh;
      if (phGlow) {
        phGlow.scale.setScalar(0.8 + Math.sin(t * 3) * 0.2 * intensity);
        (phGlow.material as THREE.MeshBasicMaterial).opacity = 0.03 + intensity * 0.06;
      }
    }

    // ── Ripple rings ──────────────────────────────────────────────
    ripplesRef.current.forEach((ring, i) => {
      const phase = (t * 0.8 + i * 1.1) % 4.0;
      if (phase < 3.2) {
        ring.visible = true;
        const progress = phase / 3.2;
        ring.scale.set(0.5 + progress * 6, 0.5 + progress * 6, 1);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.6 * intensity;
        ring.position.x = -3 + progress * 3.25;
        ring.position.z = 1.5 + progress * 0.25;
      } else {
        ring.visible = false;
      }
    });

    // ── Beam pulse ────────────────────────────────────────────────
    if (beamRef.current) {
      const pulse = 0.15 + Math.sin(t * 5) * 0.1 * intensity;
      (beamRef.current.material as THREE.MeshBasicMaterial).opacity = pulse * 1.5 + intensity * 0.3;
      const bs = 0.8 + Math.sin(t * 3) * 0.3 * intensity;
      beamRef.current.scale.y = bs;
      beamRef.current.scale.z = bs;
    }

    // ── Dust drift ────────────────────────────────────────────────
    if (dustRef.current) {
      dustRef.current.rotation.y = t * 0.008;
      const dPos = dustRef.current.geometry.attributes.position;
      const dArr = dPos.array as Float32Array;
      for (let i = 0; i < dArr.length; i += 3) {
        dArr[i + 1] += 0.001;
        if (dArr[i + 1] > 5.5) dArr[i + 1] = 0;
      }
      dPos.needsUpdate = true;
      (dustRef.current.material as THREE.PointsMaterial).opacity = 0.15 + intensity * 0.25 + movementVal * 0.15;
    }

    // ── Signal field particles ────────────────────────────────────
    if (particlesRef.current) {
      const positions = particlesRef.current.geometry.attributes.position;
      const arr = positions.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += 0.005 * intensity;
        if (arr[i] > 5) arr[i] = -4;
        arr[i + 1] += Math.sin(t * 2 + i) * 0.002;
        // Scatter near human position when presence detected
        if (m.presence !== "absent") {
          const dx = arr[i] - 0;
          const dz = arr[i + 2] - 1.5;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist < 1.5) {
            arr[i] += (dx / (dist + 0.1)) * 0.008 * movementVal;
            arr[i + 2] += (dz / (dist + 0.1)) * 0.008 * movementVal;
          }
        }
      }
      positions.needsUpdate = true;
      (particlesRef.current.material as THREE.PointsMaterial).opacity = 0.15 + intensity * 0.35;
    }

    if (controlsRef.current) {
      controlsRef.current.update();
    }

    renderer.render(scene, camera);
  }, []);

  // ── Lifecycle ─────────────────────────────────────────────────────
  useEffect(() => {
    init();
    animate();
    const handleResize = () => {
      if (!containerRef.current || !cameraRef.current || !rendererRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(frameRef.current);
      if (controlsRef.current) controlsRef.current.dispose();
      if (rendererRef.current && containerRef.current) {
        // eslint-disable-next-line react-hooks/exhaustive-deps
        containerRef.current.removeChild(rendererRef.current.domElement);
        rendererRef.current.dispose();
      }
    };
  }, [init, animate]);

  // ── Presence label ────────────────────────────────────────────────
  const presenceLabel = useMemo(() => {
    if (metrics.presence === "moving") return "MOVING";
    if (metrics.presence === "still") return "PRESENT · STILL";
    return "ABSENT";
  }, [metrics.presence]);

  const presenceColor = useMemo(() => {
    if (metrics.presence === "moving") return "#a855f7";
    if (metrics.presence === "still") return "#7c3aed";
    return "#334155";
  }, [metrics.presence]);

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  return (
    <div ref={wrapperRef} className={`glass-card relative overflow-hidden ${isFullscreen ? 'fixed inset-0 z-50 rounded-none bg-[#03030a]' : 'h-[370px]'}`}>
      <div ref={containerRef} className="w-full h-full" />
      {/* ── Top-left Title ──────────────────────────────────────── */}
      <div className="absolute top-4 left-5 z-10 flex items-center gap-2 pointer-events-none">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          Spatial Awareness · Room View
        </h3>
        <span className="text-[9px] font-mono text-purple-500/60 tracking-wider">LIVE</span>
      </div>

      {/* ── HUD Overlay: Detection Parameters ──────────────────── */}
      <div className="absolute top-4 right-5 z-10 space-y-1.5 pointer-events-none">
        {/* Presence State */}
        <div className="flex items-center gap-1.5">
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: presenceColor,
              boxShadow: metrics.presence !== "absent" ? `0 0 6px ${presenceColor}80` : "none",
            }}
          />
          <span className="text-xs font-semibold tracking-wider text-slate-200">
            {presenceLabel}
          </span>
        </div>
      </div>

      {/* ── Fullscreen Toggle ────────────────────────────────────── */}
      <button
        onClick={toggleFullscreen}
        className="absolute bottom-4 right-5 z-10 p-2 rounded-md bg-slate-800/50 hover:bg-slate-700/60 border border-slate-700/50 text-slate-300 transition-colors"
        title="Toggle Fullscreen"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {isFullscreen ? (
            <>
              <polyline points="8 3 8 8 3 8"></polyline>
              <polyline points="16 3 16 8 21 8"></polyline>
              <polyline points="8 21 8 16 3 16"></polyline>
              <polyline points="16 21 16 16 21 16"></polyline>
            </>
          ) : (
            <>
              <polyline points="15 3 21 3 21 9"></polyline>
              <polyline points="9 21 3 21 3 15"></polyline>
              <line x1="21" y1="3" x2="14" y2="10"></line>
              <line x1="3" y1="21" x2="10" y2="14"></line>
            </>
          )}
        </svg>
      </button>

      {/* ── Detection Parameters ────────────────────────────────── */}
      <div className="absolute top-12 right-5 z-10 space-y-1.5 pointer-events-none">
        {/* Confidence */}
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-mono text-slate-600 w-16">Confidence</span>
          <div className="w-16 h-1 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${metrics.presenceConfidence * 100}%`,
                backgroundColor: presenceColor,
              }}
            />
          </div>
          <span className="text-[9px] font-mono text-slate-500 w-8 text-right">
            {Math.round(metrics.presenceConfidence * 100)}%
          </span>
        </div>
        {/* Movement */}
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-mono text-slate-600 w-16">Movement</span>
          <div className="w-16 h-1 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${metrics.movementIndex * 100}%`,
                background: `linear-gradient(90deg, #6d28d9, #a855f7)`,
              }}
            />
          </div>
          <span className="text-[9px] font-mono text-slate-500 w-8 text-right">
            {Math.round(metrics.movementIndex * 100)}%
          </span>
        </div>
        {/* Stability */}
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-mono text-slate-600 w-16">Stability</span>
          <div className="w-16 h-1 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${metrics.signalStability * 100}%`,
                backgroundColor: "#4c1d95",
              }}
            />
          </div>
          <span className="text-[9px] font-mono text-slate-500 w-8 text-right">
            {Math.round(metrics.signalStability * 100)}%
          </span>
        </div>
        {/* Breathing (only when detected) */}
        {metrics.breathingRate > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-purple-400/80 w-16">Breathing</span>
            <span className="text-[10px] font-mono text-purple-300">
              ~{metrics.breathingRate} bpm
            </span>
          </div>
        )}
      </div>

      {/* ── Bottom Legend ───────────────────────────────────────── */}
      <div className="absolute bottom-4 left-5 z-10 flex items-center gap-4 text-[9px] font-mono text-slate-600">
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-600 opacity-60" />
          Sensor
        </span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-400 opacity-60" />
          Transmitter
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-1.5 rounded-sm opacity-40" style={{ background: "linear-gradient(90deg, #7c3aed, transparent)" }} />
          RF Field
        </span>
        {metrics.presence !== "absent" && (
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-300 opacity-80 animate-pulse" />
            Human Detected
          </span>
        )}
      </div>

      {/* Bottom right signal metrics */}
      <div className="absolute bottom-4 right-[100px] z-10 text-right space-y-0.5 pointer-events-none">
        <div className="text-[9px] font-mono text-slate-600">
          RSSI <span className="text-slate-400">{rssi} dBm</span>
        </div>
        <div className="text-[9px] font-mono text-slate-600">
          Proximity <span className="text-slate-400">{Math.round(metrics.proximityEstimate * 100)}%</span>
        </div>
        {csiVariance > 0 && (
          <div className="text-[9px] font-mono text-purple-500/80">
            CSI Var <span className="text-purple-400">{csiVariance}</span>
          </div>
        )}
      </div>
    </div>
  );
}
