'use client';

import { Html, useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ExperiencePhase } from '../types';
import { getSnowSurfaceY } from './snowSurface';
import { useGroundDrag } from './useGroundDrag';

const PENGUIN_GLB = '/pixellabs-cute-penguin-5764.glb';

interface PenguinActorProps {
  phase: ExperiencePhase;
  isCompactViewport?: boolean;
  openProgressRef: React.MutableRefObject<number>;
  tugStrengthRef: React.MutableRefObject<number>;
  onCurtainsStartOpening: () => void;
  onRevealComplete: () => void;
  onGreetSnowman: () => void;
  onSparkleBurst: (point: [number, number, number], palette?: 'snow' | 'gold') => void;
  onSnowWake: (point: [number, number, number]) => void;
  onDragStateChange: (dragging: boolean) => void;
}

type CameoStage = 'idle' | 'to_snowman' | 'greet' | 'to_center' | 'to_home';

const DESKTOP_HOME: [number, number, number] = [-1.75, 0, 1.38];
const MOBILE_HOME: [number, number, number] = [-1.12, 0, 1.62];
const DESKTOP_SNOWMAN_VISIT = new THREE.Vector3(1.38, 0, 1.12);
const MOBILE_SNOWMAN_VISIT = new THREE.Vector3(0.75, 0, 1.32);
const CENTER_PAUSE_POS = new THREE.Vector3(-0.18, 0, 1.85);

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/** Smooth shortest-angle lerp for yaw rotations */
function lerpAngle(current: number, target: number, alpha: number) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/**
 * Cute 3D ice-skating penguin character that:
 * 1. Enters from the left, waves with a "Hi!" bubble, and drags the curtains open
 * 2. Glides & carves smoothly on its ice skates across the snow (never lifted off the ground)
 * 3. Can be dragged to skate anywhere on the snow leaving a snow-spray wake
 */
