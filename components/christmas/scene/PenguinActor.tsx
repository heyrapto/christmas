'use client';

import { Html, useGLTF } from '@react-three/drei';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ExperiencePhase } from '../types';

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
}

type CameoStage = 'idle' | 'to_snowman' | 'greet' | 'to_center' | 'to_home';

const DESKTOP_HOME_POS = new THREE.Vector3(-1.75, 0, 1.38);
const MOBILE_HOME_POS = new THREE.Vector3(-1.12, 0, 1.62);
const DESKTOP_SNOWMAN_VISIT = new THREE.Vector3(1.38, 0, 1.12);
const MOBILE_SNOWMAN_VISIT = new THREE.Vector3(0.75, 0, 1.32);
const CENTER_PAUSE_POS = new THREE.Vector3(-0.18, 0, 1.85);

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Cute 3D penguin character that:
 * 1. Enters from the left in front of the closed curtains
 * 2. Waves to the visitor with a "Hi!" bubble above its head
 * 3. Smoothly drags the velvet curtain open from the center seam
 * 4. Hops onto the snowy foreground and later visits the snowman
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
}: PenguinActorProps) {
  const homePos = isCompactViewport ? MOBILE_HOME_POS : DESKTOP_HOME_POS;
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
  const hopImpulseRef = useRef(0);
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  // Cameo walk state machine
  const cameoTimerRef = useRef(10.5);
  const cameoStageRef = useRef<CameoStage>('idle');
  const cameoProgressRef = useRef(0);
  const greetedThisVisitRef = useRef(false);

  // Reusable math vectors
  const camForward = useMemo(() => new THREE.Vector3(), []);
  const camRight = useMemo(() => new THREE.Vector3(), []);
  const camUp = useMemo(() => new THREE.Vector3(), []);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const prevPos = useMemo(() => new THREE.Vector3(-5, 0, 3), []);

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
    if (phase === 'penguin_entering') {
      actStartMsRef.current = performance.now();
      startedAudioRef.current = false;
      finishedRevealRef.current = false;
      hiShownRef.current = false;
    }
  }, [phase]);

  useEffect(() => {
    document.body.style.cursor = hovered && phase === 'revealed' ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered, phase]);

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

      // Penguin walks at dist = 1.35 (safely 0.50 units in front of curtainDist = 1.85)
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

      // 1) Enter from left edge to just left of center (0.0s -> 1.15s)
      if (elapsed < 1.15) {
        const u = easeOutCubic(elapsed / 1.15);
        const localX = THREE.MathUtils.lerp(-halfW - 0.36, -0.08, u);
        root.position.copy(curtainBase).addScaledVector(camRight, localX);
        root.position.y += Math.abs(Math.sin(elapsed * 12)) * 0.03;

        root.scale.setScalar(scaleOnCurtain);
        root.rotation.y = THREE.MathUtils.lerp(Math.PI * 0.44, 0.08, Math.max(0, (u - 0.65) / 0.35));
        tilt.rotation.z = Math.sin(elapsed * 14) * 0.13;
        tilt.rotation.x = 0.06;

        openProgressRef.current = 0;
        tugStrengthRef.current = 0;
      }
      // 2) Turn to visitor, wave cheerfully & pop "Hi!" bubble (1.15s -> 2.45s)
      else if (elapsed < 2.45) {
        const waveT = elapsed - 1.15;
        root.position.copy(curtainBase).addScaledVector(camRight, -0.08);
        root.position.y += Math.abs(Math.sin(waveT * 5.2)) * 0.045;

        root.scale.setScalar(scaleOnCurtain);
        root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, 0.04, Math.min(1, dt * 8));
        // Cheerful waving tilt & bounce
        tilt.rotation.z = Math.sin(waveT * 10.5) * 0.18;
        tilt.rotation.x = -0.06 + Math.sin(waveT * 5.2) * 0.04;

        if (!hiShownRef.current) {
          hiShownRef.current = true;
          setShowHiBubble(true);
        }

        openProgressRef.current = 0;
        tugStrengthRef.current = 0;
      }
      // 3) Grab left curtain inner edge & drag it smoothly open toward left (2.45s -> 4.85s)
      else if (elapsed < 4.85) {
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

        // Exact projected camera-space X of the left curtain's inner edge at dist = 1.35
        const seamLocalX = (0.008 - 1.1 * openEase) * 1.08 * halfW;
        const dragPos = curtainBase
          .clone()
          .addScaledVector(camRight, Math.max(-halfW * 0.88, seamLocalX - 0.07));

        // First 62%: penguin actively pulls leftward along the seam; final 38%: steps smoothly onto snow homePos
        if (dragU < 0.62) {
          root.position.copy(dragPos);
          root.position.y += Math.abs(Math.sin(elapsed * 11)) * 0.028;
          root.scale.setScalar(scaleOnCurtain);
          // Face toward the curtain seam (+X) while leaning back leftward to pull!
          root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, Math.PI * 0.42, Math.min(1, dt * 8));
          tilt.rotation.z = 0.14 + Math.sin(elapsed * 12) * 0.09;
          tilt.rotation.x = -0.04;
        } else {
          const landU = easeInOutCubic((dragU - 0.62) / 0.38);
          // Compute exact dragPos at dragU = 0.62 as anchor so handoff has zero discontinuity
          const openAt62 = easeInOutCubic(0.62);
          const seamAt62 = (0.008 - 1.1 * openAt62) * 1.08 * halfW;
          const handoffStart = curtainBase
            .clone()
            .addScaledVector(camRight, Math.max(-halfW * 0.88, seamAt62 - 0.07));

          root.position.lerpVectors(handoffStart, homePos, landU);
          root.position.y += Math.sin(landU * Math.PI) * 0.14;
          root.scale.setScalar(THREE.MathUtils.lerp(scaleOnCurtain, worldScale, landU));
          root.rotation.y = THREE.MathUtils.lerp(Math.PI * 0.42, 0.42, landU);
          tilt.rotation.z = Math.sin(elapsed * 10) * 0.08 * (1 - landU);
          tilt.rotation.x = THREE.MathUtils.lerp(-0.04, 0.02, landU);
        }
      } else {
        openProgressRef.current = 1;
        tugStrengthRef.current = 0;
        root.position.copy(homePos);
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

    // --- ACT 2: REVEALED IDLE & CAMEO STROLLS ---
    root.scale.setScalar(0.84);
    hopImpulseRef.current = Math.max(0, hopImpulseRef.current - dt * 1.6);
    const clickHop = Math.sin(hopImpulseRef.current * Math.PI * 2) * hopImpulseRef.current * 0.16;

    if (cameoStageRef.current === 'idle') {
      cameoTimerRef.current -= dt;
      root.position.lerp(homePos, dt * 4);
      root.position.y = Math.max(0, clickHop);

      const targetRot = 0.42 + Math.sin(t * 0.7) * 0.18;
      root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetRot, dt * 3);
      tilt.rotation.z = Math.sin(t * 1.6) * 0.035;
      tilt.rotation.x = Math.sin(t * 1.1) * 0.02;

      if (cameoTimerRef.current <= 0) {
        cameoStageRef.current = 'to_snowman';
        cameoProgressRef.current = 0;
        greetedThisVisitRef.current = false;
      }
      return;
    }

    const walkStep = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      duration: number,
      next: CameoStage
    ): boolean => {
      cameoProgressRef.current += dt / duration;
      const p = Math.min(1, cameoProgressRef.current);
      const u = easeInOutCubic(p);

      prevPos.copy(root.position);
      root.position.lerpVectors(from, to, u);
      root.position.y = Math.abs(Math.sin(t * 10.5)) * 0.045 + Math.max(0, clickHop);

      const dx = root.position.x - prevPos.x;
      const dz = root.position.z - prevPos.z;
      if (dx * dx + dz * dz > 0.00001) {
        const heading = Math.atan2(dx, dz);
        root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, heading, dt * 7);
      }

      tilt.rotation.z = Math.sin(t * 13) * 0.13;
      tilt.rotation.x = 0.06;

      if (p >= 1) {
        cameoStageRef.current = next;
        cameoProgressRef.current = 0;
        return true;
      }
      return false;
    };

    if (cameoStageRef.current === 'to_snowman') {
      walkStep(homePos, snowmanVisitPos, 3.8, 'greet');
    } else if (cameoStageRef.current === 'greet') {
      cameoProgressRef.current += dt / 2.6;
      const p = Math.min(1, cameoProgressRef.current);
      root.position.copy(snowmanVisitPos);

      const toSnowmanYaw = Math.atan2(
        snowmanTargetX - snowmanVisitPos.x,
        snowmanTargetZ - snowmanVisitPos.z
      );
      root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, toSnowmanYaw, dt * 6);
      root.position.y = Math.abs(Math.sin(p * Math.PI * 3)) * 0.12;
      tilt.rotation.z = Math.sin(p * Math.PI * 4) * 0.1;

      if (!greetedThisVisitRef.current && p > 0.25) {
        greetedThisVisitRef.current = true;
        onGreetSnowman();
        onSparkleBurst([snowmanTargetX - 0.35, 0.9, snowmanTargetZ + 0.3], 'snow');
      }
      if (p >= 1) {
        cameoStageRef.current = 'to_center';
        cameoProgressRef.current = 0;
      }
    } else if (cameoStageRef.current === 'to_center') {
      walkStep(snowmanVisitPos, CENTER_PAUSE_POS, 2.4, 'to_home');
    } else if (cameoStageRef.current === 'to_home') {
      if (walkStep(CENTER_PAUSE_POS, homePos, 2.3, 'idle')) {
        cameoTimerRef.current = 15 + Math.random() * 6;
      }
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    if (phase !== 'revealed' || !pointerDownPos.current) return;
    const dx = e.clientX - pointerDownPos.current.x;
    const dy = e.clientY - pointerDownPos.current.y;
    pointerDownPos.current = null;
    if (Math.hypot(dx, dy) > 8) return;

    e.stopPropagation();
    hopImpulseRef.current = 1;
    onSparkleBurst([rootRef.current?.position.x ?? -1.75, 0.55, rootRef.current?.position.z ?? 1.38], 'snow');
    if (cameoStageRef.current === 'idle') {
      cameoStageRef.current = 'to_snowman';
      cameoProgressRef.current = 0;
      greetedThisVisitRef.current = false;
    }
  };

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
      onPointerUp={handleClick}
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
