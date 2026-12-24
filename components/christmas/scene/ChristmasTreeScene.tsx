'use client';

import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { LightPattern } from '../types';
import { ScenePhysicsWorld } from './scenePhysics';

const TREE_GLB = '/Low_Poly_Tree_1_Snow_Decorated.glb';

interface ChristmasTreeSceneProps {
  treeScale: number;
  lightPattern: LightPattern;
  physicsWorldRef: React.MutableRefObject<ScenePhysicsWorld>;
  onToggleLights: () => void;
  onOrnamentHoverChange?: (hovered: boolean) => void;
  onSparkleBurst: (point: [number, number, number], palette?: 'snow' | 'gold') => void;
  canInteract: boolean;
}

const ACCENT_ORNAMENTS: Array<{
  pos: [number, number, number];
  color: string;
  glow: string;
  scale: number;
}> = [
  { pos: [0.42, 0.72, 0.45], color: '#d7ad63', glow: '#ffe19a', scale: 0.065 },
  { pos: [-0.46, 0.85, 0.36], color: '#6b1c23', glow: '#ff9b82', scale: 0.062 },
  { pos: [0.16, 1.12, 0.48], color: '#e6d3b3', glow: '#fff1d0', scale: 0.058 },
  { pos: [-0.32, 1.32, 0.32], color: '#b88342', glow: '#ffd68a', scale: 0.055 },
  { pos: [0.34, 1.44, 0.24], color: '#5c1820', glow: '#ff8f75', scale: 0.054 },
  { pos: [-0.14, 1.66, 0.28], color: '#dfb874', glow: '#ffe6ad', scale: 0.05 },
  { pos: [0.18, 1.82, 0.16], color: '#f0dfc4', glow: '#fff4d6', scale: 0.046 },
];

function createRadialGlowTexture(innerHex: string, midHex: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 128);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.32, midHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Centerpiece 3D decorated Christmas tree built from the supplied GLB asset,
 * enhanced with dynamic string light patterns, glowing star aura, and hoverable ornaments.
 */
