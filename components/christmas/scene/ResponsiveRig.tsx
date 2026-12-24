'use client';

import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ExperiencePhase } from '../types';

interface ResponsiveRigProps {
  phase: ExperiencePhase;
  isDraggingObject?: boolean;
}

/**
 * Responsive camera framing and gentle post-reveal orbit controls
 * that keep the tree, gifts, snowman, and penguin balanced on desktop and mobile.
 */
export function ResponsiveRig({ phase, isDraggingObject = false }: ResponsiveRigProps) {
  const { camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const pointerNorm = useRef({ x: 0, y: 0 });
  const userInteractingRef = useRef(false);

  const aspect = size.width / Math.max(1, size.height);
  const isPortrait = aspect < 0.95;

  const { basePos, baseTarget } = useMemo(() => {
    // Frame tree, gifts, penguin, and snowman cleanly across desktop and narrow mobile portrait
    const zDist = aspect < 0.62 ? 10.6 : aspect < 0.95 ? 8.6 : aspect < 1.3 ? 7.1 : 6.45;
    const yCam = isPortrait ? 1.88 : 1.56;
    const targetX = isPortrait ? 0.06 : 0.28;
    const targetY = isPortrait ? 1.24 : 1.32;

    return {
      basePos: new THREE.Vector3(0, yCam, zDist),
      baseTarget: new THREE.Vector3(targetX, targetY, 0.2),
    };
  }, [aspect, isPortrait]);

  useEffect(() => {
    camera.position.copy(basePos);
    camera.lookAt(baseTarget);
    if (controlsRef.current) {
      controlsRef.current.target.copy(baseTarget);
      controlsRef.current.update();
    }
  }, [camera, basePos, baseTarget]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerNorm.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointerNorm.current.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  useFrame((state, delta) => {
    const cam = state.camera;
    if (phase !== 'revealed') {
      cam.position.lerp(basePos, Math.min(1, delta * 4));
      cam.lookAt(baseTarget);
      return;
    }

    if (userInteractingRef.current) return;

    // Gentle parallax & cinematic breathing when idle
    const t = state.clock.elapsedTime;
    const desiredX = basePos.x + pointerNorm.current.x * 0.24 + Math.sin(t * 0.32) * 0.08;
    const desiredY = basePos.y - pointerNorm.current.y * 0.1 + Math.cos(t * 0.26) * 0.04;

    cam.position.x = THREE.MathUtils.lerp(cam.position.x, desiredX, Math.min(1, delta * 1.4));
    cam.position.y = THREE.MathUtils.lerp(cam.position.y, desiredY, Math.min(1, delta * 1.4));
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={phase === 'revealed' && !isDraggingObject}
      enablePan={false}
      enableDamping
      dampingFactor={0.055}
      minDistance={isPortrait ? 5.8 : 4.2}
      maxDistance={isPortrait ? 11.2 : 8.8}
      minPolarAngle={Math.PI * 0.24}
      maxPolarAngle={Math.PI * 0.485}
      minAzimuthAngle={-0.62}
      maxAzimuthAngle={0.62}
      onStart={() => {
        userInteractingRef.current = true;
      }}
      onEnd={() => {
        userInteractingRef.current = false;
      }}
    />
  );
}
