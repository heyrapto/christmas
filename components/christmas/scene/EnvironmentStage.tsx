'use client';

import { ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

interface EnvironmentStageProps {
  onSceneClick: (point: [number, number, number], palette?: 'snow' | 'gold') => void;
  canInteract: boolean;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vLocalPos;

  void main() {
    // Vertical & radial glow centered softly behind the Christmas tree
    float horizon = exp(-pow((vLocalPos.y + 0.04) * 3.1, 2.0));
    float centerGlow = pow(max(0.0, dot(normalize(vLocalPos), normalize(vec3(0.04, 0.05, -1.0)))), 3.4);

    vec3 deepEdge = vec3(0.028, 0.015, 0.014);      // Darkest warm chocolate-charcoal edge
    vec3 midCharcoal = vec3(0.085, 0.047, 0.040);   // Rich espresso charcoal
    vec3 warmHearth = vec3(0.205, 0.112, 0.082);    // Cozy warm cocoa-amber center glow

    vec3 col = mix(deepEdge, midCharcoal, clamp(horizon * 0.85, 0.0, 1.0));
    col = mix(col, warmHearth, clamp(centerGlow * 0.72 + horizon * centerGlow * 0.35, 0.0, 1.0));

    // Subtle upper-sky starlight dust (soft circular points, warm champagne)
    vec2 starUv = vLocalPos.xy * 55.0 + vec2(vLocalPos.z * 19.0, -vLocalPos.z * 13.0);
    vec2 starCell = floor(starUv);
    vec2 starLocal = fract(starUv) - 0.5;
    float starHash = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
    float starRadius = length(starLocal);
    float starDisc = smoothstep(0.22, 0.02, starRadius);
    float starMask = step(0.985, starHash) * smoothstep(0.06, 0.42, vLocalPos.y);
    col += vec3(0.96, 0.84, 0.66) * starMask * starDisc * 0.48;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Renders the dark chocolate-brown / warm charcoal night sky dome, soft atmospheric
 * lighting, fog, and sculpted snow-covered ground that melts smoothly into the night.
 */
export function EnvironmentStage({ onSceneClick, canInteract }: EnvironmentStageProps) {
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    []
  );

  // Sculpted snowy ground with dense uniform grid (no radial faceting) and soft edge alpha fade
  const { groundGeometry, groundTexture } = useMemo(() => {
    const geom = new THREE.PlaneGeometry(19, 19, 96, 96);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      // Keep the central clearing flat around the tree/presents/snowman, gentle drifts outward
      const outerWeight = THREE.MathUtils.smoothstep(r, 1.9, 7.2);
      const drift =
        (Math.sin(x * 0.7 + 0.4) * Math.cos(z * 0.62 - 0.3) * 0.14 +
          Math.sin(x * 1.45 - z * 1.15) * 0.04) *
        outerWeight;
      const treeMound = Math.exp(-r * r * 0.85) * 0.02;
      pos.setY(i, drift + treeMound);
    }
    geom.computeVertexNormals();

    // Radial alpha/warmth canvas texture so snow fades seamlessly into the dark chocolate floor
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(256, 256, 40, 256, 256, 256);
      grad.addColorStop(0, 'rgba(255, 250, 244, 1.0)');
      grad.addColorStop(0.36, 'rgba(245, 236, 228, 0.96)');
      grad.addColorStop(0.62, 'rgba(214, 198, 188, 0.62)');
      grad.addColorStop(0.84, 'rgba(130, 108, 98, 0.16)');
      grad.addColorStop(1, 'rgba(40, 24, 20, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { groundGeometry: geom, groundTexture: tex };
  }, []);

  // Warm hearth pool glow on the snow beneath the tree
  const glowPoolTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255, 214, 148, 0.42)');
      grad.addColorStop(0.45, 'rgba(235, 168, 98, 0.16)');
      grad.addColorStop(1, 'rgba(235, 168, 98, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>, palette: 'snow' | 'gold' = 'snow') => {
    if (!canInteract || !pointerDownPos.current) return;
    const dx = e.clientX - pointerDownPos.current.x;
    const dy = e.clientY - pointerDownPos.current.y;
    pointerDownPos.current = null;
    if (Math.hypot(dx, dy) > 8) return;

    e.stopPropagation();
    onSceneClick([e.point.x, Math.max(0.08, e.point.y), e.point.z], palette);
  };

  return (
    <group>
      {/* Background color & exponential warm-charcoal fog */}
      <color attach="background" args={['#110908']} />
      <fogExp2 attach="fog" args={['#160c0a', 0.068]} />

      {/* Warm atmospheric sky dome */}
      <mesh
        material={skyMaterial}
        onPointerDown={handlePointerDown}
        onPointerUp={(e) => handlePointerUp(e, 'snow')}
      >
        <sphereGeometry args={[28, 48, 32]} />
      </mesh>

      {/* Atmospheric Christmas lighting */}
      <ambientLight intensity={0.48} color="#f5dfd0" />
      <hemisphereLight args={['#ffe3c2', '#261410', 0.65]} />

      {/* Primary warm key spotlight from upper front-left */}
      <directionalLight
        position={[-4.5, 7.2, 5.2]}
        intensity={1.65}
        color="#ffe6c4"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-camera-near={1}
        shadow-camera-far={22}
        shadow-camera-left={-5.5}
        shadow-camera-right={5.5}
        shadow-camera-top={5.5}
        shadow-camera-bottom={-5.5}
      />

      {/* Subtle cool-amber back rim light to sculpt snow silhouettes */}
      <directionalLight position={[4.8, 4.2, -4.5]} intensity={0.72} color="#b7c6db" />

      {/* Subtle warm burgundy-gold underglow bounce */}
      <pointLight position={[-2.2, 1.4, 2.8]} intensity={0.85} distance={7} color="#ffb980" />

      {/* Sculpted snow-covered ground */}
      <mesh
        geometry={groundGeometry}
        receiveShadow
        position={[0.25, -0.002, -0.25]}
        onPointerDown={handlePointerDown}
        onPointerUp={(e) => handlePointerUp(e, 'snow')}
      >
        <meshStandardMaterial
          map={groundTexture}
          transparent
          roughness={0.88}
          metalness={0.02}
          color="#f7efe8"
        />
      </mesh>

      {/* Subtle warm golden pool of tree light on the snow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={1}>
        <planeGeometry args={[4.4, 4.4]} />
        <meshBasicMaterial
          map={glowPoolTexture}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