export function ChristmasTreeScene({
  treeScale,
  lightPattern,
  physicsWorldRef,
  onToggleLights,
  onOrnamentHoverChange,
  onSparkleBurst,
  canInteract,
}: ChristmasTreeSceneProps) {
  const gltf = useGLTF(TREE_GLB);
  const treePivotRef = useRef<THREE.Group>(null);

  const [baublesHovered, setBaublesHovered] = useState(false);
  const [hoveredAccentIdx, setHoveredAccentIdx] = useState<number | null>(null);
  const hoverSpotRef = useRef<THREE.Sprite>(null);
  const hoverTargetPos = useRef(new THREE.Vector3(0, 1.2, 0.5));
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const starHaloRef = useRef<THREE.Sprite>(null);
  const treeLightRef = useRef<THREE.PointLight>(null);
  const starLightRef = useRef<THREE.PointLight>(null);

  const starGlowTexture = useMemo(
    () => createRadialGlowTexture('rgba(255, 240, 194, 0.95)', 'rgba(255, 198, 108, 0.36)'),
    []
  );
  const ornamentGlowTexture = useMemo(
    () => createRadialGlowTexture('rgba(255, 232, 175, 0.9)', 'rgba(245, 178, 92, 0.25)'),
    []
  );

  // Clone scene graph and isolate customizable materials per mesh
  const clonedScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const lightsMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const starMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const baublesMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useEffect(() => {
    let lightsMat: THREE.MeshStandardMaterial | null = null;
    let starMat: THREE.MeshStandardMaterial | null = null;
    let baublesMat: THREE.MeshStandardMaterial | null = null;

    clonedScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      if (obj.name === 'Star') {
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.emissive = new THREE.Color('#ffcf6e');
        mat.emissiveIntensity = 1.5;
        mat.roughness = 0.2;
        mat.metalness = 0.45;
        obj.material = mat;
        starMat = mat;
      } else if (obj.name === 'Baubles') {
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.emissive = new THREE.Color('#ffd394');
        mat.emissiveIntensity = 0.04;
        mat.roughness = 0.18;
        mat.metalness = 0.35;
        obj.material = mat;
        baublesMat = mat;
      } else if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => {
          const clonedMat = m.clone() as THREE.MeshStandardMaterial;
          if (m.name === 'Christmas_Tree_Lights') {
            clonedMat.emissive = new THREE.Color('#ffcf7a');
            clonedMat.emissiveIntensity = 2.0;
            lightsMat = clonedMat;
          }
          return clonedMat;
        });
      } else if (obj.material) {
        const clonedMat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (clonedMat.name === 'Christmas_Tree_Lights') {
          clonedMat.emissive = new THREE.Color('#ffcf7a');
          clonedMat.emissiveIntensity = 2.0;
          lightsMat = clonedMat;
        }
        obj.material = clonedMat;
      }
    });

    lightsMatRef.current = lightsMat;
    starMatRef.current = starMat;
    baublesMatRef.current = baublesMat;
  }, [clonedScene]);

  useEffect(() => {
    const anyHover = baublesHovered || hoveredAccentIdx !== null;
    document.body.style.cursor = anyHover && canInteract ? 'pointer' : 'auto';
    onOrnamentHoverChange?.(anyHover);
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [baublesHovered, hoveredAccentIdx, canInteract, onOrnamentHoverChange]);

  const warmGold = useMemo(() => new THREE.Color('#ffd17c'), []);
  const warmRose = useMemo(() => new THREE.Color('#e88a68'), []);
  const champagne = useMemo(() => new THREE.Color('#fff0c8'), []);
  const candleAmber = useMemo(() => new THREE.Color('#ffb85c'), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    // Animate tree string lights based on active lighting pattern
    let intensity = 2.0;
    tempColor.copy(warmGold);

    if (lightPattern === 'warm_glow') {
      intensity = 1.9 + Math.sin(t * 1.4) * 0.22;
      tempColor.copy(warmGold);
    } else if (lightPattern === 'twinkle') {
      const shimmer = Math.sin(t * 5.2) * 0.5 + 0.5;
      const sparkle = Math.sin(t * 11.7 + 1.2) * 0.5 + 0.5;
      intensity = 1.35 + shimmer * 1.35 + sparkle * 0.65;
      tempColor.copy(warmGold).lerp(warmRose, shimmer * 0.45).lerp(champagne, sparkle * 0.35);
    } else if (lightPattern === 'golden_cascade') {
      const wave = Math.sin(t * 2.4) * 0.5 + 0.5;
      intensity = 1.1 + wave * 2.1;
      tempColor.copy(candleAmber).lerp(champagne, wave);
    } else if (lightPattern === 'candlelight') {
      const flicker =
        Math.sin(t * 7.3) * 0.14 + Math.sin(t * 13.1) * 0.09 + Math.sin(t * 2.1) * 0.18;
      intensity = 1.75 + flicker * 1.6;
      tempColor.copy(candleAmber).lerp(warmGold, 0.5 + flicker);
    }

    if (lightsMatRef.current) {
      lightsMatRef.current.emissive.copy(tempColor);
      lightsMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        lightsMatRef.current.emissiveIntensity,
        intensity,
        dt * 8
      );
    }

    if (treeLightRef.current) {
      treeLightRef.current.color.copy(tempColor);
      treeLightRef.current.intensity = THREE.MathUtils.lerp(
        treeLightRef.current.intensity,
        1.15 + intensity * 0.48,
        dt * 6
      );
    }

    // Star breathing glow
    const starPulse = 1.45 + Math.sin(t * 2.0) * 0.28;
    if (starMatRef.current) {
      starMatRef.current.emissiveIntensity = starPulse;
    }
    if (starLightRef.current) {
      starLightRef.current.intensity = 1.1 + Math.sin(t * 2.0) * 0.25;
    }
    if (starHaloRef.current) {
      const s = 0.72 + Math.sin(t * 2.0) * 0.08;
      starHaloRef.current.scale.set(s, s, 1);
    }

    // Bauble hover glow
    if (baublesMatRef.current) {
      const targetEmissive = baublesHovered ? 0.42 : 0.04;
      baublesMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        baublesMatRef.current.emissiveIntensity,
        targetEmissive,
        dt * 10
      );
    }

    // Local shimmer halo at hovered bauble
    if (hoverSpotRef.current) {
      const targetOpacity = baublesHovered ? 0.85 : 0.0;
      const mat = hoverSpotRef.current.material as THREE.SpriteMaterial;
      mat.opacity = THREE.MathUtils.lerp(mat.opacity, targetOpacity, dt * 10);
      hoverSpotRef.current.position.lerp(hoverTargetPos.current, dt * 14);
    }

    // Apply physical spring-damper impact sway when bumped by the penguin or boxes
    if (treePivotRef.current) {
      const { shakeX, shakeZ } = physicsWorldRef.current.tree;
      treePivotRef.current.rotation.z = -shakeX * 0.06;
      treePivotRef.current.rotation.x = shakeZ * 0.06;
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleTreeClick = (e: ThreeEvent<PointerEvent>) => {
    if (!canInteract || !pointerDownPos.current) return;
    const dx = e.clientX - pointerDownPos.current.x;
    const dy = e.clientY - pointerDownPos.current.y;
    pointerDownPos.current = null;
    if (Math.hypot(dx, dy) > 8) return;

    e.stopPropagation();
    onToggleLights();
    onSparkleBurst([e.point.x, e.point.y, e.point.z], 'gold');
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!canInteract) return;
    if (e.object.name === 'Baubles') {
      e.stopPropagation();
      setBaublesHovered(true);
      hoverTargetPos.current.set(e.point.x, e.point.y, e.point.z);
    } else if (baublesHovered) {
      setBaublesHovered(false);
    }
  };

  return (
    <group ref={treePivotRef} position={[0, 0, 0]}>
      <group
        scale={treeScale}
        onPointerDown={handlePointerDown}
        onPointerUp={handleTreeClick}
        onPointerMove={handlePointerMove}
        onPointerOut={() => setBaublesHovered(false)}
      >
        <primitive object={clonedScene} />

        {/* Interactive accent ornaments nestled on branch tips */}
        {ACCENT_ORNAMENTS.map((orn, idx) => {
          const isHovered = hoveredAccentIdx === idx;
          return (
            <group key={idx} position={orn.pos}>
              <mesh
                castShadow
                scale={isHovered ? 1.24 : 1}
                onPointerOver={(e) => {
                  if (!canInteract) return;
                  e.stopPropagation();
                  setHoveredAccentIdx(idx);
                }}
                onPointerOut={() => setHoveredAccentIdx(null)}
                onPointerDown={handlePointerDown}
                onPointerUp={handleTreeClick}
              >
                <sphereGeometry args={[orn.scale, 20, 20]} />
                <meshStandardMaterial
                  color={orn.color}
                  roughness={0.16}
                  metalness={0.72}
                  emissive={orn.glow}
                  emissiveIntensity={isHovered ? 1.45 : 0.12}
                />
              </mesh>
              {isHovered && (
                <sprite scale={[0.28, 0.28, 1]}>
                  <spriteMaterial
                    map={ornamentGlowTexture}
                    transparent
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </sprite>
              )}
            </group>
          );
        })}
      </group>

      {/* Top star glowing aura & warm point light */}
      <sprite
        ref={starHaloRef}
        position={[0, 2.14 * treeScale, 0.04]}
        scale={[0.72, 0.72, 1]}
        renderOrder={3}
      >
        <spriteMaterial
          map={starGlowTexture}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <pointLight
        ref={starLightRef}
        position={[0, 2.18 * treeScale, 0.15]}
        color="#ffd788"
        intensity={1.15}
        distance={3.2}
      />

      {/* Warm internal tree glow lighting nearby ornaments, gifts, and snow */}
      <pointLight
        ref={treeLightRef}
        position={[0, 1.35, 0.55]}
        color="#ffd17c"
        intensity={2.1}
        distance={6.2}
      />

      {/* Localized ornament hover shimmer */}
      <sprite ref={hoverSpotRef} scale={[0.36, 0.36, 1]} renderOrder={5}>
        <spriteMaterial
          map={ornamentGlowTexture}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
    </group>
  );
}

useGLTF.preload(TREE_GLB);
