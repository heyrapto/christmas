'use client';

import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ExperiencePhase } from '../types';
import { SceneLayout } from './responsiveLayout';

interface ResponsiveRigProps {
  phase: ExperiencePhase;
  layout: SceneLayout;
  isDraggingObject?: boolean;
}

/**
 * Responsive camera framing and gentle post-reveal orbit controls driven by SceneLayout
 * so all models fit harmoniously on portrait phones, landscape phones, tablets, and desktops.
 */
export function ResponsiveRig({
  phase,
  layout,
  isDraggingObject = false,
}: ResponsiveRigProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const pointerNorm = useRef({ x: 0, y: 0 });
  const userInteractingRef = useRef(false);

  const basePos = useMemo(() => new THREE.Vector3(...layout.cameraPos), [layout.cameraPos]);
  const baseTarget = useMemo(
    () => new THREE.Vector3(...layout.cameraTarget),
    [layout.cameraTarget]
  );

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

    const t = state.clock.elapsedTime;
    const swayScale = layout.tier === 'mobile_portrait' ? 0.12 : 0.24;
    const desiredX = basePos.x + pointerNorm.current.x * swayScale + Math.sin(t * 0.32) * 0.06;
    const desiredY = basePos.y - pointerNorm.current.y * 0.08 + Math.cos(t * 0.26) * 0.03;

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
      minDistance={layout.minDistance}
      maxDistance={layout.maxDistance}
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
