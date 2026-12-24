'use client';

import { Html, useGLTF } from '@react-three/drei';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ScenePhysicsWorld } from './scenePhysics';
import { getSnowSurfaceY } from './snowSurface';

const SNOWMAN_GLB = '/pixellabs-snowman-3549.glb';

interface SnowmanActorProps {
  position: [number, number, number];
  snowmanScale: number;
  physicsWorldRef: React.MutableRefObject<ScenePhysicsWorld>;
  greetSignal: number;
  speechText: string | null;
  onSparkleBurst: (point: [number, number, number], palette?: 'snow' | 'gold') => void;
  canInteract: boolean;
}

/**
 * Charming 3D snowman positioned to the right of the Christmas tree,
 * featuring roly-poly physics wobble on impact and conversation speech bubbles.
 */
export function SnowmanActor({
  position,
  snowmanScale,
  physicsWorldRef,
  greetSignal,
  speechText,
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
    const cheerBounce = Math.abs(Math.sin(cheerRef.current * Math.PI * 2.5)) * cheerRef.current * 0.11;
    const cheerTilt = Math.sin(cheerRef.current * Math.PI * 4) * cheerRef.current * 0.08;

    const { wobbleX, wobbleZ } = physicsWorldRef.current.snowman;
    const groundY = getSnowSurfaceY(position[0], position[2]);
    root.position.set(position[0], groundY + cheerBounce, position[2]);
    root.rotation.z = Math.sin(t * 1.35) * 0.025 + cheerTilt - wobbleX * 0.12;
    root.rotation.x = Math.sin(t * 0.9) * 0.015 + wobbleZ * 0.12;

    const targetScale = snowmanScale * (hovered && canInteract ? 1.035 : 1.0);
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
    onSparkleBurst([position[0], 1.1, position[2] + 0.15], 'snow');
  };

  return (
    <group
      ref={rootRef}
      position={position}
      rotation={[0, -0.45, 0]}
      scale={snowmanScale}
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

      {speechText && (
        <Html position={[-0.08, 1.34, 0]} center zIndexRange={[45, 0]}>
          <div
            data-testid="snowman-bubble"
            className="animate-bubble-pop pointer-events-none relative w-max max-w-[168px] rounded-2xl border border-[#c8d8e8]/75 bg-[#f7fafe] px-3.5 py-2 text-center font-serif text-xs leading-snug font-semibold text-[#1f2938] shadow-[0_10px_28px_rgba(0,0,0,0.48)] sm:max-w-[220px] sm:px-4 sm:text-sm"
          >
            {speechText}
            <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-r border-b border-[#c8d8e8]/75 bg-[#f7fafe]" />
          </div>
        </Html>
      )}
    </group>
  );
}

useGLTF.preload(SNOWMAN_GLB);
