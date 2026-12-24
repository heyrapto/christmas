'use client';

import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { getSnowSurfaceY } from './snowSurface';

const SNOWMAN_GLB = '/pixellabs-snowman-3549.glb';

interface SnowmanActorProps {
  position?: [number, number, number];
  greetSignal: number;
  onSparkleBurst: (point: [number, number, number], palette?: 'snow' | 'gold') => void;
  canInteract: boolean;
}

/**
 * Charming 3D snowman positioned to the right of the Christmas tree,
 * built from the supplied GLB asset with gentle idle sway and greeting reactions.
 */
export function SnowmanActor({
  position = [2.35, 0, 0.35],
  greetSignal,
  onSparkleBurst,
  canInteract,
}: SnowmanActorProps) {
  const gltf = useGLTF(SNOWMAN_GLB);
  const rootRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const cheerRef = useRef(0);
  const lastGreetRef = useRef(greetSignal);
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const clonedScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.material && obj.material instanceof THREE.MeshStandardMaterial) {
        const mat = obj.material.clone();
        mat.envMapIntensity = 0.85;
        obj.material = mat;
      }
    });
    return clone;
  }, [gltf.scene]);

  useEffect(() => {
    if (greetSignal !== lastGreetRef.current) {
      lastGreetRef.current = greetSignal;
      cheerRef.current = 1;
    }
  }, [greetSignal]);

  useEffect(() => {
    document.body.style.cursor = hovered && canInteract ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered, canInteract]);

  useFrame((state, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    cheerRef.current = Math.max(0, cheerRef.current - dt * 1.15);
    const cheerBounce = Math.abs(Math.sin(cheerRef.current * Math.PI * 2.5)) * cheerRef.current * 0.14;
    const cheerTilt = Math.sin(cheerRef.current * Math.PI * 4) * cheerRef.current * 0.09;

    // Subtle breathing and cozy sway rooted on the snow surface
    const groundY = getSnowSurfaceY(position[0], position[2]);
    root.position.y = groundY + cheerBounce;
    root.rotation.z = Math.sin(t * 1.35) * 0.028 + cheerTilt;
    root.rotation.x = Math.sin(t * 0.9) * 0.018;
    const targetScale = hovered && canInteract ? 1.43 : 1.38;
    const nextScale = THREE.MathUtils.lerp(root.scale.x, targetScale, dt * 8);
    root.scale.setScalar(nextScale);
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    if (!canInteract || !pointerDownPos.current) return;
    const dx = e.clientX - pointerDownPos.current.x;
    const dy = e.clientY - pointerDownPos.current.y;
    pointerDownPos.current = null;
    if (Math.hypot(dx, dy) > 8) return;

    e.stopPropagation();
    cheerRef.current = 1;
    onSparkleBurst([position[0], 1.15, position[2] + 0.15], 'snow');
  };

  return (
    <group
      ref={rootRef}
      position={position}
      rotation={[0, -0.45, 0]}
      scale={1.38}
      onPointerOver={(e) => {
        if (!canInteract) return;
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onPointerDown={handlePointerDown}
      onPointerUp={handleClick}
    >
      <primitive object={clonedScene} />
    </group>
  );
}

useGLTF.preload(SNOWMAN_GLB);
