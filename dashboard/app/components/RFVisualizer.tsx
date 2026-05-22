"use client";

import { useRef, useEffect, useCallback } from "react";
import { normalizeRSSI } from "@/lib/signalProcessor";
import * as THREE from "three";

interface RFVisualizerProps {
  rssi: number;
}

// ── Shader: Floor wave displacement ─────────────────────────────────
const floorVertexShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec2  uOrigin;      // ripple source in XZ plane
  varying vec2  vUv;
  varying float vElevation;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Distance from ripple origin
    float d = distance(pos.xz, uOrigin);

    // Concentric wave rings emanating from the source
    float wave1 = sin(d * 4.0 - uTime * 2.5) * 0.12 * uIntensity;
    float wave2 = sin(d * 6.5 - uTime * 3.8) * 0.06 * uIntensity;
    float wave3 = sin(d * 2.0 + uTime * 1.2) * 0.04 * uIntensity;

    // Falloff — waves weaken with distance
    float falloff = 1.0 / (1.0 + d * 0.35);

    float elevation = (wave1 + wave2 + wave3) * falloff;
    pos.y += elevation;
    vElevation = elevation;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const floorFragmentShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec2  uOrigin;
  varying vec2  vUv;
  varying float vElevation;

  void main() {
    // Grid lines
    float gridX = abs(fract(vUv.x * 32.0 - 0.5) - 0.5);
    float gridZ = abs(fract(vUv.y * 32.0 - 0.5) - 0.5);
    float grid  = 1.0 - min(min(gridX, gridZ) * 20.0, 1.0);

    // Base color: deep matte indigo
    vec3 baseColor = vec3(0.025, 0.02, 0.06);

    // Grid glow: subtle purple
    vec3 gridColor = vec3(0.30, 0.12, 0.65) * grid * (0.15 + uIntensity * 0.35);

    // Elevation glow — peaks glow brighter violet
    float glow = abs(vElevation) * 8.0 * uIntensity;
    vec3 waveGlow = vec3(0.45, 0.18, 0.95) * glow;

    // Ripple rings visible on the surface
    float d = distance(vUv, vec2(0.5) + (uOrigin / 16.0));
    float ripple = sin(d * 80.0 - uTime * 3.0) * 0.5 + 0.5;
    ripple = pow(ripple, 8.0) * uIntensity * 0.3;
    float rippleFalloff = 1.0 / (1.0 + d * 12.0);
    vec3 rippleColor = vec3(0.55, 0.30, 1.0) * ripple * rippleFalloff;

    vec3 color = baseColor + gridColor + waveGlow + rippleColor;
    float alpha = 0.85 + grid * 0.15;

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

    // Base wall color — nearly black with slight blue
    vec3 base = vec3(0.015, 0.015, 0.035);

    // Grid highlight
    vec3 gridCol = vec3(0.18, 0.08, 0.40) * grid * (0.2 + uIntensity * 0.15);

    // Fade toward top — walls darker at ceiling
    float vFade = smoothstep(0.0, 0.5, vUv.y);
    vec3 color = base + gridCol;
    float alpha = 0.6 * (0.3 + vFade * 0.7);

    gl_FragColor = vec4(color, alpha);
  }
