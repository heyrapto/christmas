'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SnowBurstEvent } from '../types';

interface SnowSystemProps {
  burstQueueRef: React.MutableRefObject<SnowBurstEvent[]>;
  flakeCount: number;
}

const SNOW_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aAlpha;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vAlpha;

  void main() {
    vec3 pos = position;

    // Continuous vertical wrap between y = -0.3 and y = 7.7
    float heightSpan = 8.0;
    pos.y = mod(pos.y - uTime * aSpeed, heightSpan) - 0.3;

    // Gentle multi-frequency horizontal drift
    pos.x += sin(uTime * (0.45 + aSpeed * 0.25) + aPhase) * 0.28;
    pos.z += cos(uTime * (0.38 + aSpeed * 0.2) + aPhase * 1.37) * 0.22;

    // Fade softly near top, ground, and very close to the camera lens
    float groundFade = smoothstep(-0.25, 0.45, pos.y);
    float topFade = 1.0 - smoothstep(6.2, 7.6, pos.y);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float nearCameraFade = smoothstep(1.4, 3.0, -mvPosition.z);
    vAlpha = aAlpha * groundFade * topFade * nearCameraFade;
    gl_PointSize = clamp(aSize * uPixelRatio * (175.0 / max(1.2, -mvPosition.z)), 1.5, 14.5);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;

  void main() {
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(cxy, cxy);
    if (r2 > 1.0) discard;

    float soft = pow(1.0 - r2, 1.75);
    vec3 snowTint = vec3(1.0, 0.975, 0.945);
    gl_FragColor = vec4(snowTint, soft * vAlpha);
  }
`;

const BURST_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;

  uniform float uPixelRatio;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (170.0 / max(1.0, -mvPosition.z)), 0.0, 26.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BURST_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(cxy, cxy);
    if (r2 > 1.0) discard;

    float core = pow(1.0 - r2, 2.1);
    gl_FragColor = vec4(vColor, core * vAlpha);
  }
`;

const MAX_BURST_PARTICLES = 360;

interface BurstParticleState {
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renders layered 3D falling snow across depth planes plus a pre-allocated
 * particle pool for interactive magical snow/sparkle bursts on click.
 */
export function SnowSystem({ burstQueueRef, flakeCount }: SnowSystemProps) {
  const snowMatRef = useRef<THREE.ShaderMaterial>(null);
  const burstMatRef = useRef<THREE.ShaderMaterial>(null);
  const burstGeomRef = useRef<THREE.BufferGeometry>(null);

  const snowGeometry = useMemo(() => {
    const rand = createSeededRandom(20261225);
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(flakeCount * 3);
    const sizes = new Float32Array(flakeCount);
    const speeds = new Float32Array(flakeCount);
    const phases = new Float32Array(flakeCount);
    const alphas = new Float32Array(flakeCount);

    for (let i = 0; i < flakeCount; i++) {
      positions[i * 3] = (rand() - 0.5) * 16.5;
      positions[i * 3 + 1] = rand() * 8.0 - 0.3;
      positions[i * 3 + 2] = rand() * 11.5 - 7.0;

      const depthBias = rand();
      sizes[i] = 0.032 + depthBias * 0.088;
      speeds[i] = 0.28 + depthBias * 0.58;
      phases[i] = rand() * Math.PI * 2;
      alphas[i] = 0.28 + depthBias * 0.52;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    return geom;
  }, [flakeCount]);

  const snowUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: {
        value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1,
      },
    }),
    []
  );

  const burstUniforms = useMemo(
    () => ({
      uPixelRatio: {
        value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1,
      },
    }),
    []
  );

  const burstPositions = useMemo(() => new Float32Array(MAX_BURST_PARTICLES * 3), []);
  const burstSizes = useMemo(() => new Float32Array(MAX_BURST_PARTICLES), []);
  const burstAlphas = useMemo(() => new Float32Array(MAX_BURST_PARTICLES), []);
  const burstColors = useMemo(() => new Float32Array(MAX_BURST_PARTICLES * 3), []);

  const particlesRef = useRef<BurstParticleState[]>(
    Array.from({ length: MAX_BURST_PARTICLES }, () => ({
      active: false,
      age: 0,
      life: 1,
      vx: 0,
      vy: 0,
      vz: 0,
    }))
  );
  const cursorRef = useRef(0);
  const activeCountRef = useRef(0);

  useEffect(() => {
    const geom = burstGeomRef.current;
    if (!geom) return;
    (geom.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (geom.attributes.aAlpha as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const dpr = state.viewport.dpr;

    if (snowMatRef.current) {
      snowMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      snowMatRef.current.uniforms.uPixelRatio.value = dpr;
    }
    if (burstMatRef.current) {
      burstMatRef.current.uniforms.uPixelRatio.value = dpr;
    }

    const geom = burstGeomRef.current;
    if (!geom) return;

    const posAttr = geom.attributes.position as THREE.BufferAttribute;
    const sizeAttr = geom.attributes.aSize as THREE.BufferAttribute;
    const alphaAttr = geom.attributes.aAlpha as THREE.BufferAttribute;
    const colorAttr = geom.attributes.aColor as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const sizeArr = sizeAttr.array as Float32Array;
    const alphaArr = alphaAttr.array as Float32Array;
    const colorArr = colorAttr.array as Float32Array;

    let anySpawned = false;
    const queue = burstQueueRef.current;
    if (queue.length > 0) {
      for (let q = 0; q < queue.length; q++) {
        const evt = queue[q];
        anySpawned = true;

        const count = 48;
        const isGold = evt.palette === 'gold';
        for (let i = 0; i < count; i++) {
          const idx = cursorRef.current;
          cursorRef.current = (cursorRef.current + 1) % MAX_BURST_PARTICLES;

          const p = particlesRef.current[idx];
          if (!p.active) activeCountRef.current += 1;
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const speed = 0.65 + Math.random() * 1.45;

          p.active = true;
          p.age = 0;
          p.life = 0.85 + Math.random() * 0.65;
          p.vx = Math.sin(phi) * Math.cos(theta) * speed;
          p.vy = Math.abs(Math.cos(phi)) * speed * 1.15 + 0.55;
          p.vz = Math.sin(phi) * Math.sin(theta) * speed;

          posArr[idx * 3] = evt.origin[0];
          posArr[idx * 3 + 1] = evt.origin[1];
          posArr[idx * 3 + 2] = evt.origin[2];

          sizeArr[idx] = 0.08 + Math.random() * 0.11;
          alphaArr[idx] = 1;

          const goldMix = isGold ? 0.85 : Math.random() * 0.45;
          colorArr[idx * 3] = 1.0;
          colorArr[idx * 3 + 1] = THREE.MathUtils.lerp(0.97, 0.84, goldMix);
          colorArr[idx * 3 + 2] = THREE.MathUtils.lerp(0.94, 0.48, goldMix);
        }
      }
      queue.length = 0;
    }

    if (anySpawned) {
      posAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
    }

    if (activeCountRef.current <= 0) return;

    let anyActive = false;
    const particles = particlesRef.current;
    for (let i = 0; i < MAX_BURST_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;

      anyActive = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        activeCountRef.current -= 1;
        alphaArr[i] = 0;
        continue;
      }

      p.vy -= 1.35 * dt;
      p.vx *= 0.985;
      p.vz *= 0.985;

      posArr[i * 3] += p.vx * dt;
      posArr[i * 3 + 1] += p.vy * dt;
      posArr[i * 3 + 2] += p.vz * dt;

      const progress = p.age / p.life;
      alphaArr[i] = (1 - progress) * (1 - progress) * 0.95;
    }

    if (anyActive) {
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      <points geometry={snowGeometry} frustumCulled={false}>
        <shaderMaterial
          ref={snowMatRef}
          vertexShader={SNOW_VERTEX_SHADER}
          fragmentShader={SNOW_FRAGMENT_SHADER}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={snowUniforms}
        />
      </points>
      <points frustumCulled={false} renderOrder={4}>
        <bufferGeometry ref={burstGeomRef}>
          <bufferAttribute attach="attributes-position" args={[burstPositions, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[burstSizes, 1]} />
          <bufferAttribute attach="attributes-aAlpha" args={[burstAlphas, 1]} />
          <bufferAttribute attach="attributes-aColor" args={[burstColors, 3]} />
        </bufferGeometry>
        <shaderMaterial
          ref={burstMatRef}
          vertexShader={BURST_VERTEX_SHADER}
          fragmentShader={BURST_FRAGMENT_SHADER}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={burstUniforms}
        />
      </points>
    </group>
  );
}
