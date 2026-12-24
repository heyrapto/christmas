'use client';

import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ExperiencePhase } from '../types';
import { LayoutTier, SceneLayout } from './responsiveLayout';

interface ResponsiveRigProps {
  phase: ExperiencePhase;
  layout: SceneLayout;
  isDraggingObject?: boolean;
}

/**
 * Responsive camera framing and smooth, uninterrupted 360-degree OrbitControls
 * across portrait phones, landscape phones, tablets, and desktops.
 */
export function ResponsiveRig({
  phase,
  layout,
  isDraggingObject = false,
}: ResponsiveRigProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const lastTierRef = useRef<LayoutTier | null>(null);
  const userHasOrbitedRef = useRef(false);

  const basePos = useMemo(() => new THREE.Vector3(...layout.cameraPos), [layout.cameraPos]);
  const baseTarget = useMemo(
    () => new THREE.Vector3(...layout.cameraTarget),
    [layout.cameraTarget]
  );

  // Sync framing on initial load, before reveal, or when device orientation tier changes
  useEffect(() => {
    const tierChanged = lastTierRef.current !== layout.tier;
    lastTierRef.current = layout.tier;

    if (phase !== 'revealed' || (!userHasOrbitedRef.current && tierChanged)) {
      camera.position.copy(basePos);
      camera.lookAt(baseTarget);
      if (controlsRef.current) {
        controlsRef.current.target.copy(baseTarget);
        controlsRef.current.update();
      }
    }
  }, [camera, basePos, baseTarget, layout.tier, phase]);

  // Keep camera cleanly locked on the curtain stage only prior to full reveal;
  // once revealed, OrbitControls owns the camera with zero competing writes.
  useFrame((state, delta) => {
    if (phase === 'revealed') return;
    const cam = state.camera;
    cam.position.lerp(basePos, Math.min(1, delta * 5));
    cam.lookAt(baseTarget);
    if (controlsRef.current) {
      controlsRef.current.target.copy(baseTarget);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={phase === 'revealed' && !isDraggingObject}
      enablePan={false}
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={0.85}
      zoomSpeed={0.85}
      minDistance={layout.minDistance}
      maxDistance={layout.maxDistance}
      minPolarAngle={Math.PI * 0.14}
      maxPolarAngle={Math.PI * 0.485}
      onStart={() => {
        userHasOrbitedRef.current = true;
      }}
    />
  );
}