`;

export default function RFVisualizer({ rssi }: RFVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const frameRef = useRef<number>(0);
  const rssiRef = useRef(rssi);

  // Scene elements
  const floorRef = useRef<THREE.Mesh | null>(null);
  const floorMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const wallMatsRef = useRef<THREE.ShaderMaterial[]>([]);
  const sensorNodeRef = useRef<THREE.Group | null>(null);
  const phoneRef = useRef<THREE.Group | null>(null);
  const ripplesRef = useRef<THREE.Mesh[]>([]);
  const beamRef = useRef<THREE.Mesh | null>(null);
  const particlesRef = useRef<THREE.Points | null>(null);
  const dustRef = useRef<THREE.Points | null>(null);

  rssiRef.current = rssi;

  // ── Build the 3D Room Scene ───────────────────────────────────────
  const init = useCallback(() => {
    if (!containerRef.current) return;
    const w = containerRef.current.clientWidth;
    const h = containerRef.current.clientHeight;

    // Scene
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x03030a, 0.045);
    sceneRef.current = scene;

    // Camera — angled down into the room
    const camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 120);
    camera.position.set(5.5, 5.2, 8.5);
    camera.lookAt(0, 0.3, 0);
    cameraRef.current = camera;

    // Renderer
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

    // ── Ambient & Directional Lighting ────────────────────────────
    const ambient = new THREE.AmbientLight(0x1a1030, 0.4);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0x6d28d9, 0.3);
    dirLight.position.set(3, 8, 4);
    scene.add(dirLight);

    const pointLight = new THREE.PointLight(0x8b5cf6, 0.6, 20);
    pointLight.position.set(-2, 3, -1);
    scene.add(pointLight);

    // ── Floor: High-res plane with wave shaders ──────────────────
    const floorGeo = new THREE.PlaneGeometry(16, 16, 200, 200);
    const floorMat = new THREE.ShaderMaterial({
      vertexShader: floorVertexShader,
      fragmentShader: floorFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.5 },
        uOrigin: { value: new THREE.Vector2(-2, 1) },
      },
      transparent: true,
      side: THREE.DoubleSide,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    scene.add(floor);
    floorRef.current = floor;
    floorMatRef.current = floorMat;

    // ── Room Walls (3 panels — back, left, right) ────────────────
    const wallHeight = 5.5;
    const wallWidth = 16;
    const wallMats: THREE.ShaderMaterial[] = [];

    const createWall = (px: number, py: number, pz: number, ry: number) => {
      const geo = new THREE.PlaneGeometry(wallWidth, wallHeight, 1, 1);
      const mat = new THREE.ShaderMaterial({
        vertexShader: wallVertexShader,
        fragmentShader: wallFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0.5 },
        },
        transparent: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, py, pz);
      mesh.rotation.y = ry;
      scene.add(mesh);
      wallMats.push(mat);
    };

    createWall(0, wallHeight / 2, -8, 0);                  // Back wall
    createWall(-8, wallHeight / 2, 0, Math.PI / 2);        // Left wall
    createWall(8, wallHeight / 2, 0, -Math.PI / 2);        // Right wall
    wallMatsRef.current = wallMats;

    // ── Sensor Node (ESP device) — right side of room ────────────
    const sensorGroup = new THREE.Group();
    sensorGroup.position.set(3.5, 1.2, 2);

    // PCB board body
    const pcbGeo = new THREE.BoxGeometry(0.6, 0.12, 0.35);
    const pcbMat = new THREE.MeshStandardMaterial({
      color: 0x0a3d20,
      roughness: 0.6,
      metalness: 0.3,
    });
    const pcb = new THREE.Mesh(pcbGeo, pcbMat);
    sensorGroup.add(pcb);

    // Chip on PCB
    const chipGeo = new THREE.BoxGeometry(0.18, 0.06, 0.18);
    const chipMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.4,
      metalness: 0.6,
    });
    const chip = new THREE.Mesh(chipGeo, chipMat);
    chip.position.set(0.05, 0.09, 0);
    sensorGroup.add(chip);

    // Antenna trace (PCB inverted-F antenna)
    const antennaGeo = new THREE.BoxGeometry(0.03, 0.2, 0.03);
    const antennaMat = new THREE.MeshStandardMaterial({
      color: 0xc0c0c0,
      metalness: 0.8,
      roughness: 0.2,
    });
    const antenna = new THREE.Mesh(antennaGeo, antennaMat);
    antenna.position.set(0.28, 0.16, 0);
    sensorGroup.add(antenna);

    // Status LED on board
    const ledGeo = new THREE.SphereGeometry(0.03, 12, 12);
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6 });
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(-0.15, 0.08, 0.12);
    sensorGroup.add(led);

    // Glow sphere around sensor
    const sensorGlowGeo = new THREE.SphereGeometry(0.6, 24, 24);
    const sensorGlowMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    sensorGroup.add(new THREE.Mesh(sensorGlowGeo, sensorGlowMat));

    // Pedestal / stand
    const standGeo = new THREE.CylinderGeometry(0.08, 0.12, 1.2, 12);
    const standMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a2e,
      roughness: 0.8,
    });
    const stand = new THREE.Mesh(standGeo, standMat);
    stand.position.set(0, -0.66, 0);
    sensorGroup.add(stand);

    scene.add(sensorGroup);
    sensorNodeRef.current = sensorGroup;

    // ── Phone Transmitter — left side of room ────────────────────
    const phoneGroup = new THREE.Group();
    phoneGroup.position.set(-3, 1.0, 1.5);

    // Phone body
    const phoneBodyGeo = new THREE.BoxGeometry(0.22, 0.45, 0.03);
    const phoneBodyMat = new THREE.MeshStandardMaterial({
      color: 0x0a0a18,
      roughness: 0.3,
      metalness: 0.7,
    });
    const phoneBody = new THREE.Mesh(phoneBodyGeo, phoneBodyMat);
    sensorGroup.add(phoneBody);
    phoneGroup.add(phoneBody);

    // Phone screen
    const screenGeo = new THREE.PlaneGeometry(0.18, 0.38);
    const screenMat = new THREE.MeshBasicMaterial({
      color: 0x2d1f6e,
      transparent: true,
      opacity: 0.8,
    });
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.z = 0.016;
    phoneGroup.add(screen);

    // Phone signal glow
    const phoneGlowGeo = new THREE.SphereGeometry(0.5, 16, 16);
    const phoneGlowMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    phoneGroup.add(new THREE.Mesh(phoneGlowGeo, phoneGlowMat));

    scene.add(phoneGroup);
    phoneRef.current = phoneGroup;

    // ── Expanding Ripple Rings (on the floor plane) ──────────────
    const ripples: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const ringGeo = new THREE.RingGeometry(0.3, 0.35, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x7c3aed,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(-3, 0.02, 1.5); // Start at phone position
      ring.visible = false;
      scene.add(ring);
      ripples.push(ring);
    }
    ripplesRef.current = ripples;

    // ── Signal Beam (phone → sensor line) ────────────────────────
    const beamGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 8);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    scene.add(beam);
    beamRef.current = beam;

    // Position beam between phone and sensor
    const mid = new THREE.Vector3(
      (-3 + 3.5) / 2,
      (1.0 + 1.2) / 2,
      (1.5 + 2) / 2
    );
    beam.position.copy(mid);
    const dir = new THREE.Vector3(3.5 - -3, 1.2 - 1.0, 2 - 1.5);
    const len = dir.length();
    beam.scale.set(len, 1, 1);
    beam.lookAt(new THREE.Vector3(3.5, 1.2, 2));

    // ── Atmospheric Dust Particles ───────────────────────────────
    const dustCount = 500;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 16;
      dustPositions[i * 3 + 1] = Math.random() * 5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(dustPositions, 3)
    );
    const dust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: 0x9d7be6,
        size: 0.02,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(dust);
    dustRef.current = dust;

    // ── Signal Field Particles (between phone & sensor) ──────────
    const pCount = 300;
    const pPositions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const t = Math.random();
      pPositions[i * 3] = -3 + t * 6.5 + (Math.random() - 0.5) * 2;
      pPositions[i * 3 + 1] = 0.5 + Math.random() * 2.5;
      pPositions[i * 3 + 2] = 1.5 + (Math.random() - 0.5) * 3;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: 0x8b5cf6,
        size: 0.035,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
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
    const intensity = normalizeRSSI(rssiRef.current);

    // ── Floor wave update ─────────────────────────────────────────
    if (floorMatRef.current) {
      floorMatRef.current.uniforms.uTime.value = t;
      floorMatRef.current.uniforms.uIntensity.value =
        0.15 + intensity * 0.85;
    }

    // ── Wall update ───────────────────────────────────────────────
    wallMatsRef.current.forEach((mat) => {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = 0.1 + intensity * 0.6;
    });

    // ── Sensor node animation ─────────────────────────────────────
    if (sensorNodeRef.current) {
      // Subtle hovering
      sensorNodeRef.current.position.y =
        1.2 + Math.sin(t * 1.5) * 0.06;
      // LED pulse
      const led = sensorNodeRef.current.children[3] as THREE.Mesh;
      if (led) {
        (led.material as THREE.MeshBasicMaterial).opacity =
          0.4 + Math.sin(t * 8) * 0.3 * intensity + intensity * 0.3;
      }
      // Glow sphere pulse
      const glow = sensorNodeRef.current.children[4] as THREE.Mesh;
      if (glow) {
        const scale = 0.8 + intensity * 0.6 + Math.sin(t * 2) * 0.1;
        glow.scale.setScalar(scale);
        (glow.material as THREE.MeshBasicMaterial).opacity =
          0.03 + intensity * 0.08;
      }
    }

    // ── Phone animation ───────────────────────────────────────────
    if (phoneRef.current) {
      phoneRef.current.position.y = 1.0 + Math.sin(t * 1.2 + 1) * 0.04;
      phoneRef.current.rotation.y = Math.sin(t * 0.3) * 0.1;
      // Phone glow pulse
      const phoneGlow = phoneRef.current.children[2] as THREE.Mesh;
      if (phoneGlow) {
        const scale = 0.8 + Math.sin(t * 3) * 0.2 * intensity;
        phoneGlow.scale.setScalar(scale);
        (phoneGlow.material as THREE.MeshBasicMaterial).opacity =
          0.03 + intensity * 0.06;
      }
    }

    // ── Ripple ring animation ─────────────────────────────────────
    ripplesRef.current.forEach((ring, i) => {
      const phase = (t * 0.8 + i * 1.1) % 4.0; // Cycle every 4 seconds
      if (phase < 3.2) {
        ring.visible = true;
        const progress = phase / 3.2;
        const scale = 0.5 + progress * 6;
        ring.scale.set(scale, scale, 1);
        (ring.material as THREE.MeshBasicMaterial).opacity =
          (1 - progress) * 0.25 * intensity;
        // Move ripple from phone toward sensor
        ring.position.x = -3 + progress * 3.25;
        ring.position.z = 1.5 + progress * 0.25;
      } else {
        ring.visible = false;
      }
    });

    // ── Signal beam pulse ─────────────────────────────────────────
    if (beamRef.current) {
      const pulse = 0.08 + Math.sin(t * 5) * 0.06 * intensity;
      (beamRef.current.material as THREE.MeshBasicMaterial).opacity =
        pulse + intensity * 0.1;
      const beamScale = 0.8 + Math.sin(t * 3) * 0.3 * intensity;
      beamRef.current.scale.y = beamScale;
      beamRef.current.scale.z = beamScale;
    }

    // ── Dust drift ────────────────────────────────────────────────
    if (dustRef.current) {
      dustRef.current.rotation.y = t * 0.008;
      const positions = dustRef.current.geometry.attributes.position;
      const arr = positions.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += 0.001; // Slow upward drift
        if (arr[i + 1] > 5.5) arr[i + 1] = 0;
      }
      positions.needsUpdate = true;
      (dustRef.current.material as THREE.PointsMaterial).opacity =
        0.06 + intensity * 0.12;
    }

    // ── Signal field particles ────────────────────────────────────
    if (particlesRef.current) {
      const positions = particlesRef.current.geometry.attributes.position;
      const arr = positions.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        // Drift toward sensor
        arr[i] += 0.005 * intensity;
        if (arr[i] > 5) arr[i] = -4;
        // Slight vertical oscillation
        arr[i + 1] += Math.sin(t * 2 + i) * 0.002;
      }
      positions.needsUpdate = true;
      (particlesRef.current.material as THREE.PointsMaterial).opacity =
        0.04 + intensity * 0.18;
    }

    // ── Camera orbit — smooth cinematic drift ─────────────────────
    const camRadius = 9.5;
    const camAngle = t * 0.06;
    camera.position.x = Math.sin(camAngle) * camRadius;
    camera.position.z = Math.cos(camAngle) * camRadius;
    camera.position.y = 4.5 + Math.sin(t * 0.12) * 0.8;
    camera.lookAt(0, 0.5, 0.5);

    renderer.render(scene, camera);
  }, []);

  // ── Lifecycle ─────────────────────────────────────────────────────
  useEffect(() => {
    init();
    animate();

    const handleResize = () => {
      if (!containerRef.current || !cameraRef.current || !rendererRef.current)
        return;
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
      if (rendererRef.current && containerRef.current) {
        // eslint-disable-next-line react-hooks/exhaustive-deps
        containerRef.current.removeChild(rendererRef.current.domElement);
        rendererRef.current.dispose();
      }
    };
  }, [init, animate]);

  return (
    <div className="glass-card relative overflow-hidden">
      <div className="absolute top-4 left-5 z-10 flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          RF Wave Propagation · Room View
        </h3>
        <span className="text-[9px] font-mono text-purple-500/60 tracking-wider">
          LIVE
        </span>
      </div>
      {/* Signal legend */}
      <div className="absolute bottom-4 left-5 z-10 flex items-center gap-4 text-[9px] font-mono text-slate-600">
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-600 opacity-60" />
          Sensor Node
        </span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-400 opacity-60" />
          Transmitter
        </span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-500/30" />
          RF Field
        </span>
      </div>
      <div
        ref={containerRef}
        className="w-full h-[400px] lg:h-[480px] rounded-lg overflow-hidden"
      />
    </div>
  );
}
