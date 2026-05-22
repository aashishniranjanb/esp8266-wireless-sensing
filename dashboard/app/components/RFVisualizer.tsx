"use client";

import { useRef, useEffect, useCallback } from "react";
import { normalizeRSSI } from "@/lib/signalProcessor";
import * as THREE from "three";

interface RFVisualizerProps {
  rssi: number;
}

export default function RFVisualizer({ rssi }: RFVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const frameRef = useRef<number>(0);
  const rssiRef = useRef(rssi);
  const wavesRef = useRef<THREE.Mesh[]>([]);
  const coreRef = useRef<THREE.Mesh | null>(null);
  const particlesRef = useRef<THREE.Points | null>(null);

  rssiRef.current = rssi;

  const init = useCallback(() => {
    if (!containerRef.current) return;
    const w = containerRef.current.clientWidth;
    const h = containerRef.current.clientHeight;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050510, 0.06);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 100);
    camera.position.set(0, 2.5, 6.5);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x050510, 0);
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Core node — clean wireframe sphere
    const coreGeo = new THREE.IcosahedronGeometry(0.5, 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      wireframe: true,
      transparent: true,
      opacity: 0.5,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    scene.add(core);
    coreRef.current = core;

    // Inner glow — very subtle
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      transparent: true,
      opacity: 0.12,
    });
    core.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 2), innerMat));

    // Wave rings — fewer, subtler
    const waves: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.0 + i * 0.8, 0.01, 16, 100),
        new THREE.MeshBasicMaterial({
          color: 0x6d28d9,
          transparent: true,
          opacity: 0.25 - i * 0.05,
          side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = Math.PI / 2;
      scene.add(ring);
      waves.push(ring);
    }
    wavesRef.current = waves;

    // Particles — sparse, quiet
    const count = 200;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 2.5 + Math.random() * 5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: 0x8b5cf6,
        size: 0.025,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(particles);
    particlesRef.current = particles;
  }, []);

  const animate = useCallback(() => {
    frameRef.current = requestAnimationFrame(animate);
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const renderer = rendererRef.current;
    if (!scene || !camera || !renderer) return;

    const t = performance.now() * 0.001;
    const intensity = normalizeRSSI(rssiRef.current);

    if (coreRef.current) {
      coreRef.current.rotation.y = t * 0.2;
      coreRef.current.rotation.x = Math.sin(t * 0.15) * 0.15;
      (coreRef.current.material as THREE.MeshBasicMaterial).opacity =
        0.3 + intensity * 0.4;
    }

    wavesRef.current.forEach((ring, i) => {
      const phase = t * (0.5 + intensity * 0.3) + i * 1.4;
      const pulse = 0.9 + Math.sin(phase) * 0.15 * intensity;
      ring.scale.set(pulse, pulse, pulse);
      (ring.material as THREE.MeshBasicMaterial).opacity =
        (0.2 - i * 0.04) * (0.4 + intensity * 0.6);
    });

    if (particlesRef.current) {
      particlesRef.current.rotation.y = t * 0.03;
      (particlesRef.current.material as THREE.PointsMaterial).opacity =
        0.08 + intensity * 0.15;
    }

    // Very gentle camera drift
    camera.position.x = Math.sin(t * 0.08) * 0.8;
    camera.position.y = 2.2 + Math.sin(t * 0.1) * 0.3;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
  }, []);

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
        containerRef.current.removeChild(rendererRef.current.domElement);
        rendererRef.current.dispose();
      }
    };
  }, [init, animate]);

  return (
    <div className="glass-card relative overflow-hidden">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-2 relative z-10">
        RF Wave Propagation
      </h3>
      <div
        ref={containerRef}
        className="w-full h-[300px] lg:h-[370px] rounded-lg overflow-hidden"
      />
    </div>
  );
}