export function PenguinActor({
  phase,
  isCompactViewport = false,
  openProgressRef,
  tugStrengthRef,
  onCurtainsStartOpening,
  onRevealComplete,
  onGreetSnowman,
  onSparkleBurst,
  onSnowWake,
  onDragStateChange,
}: PenguinActorProps) {
  const initialHome = useMemo<[number, number, number]>(
    () => (isCompactViewport ? MOBILE_HOME : DESKTOP_HOME),
    [isCompactViewport]
  );
  const snowmanVisitPos = isCompactViewport ? MOBILE_SNOWMAN_VISIT : DESKTOP_SNOWMAN_VISIT;
  const snowmanTargetX = isCompactViewport ? 1.36 : 2.35;
  const snowmanTargetZ = isCompactViewport ? 0.96 : 0.35;

  const gltf = useGLTF(PENGUIN_GLB);
  const { camera, size } = useThree();

  const rootRef = useRef<THREE.Group>(null);
  const bodyTiltRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const [showHiBubble, setShowHiBubble] = useState(false);

  const actStartMsRef = useRef<number | null>(null);
  const startedAudioRef = useRef(false);
  const finishedRevealRef = useRef(false);
  const hiShownRef = useRef(false);

  // Skating state: spin twirl & snow spray trail
  const spinImpulseRef = useRef(0);
  const skateDistRef = useRef(0);
  const wakeAccumRef = useRef(0);
  const customHomeRef = useRef(new THREE.Vector3(...initialHome));
  const cameoTimerRef = useRef(10.5);
  const cameoStageRef = useRef<CameoStage>('idle');
  const cameoProgressRef = useRef(0);
  const greetedThisVisitRef = useRef(false);

  const camForward = useMemo(() => new THREE.Vector3(), []);
  const camRight = useMemo(() => new THREE.Vector3(), []);
  const camUp = useMemo(() => new THREE.Vector3(), []);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const prevPos = useMemo(() => new THREE.Vector3(...initialHome), [initialHome]);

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

  const handlePenguinClick = useCallback(() => {
    if (phase !== 'revealed') return;
    spinImpulseRef.current = 1;
    const px = rootRef.current?.position.x ?? customHomeRef.current.x;
    const pz = rootRef.current?.position.z ?? customHomeRef.current.z;
    onSparkleBurst([px, getSnowSurfaceY(px, pz) + 0.12, pz], 'snow');
    if (cameoStageRef.current === 'idle') {
      cameoStageRef.current = 'to_snowman';
      cameoProgressRef.current = 0;
      greetedThisVisitRef.current = false;
    }
  }, [onSparkleBurst, phase]);

  const handlePenguinDrop = useCallback(
    (pos: [number, number, number]) => {
      const groundY = getSnowSurfaceY(pos[0], pos[2]);
      customHomeRef.current.set(pos[0], groundY, pos[2]);
      cameoStageRef.current = 'idle';
      cameoProgressRef.current = 0;
      cameoTimerRef.current = 14 + Math.random() * 6;
      onSnowWake([pos[0], groundY + 0.06, pos[2]]);

      if (Math.hypot(pos[0] - snowmanTargetX, pos[2] - snowmanTargetZ) < 1.35) {
        onGreetSnowman();
      }
    },
    [onGreetSnowman, onSnowWake, snowmanTargetX, snowmanTargetZ]
  );

  const { positionRef: dragPosRef, isDragging, handlePointerDown } = useGroundDrag({
    enabled: phase === 'revealed',
    initialPosition: initialHome,
    minRadiusFromTree: 0.58,
    maxRadius: 3.45,
    onDragStateChange,
    onClick: handlePenguinClick,
    onDrop: handlePenguinDrop,
  });

  useEffect(() => {
    if (phase === 'penguin_entering') {
      actStartMsRef.current = performance.now();
      startedAudioRef.current = false;
      finishedRevealRef.current = false;
      hiShownRef.current = false;
      const startY = getSnowSurfaceY(initialHome[0], initialHome[2]);
      customHomeRef.current.set(initialHome[0], startY, initialHome[2]);
      dragPosRef.current.set(initialHome[0], startY, initialHome[2]);
    }
  }, [dragPosRef, initialHome, phase]);

  useEffect(() => {
    if (phase === 'revealed' && !isDragging) {
      document.body.style.cursor = hovered ? 'grab' : 'auto';
    } else if (!isDragging) {
      document.body.style.cursor = 'auto';
    }
    return () => {
      if (!isDragging) document.body.style.cursor = 'auto';
    };
  }, [hovered, isDragging, phase]);

  useFrame((state, delta) => {
    const root = rootRef.current;
    const tilt = bodyTiltRef.current;
    if (!root || !tilt) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (phase === 'loading' || phase === 'curtains_closed') {
      root.visible = false;
      openProgressRef.current = 0;
      tugStrengthRef.current = 0;
      return;
    }

    root.visible = true;

    // --- ACT 1: ENTER -> WAVE ("Hi!") -> DRAG CURTAIN OPEN ---
    if (phase === 'penguin_entering' || phase === 'curtains_opening') {
      if (actStartMsRef.current === null) {
        actStartMsRef.current = performance.now();
      }
      const elapsed = (performance.now() - actStartMsRef.current) / 1000;

      const persp = camera as THREE.PerspectiveCamera;
      const dist = 1.35;
      const fovRad = THREE.MathUtils.degToRad(persp.fov || 42);
      const aspect = size.width / Math.max(1, size.height);
      const halfH = dist * Math.tan(fovRad * 0.5);
      const halfW = halfH * aspect;

      camera.getWorldDirection(camForward);
      camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

      const scaleOnCurtain = Math.min(0.44, Math.max(0.30, halfW * 0.34));
      const worldScale = 0.84;

      const curtainBase = tempPos
        .copy(camera.position)
        .addScaledVector(camForward, dist)
        .addScaledVector(camUp, -halfH * 0.68);

      if (elapsed < 1.15) {
        const u = easeOutCubic(elapsed / 1.15);
        const localX = THREE.MathUtils.lerp(-halfW - 0.36, -0.08, u);
        root.position.copy(curtainBase).addScaledVector(camRight, localX);
        root.position.y += Math.abs(Math.sin(elapsed * 12)) * 0.025;

        root.scale.setScalar(scaleOnCurtain);
        root.rotation.y = THREE.MathUtils.lerp(Math.PI * 0.44, 0.08, Math.max(0, (u - 0.65) / 0.35));
        tilt.rotation.z = Math.sin(elapsed * 12) * 0.12;
        tilt.rotation.x = 0.06;

        openProgressRef.current = 0;
        tugStrengthRef.current = 0;
      } else if (elapsed < 2.45) {
        const waveT = elapsed - 1.15;
        root.position.copy(curtainBase).addScaledVector(camRight, -0.08);
        root.position.y += Math.abs(Math.sin(waveT * 5.2)) * 0.04;

        root.scale.setScalar(scaleOnCurtain);
        root.rotation.y = lerpAngle(root.rotation.y, 0.04, Math.min(1, dt * 8));
        tilt.rotation.z = Math.sin(waveT * 10.5) * 0.18;
        tilt.rotation.x = -0.06 + Math.sin(waveT * 5.2) * 0.04;

        if (!hiShownRef.current) {
          hiShownRef.current = true;
          setShowHiBubble(true);
        }

        openProgressRef.current = 0;
        tugStrengthRef.current = 0;
      } else if (elapsed < 4.85) {
        if (hiShownRef.current) {
          hiShownRef.current = false;
          setShowHiBubble(false);
        }

        const dragU = (elapsed - 2.45) / 2.4;
        const openEase = easeInOutCubic(dragU);
        openProgressRef.current = openEase;
        tugStrengthRef.current = Math.sin(Math.min(1, dragU * 1.4) * Math.PI) * 0.65;

        if (!startedAudioRef.current && openEase >= 0.08) {
          startedAudioRef.current = true;
          onCurtainsStartOpening();
        }

        const seamLocalX = (0.008 - 1.1 * openEase) * 1.08 * halfW;
        const dragPos = curtainBase
          .clone()
          .addScaledVector(camRight, Math.max(-halfW * 0.88, seamLocalX - 0.07));

        if (dragU < 0.62) {
          root.position.copy(dragPos);
          root.position.y += Math.abs(Math.sin(elapsed * 11)) * 0.022;
          root.scale.setScalar(scaleOnCurtain);
          root.rotation.y = lerpAngle(root.rotation.y, Math.PI * 0.42, Math.min(1, dt * 8));
          tilt.rotation.z = 0.14 + Math.sin(elapsed * 12) * 0.09;
          tilt.rotation.x = -0.04;
        } else {
          const landU = easeInOutCubic((dragU - 0.62) / 0.38);
          const openAt62 = easeInOutCubic(0.62);
          const seamAt62 = (0.008 - 1.1 * openAt62) * 1.08 * halfW;
          const handoffStart = curtainBase
            .clone()
            .addScaledVector(camRight, Math.max(-halfW * 0.88, seamAt62 - 0.07));

          root.position.lerpVectors(handoffStart, customHomeRef.current, landU);
          root.position.y += Math.sin(landU * Math.PI) * 0.12;
          root.scale.setScalar(THREE.MathUtils.lerp(scaleOnCurtain, worldScale, landU));
          root.rotation.y = lerpAngle(root.rotation.y, 0.42, landU);
          tilt.rotation.z = Math.sin(elapsed * 10) * 0.08 * (1 - landU);
          tilt.rotation.x = THREE.MathUtils.lerp(-0.04, 0.02, landU);
        }
      } else {
        openProgressRef.current = 1;
        tugStrengthRef.current = 0;
        root.position.copy(customHomeRef.current);
        root.position.y = getSnowSurfaceY(root.position.x, root.position.z);
        root.scale.setScalar(worldScale);
        if (hiShownRef.current) {
          hiShownRef.current = false;
          setShowHiBubble(false);
        }
        if (!finishedRevealRef.current) {
          finishedRevealRef.current = true;
          onRevealComplete();
        }
      }
      return;
    }

    // --- ACT 2: GROUND-LOCKED ICE SKATING WHEN DRAGGING ---
    root.scale.setScalar(0.84);
    if (isDragging) {
      prevPos.copy(root.position);
      root.position.x = THREE.MathUtils.lerp(root.position.x, dragPosRef.current.x, 0.38);
      root.position.z = THREE.MathUtils.lerp(root.position.z, dragPosRef.current.z, 0.38);
      // Stay planted on the snow surface — never hover in mid-air
      root.position.y = getSnowSurfaceY(root.position.x, root.position.z);

      const dx = root.position.x - prevPos.x;
      const dz = root.position.z - prevPos.z;
      const stepDist = Math.hypot(dx, dz);
      skateDistRef.current += stepDist;
      wakeAccumRef.current += stepDist;

      if (stepDist > 0.002) {
        const heading = Math.atan2(dx, dz);
        root.rotation.y = lerpAngle(root.rotation.y, heading, Math.min(1, dt * 11));
        const speedLean = Math.min(0.2, stepDist * 4.5);
        tilt.rotation.x = THREE.MathUtils.lerp(tilt.rotation.x, speedLean, dt * 10);
        tilt.rotation.z = Math.sin(skateDistRef.current * 4.5) * 0.14;
      } else {
        tilt.rotation.x = THREE.MathUtils.lerp(tilt.rotation.x, 0.02, dt * 8);
        tilt.rotation.z = THREE.MathUtils.lerp(tilt.rotation.z, 0, dt * 8);
      }

      if (wakeAccumRef.current > 0.24) {
        wakeAccumRef.current = 0;
        const dirX = stepDist > 0.0001 ? dx / stepDist : 0;
        const dirZ = stepDist > 0.0001 ? dz / stepDist : 1;
        onSnowWake([
          root.position.x - dirX * 0.18,
          root.position.y + 0.05,
          root.position.z - dirZ * 0.18,
        ]);
      }
      return;
    }

    // --- ACT 3: REVEALED ICE-SKATING IDLE & CAMEO SLALOMS ---
    spinImpulseRef.current = Math.max(0, spinImpulseRef.current - dt * 1.15);
    const spinOffset = easeInOutCubic(1 - spinImpulseRef.current) * Math.PI * 2;
    const isSpinning = spinImpulseRef.current > 0.001;

    if (cameoStageRef.current === 'idle') {
      cameoTimerRef.current -= dt;
      root.position.x = THREE.MathUtils.lerp(root.position.x, customHomeRef.current.x, dt * 6);
      root.position.z = THREE.MathUtils.lerp(root.position.z, customHomeRef.current.z, dt * 6);
      root.position.y = getSnowSurfaceY(root.position.x, root.position.z);
      dragPosRef.current.copy(root.position);

      const baseIdleRot = 0.42 + Math.sin(t * 0.7) * 0.15;
      root.rotation.y = isSpinning
        ? baseIdleRot + spinOffset
        : lerpAngle(root.rotation.y, baseIdleRot, dt * 3);
      tilt.rotation.z = Math.sin(t * 1.5) * 0.045;
      tilt.rotation.x = Math.sin(t * 1.1) * 0.02;

      if (cameoTimerRef.current <= 0) {
        cameoStageRef.current = 'to_snowman';
        cameoProgressRef.current = 0;
        greetedThisVisitRef.current = false;
      }
      return;
    }

    const skateStep = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      duration: number,
      next: CameoStage
    ): boolean => {
      cameoProgressRef.current += dt / duration;
      const p = Math.min(1, cameoProgressRef.current);
      const u = easeInOutCubic(p);

      prevPos.copy(root.position);

      // Add a graceful figure-skate S-curve carve perpendicular to the travel line
      const dirX = to.x - from.x;
      const dirZ = to.z - from.z;
      const len = Math.max(0.01, Math.hypot(dirX, dirZ));
      const perpX = -dirZ / len;
      const perpZ = dirX / len;
      const slalom = Math.sin(p * Math.PI * 2) * 0.24 * Math.sin(p * Math.PI);

      root.position.x = THREE.MathUtils.lerp(from.x, to.x, u) + perpX * slalom;
      root.position.z = THREE.MathUtils.lerp(from.z, to.z, u) + perpZ * slalom;
      root.position.y = getSnowSurfaceY(root.position.x, root.position.z);
      dragPosRef.current.copy(root.position);

      const dx = root.position.x - prevPos.x;
      const dz = root.position.z - prevPos.z;
      const stepDist = Math.hypot(dx, dz);
      skateDistRef.current += stepDist;
      wakeAccumRef.current += stepDist;

      if (stepDist > 0.0005) {
        const heading = Math.atan2(dx, dz);
        root.rotation.y = isSpinning
          ? heading + spinOffset
          : lerpAngle(root.rotation.y, heading, dt * 8);
      }

      // Carving edge lean synced to the slalom curve
      tilt.rotation.z = Math.cos(p * Math.PI * 2) * 0.16;
      tilt.rotation.x = 0.09;

      if (wakeAccumRef.current > 0.34) {
        wakeAccumRef.current = 0;
        onSnowWake([root.position.x, root.position.y + 0.05, root.position.z]);
      }

      if (p >= 1) {
        cameoStageRef.current = next;
        cameoProgressRef.current = 0;
        return true;
      }
      return false;
    };

    if (cameoStageRef.current === 'to_snowman') {
      skateStep(customHomeRef.current, snowmanVisitPos, 3.6, 'greet');
    } else if (cameoStageRef.current === 'greet') {
      cameoProgressRef.current += dt / 2.6;
      const p = Math.min(1, cameoProgressRef.current);
      root.position.x = snowmanVisitPos.x;
      root.position.z = snowmanVisitPos.z;
      root.position.y = getSnowSurfaceY(root.position.x, root.position.z);
      dragPosRef.current.copy(root.position);

      // Smooth 360-degree celebratory figure-skate twirl right on the snow, then face snowman
      const toSnowmanYaw = Math.atan2(
        snowmanTargetX - snowmanVisitPos.x,
        snowmanTargetZ - snowmanVisitPos.z
      );
      const twirl = easeInOutCubic(Math.min(1, p * 1.45)) * Math.PI * 2;
      root.rotation.y = toSnowmanYaw + twirl;
      tilt.rotation.z = Math.sin(p * Math.PI * 3) * 0.11;
      tilt.rotation.x = -Math.sin(p * Math.PI) * 0.08;

      if (!greetedThisVisitRef.current && p > 0.25) {
        greetedThisVisitRef.current = true;
        onGreetSnowman();
        onSparkleBurst([snowmanTargetX - 0.35, 0.75, snowmanTargetZ + 0.3], 'snow');
      }
      if (p >= 1) {
        cameoStageRef.current = 'to_center';
        cameoProgressRef.current = 0;
      }
    } else if (cameoStageRef.current === 'to_center') {
      skateStep(snowmanVisitPos, CENTER_PAUSE_POS, 2.5, 'to_home');
    } else if (cameoStageRef.current === 'to_home') {
      if (skateStep(CENTER_PAUSE_POS, customHomeRef.current, 2.4, 'idle')) {
        cameoTimerRef.current = 15 + Math.random() * 6;
      }
    }
  });

  return (
    <group
      ref={rootRef}
      onPointerOver={(e) => {
        if (phase !== 'revealed') return;
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onPointerDown={handlePointerDown}
    >
      <group ref={bodyTiltRef}>
        <primitive object={clonedScene} />
      </group>

      {showHiBubble && phase === 'penguin_entering' && (
        <Html position={[0.02, 1.48, 0]} center zIndexRange={[50, 0]}>
          <div className="animate-bubble-pop pointer-events-none relative whitespace-nowrap rounded-2xl border-2 border-[#e5c488] bg-[#fffaf0] px-5 py-2 font-serif text-2xl font-bold tracking-wide text-[#3b0f14] shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
            Hi!
            <span className="absolute -bottom-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-[#e5c488] bg-[#fffaf0]" />
          </div>
        </Html>
      )}
    </group>
  );
}

useGLTF.preload(PENGUIN_GLB);
