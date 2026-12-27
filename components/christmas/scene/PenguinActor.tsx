'use client';

import { Html, useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ExperiencePhase } from '../types';
import { SceneLayout } from './responsiveLayout';
import { ScenePhysicsWorld } from './scenePhysics';
import { getSnowSurfaceY } from './snowSurface';
import { useGroundDrag } from './useGroundDrag';

const PENGUIN_GLB = '/pixellabs-cute-penguin-5764.glb';

interface PenguinActorProps {
  phase: ExperiencePhase;
  layout: SceneLayout;
  physicsWorldRef: React.MutableRefObject<ScenePhysicsWorld>;
  openProgressRef: React.MutableRefObject<number>;
  tugStrengthRef: React.MutableRefObject<number>;
  speechText: string | null;
  onCurtainsStartOpening: () => void;
  onRevealComplete: () => void;
  onGreetSnowman: () => void;
  onMeetSnowman: () => void;
  onSparkleBurst: (point: [number, number, number], palette?: 'snow' | 'gold') => void;
  onSnowWake: (point: [number, number, number]) => void;
  onDragStateChange: (dragging: boolean) => void;
}

type CameoStage = 'cruising' | 'to_snowman' | 'greet' | 'to_loop' | 'free';

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

function lerpAngle(current: number, target: number, alpha: number) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/**
 * Cute 3D ice-skating penguin character that:
 * 1. Glides in on its ice skates (carving S-arcs + leaving snow wake), waves with "Hi!", and skates back pulling the curtains open
 * 2. Participates in real physics collisions (bonking off the tree vs. sliding/spinning presents)
 * 3. Converses with the snowman via speech bubbles whenever they meet
 */
export function PenguinActor({
  phase,
  layout,
  physicsWorldRef,
  openProgressRef,
  tugStrengthRef,
  speechText,
  onCurtainsStartOpening,
  onRevealComplete,
  onGreetSnowman,
  onMeetSnowman,
  onSparkleBurst,
  onSnowWake,
  onDragStateChange,
}: PenguinActorProps) {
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
  const openWakeAccumRef = useRef(0);

  // Skating & cameo state
  const spinImpulseRef = useRef(0);
  const skateDistRef = useRef(0);
  const wakeAccumRef = useRef(0);
  const customHomeRef = useRef(new THREE.Vector3(...layout.penguinHome));
  const hasUserMovedRef = useRef(false);
  const cameoTimerRef = useRef(10);
  const cameoStageRef = useRef<CameoStage>('to_loop');
  const cameoProgressRef = useRef(0);
  const greetedThisVisitRef = useRef(false);
  const coastingRef = useRef(false);

  // Continuous skating loop state
  const loopThetaRef = useRef(0);
  const cruiseInitializedRef = useRef(false);
  const stageNeedsPrepareRef = useRef(true);
  const stageStartRef = useRef(new THREE.Vector3());
  const stageTargetRef = useRef(new THREE.Vector3());
  const stageTargetThetaRef = useRef(0);
  const stageDurationRef = useRef(1.5);

  const camForward = useMemo(() => new THREE.Vector3(), []);
  const camRight = useMemo(() => new THREE.Vector3(), []);
  const camUp = useMemo(() => new THREE.Vector3(), []);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const prevOpenPos = useRef(new THREE.Vector3());

  const snowmanVisitVec = useMemo(
    () => new THREE.Vector3(...layout.snowmanVisitPos),
    [layout.snowmanVisitPos]
  );

  // Elliptical patrol path around the clearing, shifted away from the snowman so
  // the penguin can skate laps without clipping the tree, snowman, or playfield edge.
  const skatingLoop = useMemo(() => {
    const playRadius = layout.maxPlayRadius;
    const snowmanX = layout.snowmanPos[0];
    return {
      cx: Math.max(-0.55, Math.min(-0.15, -snowmanX * 0.28)),
      cz: -playRadius * 0.04,
      rx: playRadius * 0.56,
      rz: playRadius * 0.48,
    };
  }, [layout.maxPlayRadius, layout.snowmanPos]);

  const thetaOfLoopPoint = useCallback(
    (x: number, z: number) =>
      Math.atan2(
        (z - skatingLoop.cz) / skatingLoop.rz,
        (x - skatingLoop.cx) / skatingLoop.rx
      ),
    [skatingLoop]
  );

  const setLoopPoint = useCallback(
    (theta: number, out: THREE.Vector3) => {
      const x = skatingLoop.cx + skatingLoop.rx * Math.cos(theta);
      const z = skatingLoop.cz + skatingLoop.rz * Math.sin(theta);
      return out.set(x, getSnowSurfaceY(x, z), z);
    },
    [skatingLoop]
  );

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

  // Keep penguin home & collider proportional on resize unless user placed penguin elsewhere
  useEffect(() => {
    physicsWorldRef.current.penguin.radius = 0.36 * layout.penguinScale;
    if (!hasUserMovedRef.current) {
      customHomeRef.current.set(...layout.penguinHome);
      if (phase !== 'revealed') {
        physicsWorldRef.current.penguin.x = layout.penguinHome[0];
        physicsWorldRef.current.penguin.z = layout.penguinHome[2];
      }
    }
  }, [layout.penguinHome, layout.penguinScale, phase, physicsWorldRef]);

  const handlePenguinClick = useCallback(() => {
    if (phase !== 'revealed') return;
    spinImpulseRef.current = 1;
    const p = physicsWorldRef.current.penguin;
    onSparkleBurst([p.x, getSnowSurfaceY(p.x, p.z) + 0.14, p.z], 'snow');
    if (cameoStageRef.current === 'cruising') {
      cameoStageRef.current = 'to_snowman';
      cameoProgressRef.current = 0;
      greetedThisVisitRef.current = false;
      stageNeedsPrepareRef.current = true;
    }
  }, [onSparkleBurst, phase, physicsWorldRef]);

  const handlePenguinDrop = useCallback(
    (pos: [number, number, number], vel: [number, number]) => {
      const p = physicsWorldRef.current.penguin;
      p.isDragging = false;
      hasUserMovedRef.current = true;
      cameoStageRef.current = 'free';
      cameoProgressRef.current = 0;
      stageNeedsPrepareRef.current = false;
      cameoTimerRef.current = 14 + Math.random() * 6;

      // Preserve flick/fling momentum so penguin coasts on skates and collides with gifts/tree
      const flingSpeed = Math.hypot(vel[0], vel[1]);
      if (flingSpeed > 0.35) {
        p.vx = vel[0];
        p.vz = vel[1];
        coastingRef.current = true;
      } else {
        p.vx = 0;
        p.vz = 0;
        coastingRef.current = false;
        customHomeRef.current.set(p.x, getSnowSurfaceY(p.x, p.z), p.z);
        onSnowWake([p.x, getSnowSurfaceY(p.x, p.z) + 0.06, p.z]);
      }

      if (Math.hypot(p.x - layout.snowmanPos[0], p.z - layout.snowmanPos[2]) < 1.38) {
        onGreetSnowman();
        onMeetSnowman();
      }
    },
    [layout.snowmanPos, onGreetSnowman, onMeetSnowman, onSnowWake, physicsWorldRef]
  );

  const { positionRef: dragPosRef, velocityRef, isDragging, handlePointerDown, cancelDrag } =
    useGroundDrag({
      enabled: phase === 'revealed',
      initialPosition: layout.penguinHome,
      maxRadius: layout.maxPlayRadius,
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
      hasUserMovedRef.current = false;
      openWakeAccumRef.current = 0;
      customHomeRef.current.set(...layout.penguinHome);
      dragPosRef.current.set(...layout.penguinHome);
      physicsWorldRef.current.penguin.x = layout.penguinHome[0];
      physicsWorldRef.current.penguin.z = layout.penguinHome[2];
      physicsWorldRef.current.penguin.vx = 0;
      physicsWorldRef.current.penguin.vz = 0;
      cameoStageRef.current = 'to_loop';
      cameoProgressRef.current = 0;
      stageNeedsPrepareRef.current = true;
      cruiseInitializedRef.current = false;
      coastingRef.current = false;
      spinImpulseRef.current = 0;
      cameoTimerRef.current = 9 + Math.random() * 3;
    }
  }, [dragPosRef, layout.penguinHome, phase, physicsWorldRef]);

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
    const animDt = Math.min(delta, 0.12);
    const t = state.clock.elapsedTime;
    const pBody = physicsWorldRef.current.penguin;

    if (phase === 'loading' || phase === 'curtains_closed') {
      root.visible = false;
      openProgressRef.current = 0;
      tugStrengthRef.current = 0;
      return;
    }

    root.visible = true;

    // --- ACT 1: ICE-SKATING ENTRANCE -> WAVE ("Hi!") -> SKATE-PULL CURTAIN OPEN ---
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

      const scaleOnCurtain = Math.min(0.42, Math.max(0.24, halfW * 0.34));
      const worldScale = layout.penguinScale;

      const curtainBase = tempPos
        .copy(camera.position)
        .addScaledVector(camForward, dist)
        .addScaledVector(camUp, -halfH * 0.68);

      // 1) 0.0s -> 1.65s: True figure-skate S-carve glide in from the left (carving edge lean + snow wake!)
      if (elapsed < 1.65) {
        const u = easeOutCubic(elapsed / 1.65);
        const localX = THREE.MathUtils.lerp(-halfW - 0.38, -0.07, u);
        const carveWave = Math.sin(u * Math.PI * 2.5);
        const carveY = carveWave * 0.045 * (1 - u * 0.5);

        prevOpenPos.current.copy(root.position);
        root.position.copy(curtainBase).addScaledVector(camRight, localX);
        root.position.y += carveY;
        root.scale.setScalar(scaleOnCurtain);

        const strideLean = Math.cos(u * Math.PI * 2.5) * 0.24 * (1 - u * 0.5);
        const stopSpin = u > 0.72 ? easeInOutCubic((u - 0.72) / 0.28) : 0;
        root.rotation.y = THREE.MathUtils.lerp(Math.PI * 0.44, 0.05, stopSpin);
        tilt.rotation.z = strideLean;
        tilt.rotation.x = THREE.MathUtils.lerp(0.14, -0.08, stopSpin);

        if (elapsed > 0.1) {
          const moved = root.position.distanceTo(prevOpenPos.current);
          openWakeAccumRef.current += moved;
          if (openWakeAccumRef.current > 0.12) {
            openWakeAccumRef.current = 0;
            onSnowWake([root.position.x - 0.08, root.position.y + 0.03, root.position.z]);
          }
        }

        openProgressRef.current = 0;
        tugStrengthRef.current = 0;
      }
      // 2) 1.65s -> 2.95s: Wave & pop "Hi!" bubble
      else if (elapsed < 2.95) {
        const waveT = elapsed - 1.65;
        root.position.copy(curtainBase).addScaledVector(camRight, -0.07);
        root.scale.setScalar(scaleOnCurtain);
        root.rotation.y = lerpAngle(root.rotation.y, 0.04, Math.min(1, dt * 8));
        tilt.rotation.z = Math.sin(waveT * 10.5) * 0.18;
        tilt.rotation.x = -0.05 + Math.sin(waveT * 5.2) * 0.04;

        if (!hiShownRef.current) {
          hiShownRef.current = true;
          setShowHiBubble(true);
        }

        openProgressRef.current = 0;
        tugStrengthRef.current = 0;
      }
      // 3) 2.95s -> 5.35s: Lean back on skates pulling curtain open, then carve sweeping skate arc onto the snow floor
      else if (elapsed < 5.35) {
        if (hiShownRef.current) {
          hiShownRef.current = false;
          setShowHiBubble(false);
        }

        const dragU = (elapsed - 2.95) / 2.4;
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

        prevOpenPos.current.copy(root.position);

        if (dragU < 0.62) {
          // Gliding backward on skates leaning away from the curtain pull
          root.position.copy(dragPos);
          root.scale.setScalar(scaleOnCurtain);
          root.rotation.y = lerpAngle(root.rotation.y, Math.PI * 0.42, Math.min(1, dt * 8));
          tilt.rotation.z = 0.18 + Math.sin(elapsed * 8) * 0.08;
          tilt.rotation.x = -0.08;
        } else {
          // Sweeping skate carve down onto the snow clearing (grounded arc instead of vertical hop)
          const skateU = easeInOutCubic((dragU - 0.62) / 0.38);
          const openAt62 = easeInOutCubic(0.62);
          const seamAt62 = (0.008 - 1.1 * openAt62) * 1.08 * halfW;
          const handoffStart = curtainBase
            .clone()
            .addScaledVector(camRight, Math.max(-halfW * 0.88, seamAt62 - 0.07));

          const targetHomeY = getSnowSurfaceY(customHomeRef.current.x, customHomeRef.current.z);
          root.position.lerpVectors(
            handoffStart,
            tempPos.set(customHomeRef.current.x, targetHomeY, customHomeRef.current.z),
            skateU
          );
          // Smooth horizontal S-arc carve while gliding to rest
          root.position.x -= Math.sin(skateU * Math.PI) * 0.28;
          root.scale.setScalar(THREE.MathUtils.lerp(scaleOnCurtain, worldScale, skateU));
          root.rotation.y = lerpAngle(root.rotation.y, 0.42, skateU);
          tilt.rotation.z = Math.sin(skateU * Math.PI * 2) * 0.18;
          tilt.rotation.x = THREE.MathUtils.lerp(0.12, 0.02, skateU);
        }

        const stepDist = root.position.distanceTo(prevOpenPos.current);
        openWakeAccumRef.current += stepDist;
        if (openWakeAccumRef.current > 0.16) {
          openWakeAccumRef.current = 0;
          onSnowWake([root.position.x, root.position.y + 0.04, root.position.z]);
        }
      } else {
        openProgressRef.current = 1;
        tugStrengthRef.current = 0;
        const homeY = getSnowSurfaceY(customHomeRef.current.x, customHomeRef.current.z);
        root.position.set(customHomeRef.current.x, homeY, customHomeRef.current.z);
        pBody.x = customHomeRef.current.x;
        pBody.z = customHomeRef.current.z;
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

    // --- ACT 2: PHYSICS-INTEGRATED DRAGGING, BONK RECOIL, & ICE-SKATE COASTING ---
    root.scale.setScalar(layout.penguinScale);

    // If penguin got bonked hard by the tree during drag, release drag so recoil plays out cleanly!
    if (isDragging && pBody.stunTimer > 0.15) {
      cancelDrag();
      pBody.isDragging = false;
      coastingRef.current = true;
      cameoStageRef.current = 'free';
      cameoProgressRef.current = 0;
    }

    if (isDragging && pBody.stunTimer <= 0) {
      pBody.isDragging = true;
      coastingRef.current = false;
      const prevX = pBody.x;
      const prevZ = pBody.z;
      const nextX = THREE.MathUtils.lerp(pBody.x, dragPosRef.current.x, 0.42);
      const nextZ = THREE.MathUtils.lerp(pBody.z, dragPosRef.current.z, 0.42);
      pBody.vx = (nextX - prevX) / Math.max(0.008, dt);
      pBody.vz = (nextZ - prevZ) / Math.max(0.008, dt);
      // Blend with instantaneous pointer velocity for crisp heavy impacts
      if (Math.hypot(velocityRef.current.vx, velocityRef.current.vz) > 0.4) {
        pBody.vx = pBody.vx * 0.4 + velocityRef.current.vx * 0.6;
        pBody.vz = pBody.vz * 0.4 + velocityRef.current.vz * 0.6;
      }
      pBody.x = nextX;
      pBody.z = nextZ;

      // Sync dragPosRef if physics pushed penguin out of a collider
      dragPosRef.current.x = pBody.x;
      dragPosRef.current.z = pBody.z;

      const speed = Math.hypot(pBody.vx, pBody.vz);
      skateDistRef.current += speed * dt;
      wakeAccumRef.current += speed * dt;

      if (speed > 0.12) {
        const heading = Math.atan2(pBody.vx, pBody.vz);
        pBody.heading = lerpAngle(pBody.heading, heading, Math.min(1, dt * 12));
        tilt.rotation.x = THREE.MathUtils.lerp(tilt.rotation.x, Math.min(0.22, speed * 0.045), dt * 10);
        tilt.rotation.z = Math.sin(skateDistRef.current * 4.5) * 0.14;
      } else {
        tilt.rotation.x = THREE.MathUtils.lerp(tilt.rotation.x, 0.02, dt * 8);
        tilt.rotation.z = THREE.MathUtils.lerp(tilt.rotation.z, 0, dt * 8);
      }

      const groundY = getSnowSurfaceY(pBody.x, pBody.z);
      root.position.set(pBody.x, groundY, pBody.z);
      root.rotation.y = pBody.heading;

      if (wakeAccumRef.current > 0.25) {
        wakeAccumRef.current = 0;
        onSnowWake([pBody.x, groundY + 0.04, pBody.z]);
      }
      return;
    }

    pBody.isDragging = false;

    // If a collision knocked the cruising penguin off its lap, play out recoil first.
    if (cameoStageRef.current === 'cruising' && pBody.stunTimer > 0) {
      cameoStageRef.current = 'free';
      coastingRef.current = true;
      cameoProgressRef.current = 0;
    }

    // Coasting after flick OR stunned bonk recoil off the Christmas tree / snowman
    const currentSpeed = Math.hypot(pBody.vx, pBody.vz);
    if (cameoStageRef.current === 'free' && (coastingRef.current || pBody.stunTimer > 0)) {
      pBody.x += pBody.vx * dt;
      pBody.z += pBody.vz * dt;
      const iceFriction = Math.exp(-3.1 * dt);
      pBody.vx *= iceFriction;
      pBody.vz *= iceFriction;

      // Clamp within snowy playfield
      const r = Math.hypot(pBody.x, pBody.z);
      if (r > layout.maxPlayRadius) {
        pBody.x = (pBody.x / r) * layout.maxPlayRadius;
        pBody.z = (pBody.z / r) * layout.maxPlayRadius;
        pBody.vx *= -0.4;
        pBody.vz *= -0.4;
      }

      const groundY = getSnowSurfaceY(pBody.x, pBody.z);
      root.position.set(pBody.x, groundY, pBody.z);

      if (pBody.stunTimer > 0) {
        // Dizzy rebound wobble after colliding with the heavy tree or snowman
        root.rotation.y = pBody.heading + Math.sin(pBody.stunTimer * 18) * 0.28;
        tilt.rotation.x = pBody.bonkTiltX;
        tilt.rotation.z = pBody.bonkTiltZ + Math.sin(pBody.stunTimer * 22) * 0.15;
      } else if (currentSpeed > 0.18) {
        const heading = Math.atan2(pBody.vx, pBody.vz);
        pBody.heading = lerpAngle(pBody.heading, heading, dt * 10);
        root.rotation.y = pBody.heading;
        tilt.rotation.x = Math.min(0.18, currentSpeed * 0.04);
        tilt.rotation.z = Math.sin(t * 7) * 0.12;
      }

      wakeAccumRef.current += currentSpeed * dt;
      if (wakeAccumRef.current > 0.24) {
        wakeAccumRef.current = 0;
        onSnowWake([pBody.x, groundY + 0.04, pBody.z]);
      }

      if (Math.hypot(pBody.vx, pBody.vz) <= 0.12 && pBody.stunTimer <= 0) {
        pBody.vx = 0;
        pBody.vz = 0;
        coastingRef.current = false;
        customHomeRef.current.set(pBody.x, groundY, pBody.z);
        dragPosRef.current.set(pBody.x, groundY, pBody.z);

        // Trigger snowman conversation if skated right up to snowman!
        if (Math.hypot(pBody.x - layout.snowmanPos[0], pBody.z - layout.snowmanPos[2]) < 1.42) {
          onGreetSnowman();
          onMeetSnowman();
        }

        // Once at rest, smoothly glide back onto the skating loop.
        cameoStageRef.current = 'to_loop';
        cameoProgressRef.current = 0;
        stageNeedsPrepareRef.current = true;
      }
      return;
    }

    // --- ACT 3: REVEALED CONTINUOUS SKATING LOOP & SNOWMAN CAMEOS ---
    if (cameoStageRef.current === 'free') {
      cameoStageRef.current = 'to_loop';
      cameoProgressRef.current = 0;
      stageNeedsPrepareRef.current = true;
    }

    spinImpulseRef.current = Math.max(0, spinImpulseRef.current - dt * 1.15);
    const spinOffset = easeInOutCubic(1 - spinImpulseRef.current) * Math.PI * 2;
    const isSpinning = spinImpulseRef.current > 0.001;

    const skateStep = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      duration: number,
      next: CameoStage
    ): boolean => {
      cameoProgressRef.current += animDt / duration;
      const p = Math.min(1, cameoProgressRef.current);
      const u = easeInOutCubic(p);

      const prevX = pBody.x;
      const prevZ = pBody.z;

      const dirX = to.x - from.x;
      const dirZ = to.z - from.z;
      const len = Math.max(0.01, Math.hypot(dirX, dirZ));
      const perpX = -dirZ / len;
      const perpZ = dirX / len;
      // Graceful forward skate arc (+Z when moving left->right) plus subtle figure-skate S-carve
      const forwardSign = dirX >= 0 ? 1 : -1;
      const slalom =
        Math.sin(p * Math.PI) * 0.42 * forwardSign +
        Math.sin(p * Math.PI * 2) * 0.12;

      const targetX = THREE.MathUtils.lerp(from.x, to.x, u) + perpX * slalom;
      const targetZ = THREE.MathUtils.lerp(from.z, to.z, u) + perpZ * slalom;

      // Drive velocity so if user dropped a gift box in the penguin's path, the penguin bumps & slides it!
      pBody.vx = (targetX - prevX) / Math.max(0.008, dt);
      pBody.vz = (targetZ - prevZ) / Math.max(0.008, dt);
      pBody.x = targetX;
      pBody.z = targetZ;

      const groundY = getSnowSurfaceY(pBody.x, pBody.z);
      root.position.set(pBody.x, groundY, pBody.z);
      dragPosRef.current.set(pBody.x, groundY, pBody.z);

      const stepDist = Math.hypot(pBody.x - prevX, pBody.z - prevZ);
      wakeAccumRef.current += stepDist;

      if (stepDist > 0.0005) {
        const heading = Math.atan2(pBody.x - prevX, pBody.z - prevZ);
        pBody.heading = isSpinning
          ? heading + spinOffset
          : lerpAngle(pBody.heading, heading, dt * 8);
        root.rotation.y = pBody.heading;
      }

      tilt.rotation.z = Math.cos(p * Math.PI * 2) * 0.16;
      tilt.rotation.x = 0.09;

      if (wakeAccumRef.current > 0.34) {
        wakeAccumRef.current = 0;
        onSnowWake([pBody.x, groundY + 0.05, pBody.z]);
      }

      if (p >= 1) {
        cameoStageRef.current = next;
        cameoProgressRef.current = 0;
        pBody.vx = 0;
        pBody.vz = 0;
        return true;
      }
      return false;
    };

    if (cameoStageRef.current === 'to_loop') {
      if (stageNeedsPrepareRef.current) {
        stageNeedsPrepareRef.current = false;
        const groundY = getSnowSurfaceY(pBody.x, pBody.z);
        stageStartRef.current.set(pBody.x, groundY, pBody.z);
        const theta = thetaOfLoopPoint(pBody.x, pBody.z);
        setLoopPoint(theta, stageTargetRef.current);
        stageTargetThetaRef.current = theta;
        const dist = stageStartRef.current.distanceTo(stageTargetRef.current);
        stageDurationRef.current = Math.max(0.6, Math.min(2.6, dist / 1.25));
      }
      if (
        skateStep(
          stageStartRef.current,
          stageTargetRef.current,
          stageDurationRef.current,
          'cruising'
        )
      ) {
        loopThetaRef.current = stageTargetThetaRef.current;
        cruiseInitializedRef.current = true;
      }
    } else if (cameoStageRef.current === 'to_snowman') {
      if (stageNeedsPrepareRef.current) {
        stageNeedsPrepareRef.current = false;
        const groundY = getSnowSurfaceY(pBody.x, pBody.z);
        stageStartRef.current.set(pBody.x, groundY, pBody.z);
        const dist = stageStartRef.current.distanceTo(snowmanVisitVec);
        stageDurationRef.current = Math.max(1.2, Math.min(3.4, dist / 1.25));
      }
      skateStep(stageStartRef.current, snowmanVisitVec, stageDurationRef.current, 'greet');
    } else if (cameoStageRef.current === 'greet') {
      // Dwell long enough for the penguin & snowman bubble conversation to play out comfortably!
      cameoProgressRef.current += animDt / 9.4;
      const p = Math.min(1, cameoProgressRef.current);
      pBody.x = snowmanVisitVec.x;
      pBody.z = snowmanVisitVec.z;
      pBody.vx = 0;
      pBody.vz = 0;
      const groundY = getSnowSurfaceY(pBody.x, pBody.z);
      root.position.set(pBody.x, groundY, pBody.z);
      dragPosRef.current.set(pBody.x, groundY, pBody.z);

      const toSnowmanYaw = Math.atan2(
        layout.snowmanPos[0] - snowmanVisitVec.x,
        layout.snowmanPos[2] - snowmanVisitVec.z
      );
      // Opening celebratory spin, then attentive facing toward Snowman during their chat, then spin at end!
      const twirl =
        p < 0.22
          ? easeInOutCubic(p / 0.22) * Math.PI * 2
          : p > 0.78
            ? easeInOutCubic((p - 0.78) / 0.22) * Math.PI * 2
            : 0;
      pBody.heading = toSnowmanYaw + twirl;
      root.rotation.y = pBody.heading;
      tilt.rotation.z = Math.sin(t * 2.4) * 0.06;
      tilt.rotation.x = Math.sin(t * 1.8) * 0.03;

      if (!greetedThisVisitRef.current && p > 0.08) {
        greetedThisVisitRef.current = true;
        onGreetSnowman();
        onMeetSnowman();
        onSparkleBurst([layout.snowmanPos[0] - 0.35, 0.75, layout.snowmanPos[2] + 0.3], 'snow');
      }
      if (p >= 1) {
        cameoStageRef.current = 'to_loop';
        cameoProgressRef.current = 0;
        stageNeedsPrepareRef.current = true;
        cameoTimerRef.current = 14 + Math.random() * 6;
      }
    } else if (cameoStageRef.current === 'cruising') {
      // Continuous ice-skating laps around the clearing.
      if (!cruiseInitializedRef.current) {
        loopThetaRef.current = thetaOfLoopPoint(pBody.x, pBody.z);
        cruiseInitializedRef.current = true;
      }

      cameoTimerRef.current -= animDt;
      if (cameoTimerRef.current <= 0) {
        cameoStageRef.current = 'to_snowman';
        cameoProgressRef.current = 0;
        greetedThisVisitRef.current = false;
        stageNeedsPrepareRef.current = true;
        return;
      }

      const theta = loopThetaRef.current;
      const speed =
        (1.1 + layout.penguinScale * 0.35) * (1 + Math.sin(theta * 2) * 0.1);
      const tangentX = -skatingLoop.rx * Math.sin(theta);
      const tangentZ = skatingLoop.rz * Math.cos(theta);
      const localRadius = Math.max(0.1, Math.hypot(tangentX, tangentZ));
      const nextTheta = theta + (speed * animDt) / localRadius;
      loopThetaRef.current = nextTheta;

      const nextX = skatingLoop.cx + skatingLoop.rx * Math.cos(nextTheta);
      const nextZ = skatingLoop.cz + skatingLoop.rz * Math.sin(nextTheta);
      const groundY = getSnowSurfaceY(nextX, nextZ);

      const prevX = pBody.x;
      const prevZ = pBody.z;
      const stepDist = Math.hypot(nextX - prevX, nextZ - prevZ);
      const invDt = 1 / Math.max(0.008, dt);

      pBody.x = nextX;
      pBody.z = nextZ;
      pBody.vx = (nextX - prevX) * invDt;
      pBody.vz = (nextZ - prevZ) * invDt;

      root.position.set(nextX, groundY, nextZ);
      dragPosRef.current.set(nextX, groundY, nextZ);

      if (stepDist > 0.0003) {
        const heading = Math.atan2(
          -skatingLoop.rx * Math.sin(nextTheta),
          skatingLoop.rz * Math.cos(nextTheta)
        );
        pBody.heading = lerpAngle(pBody.heading, heading, Math.min(1, dt * 12));
      }
      root.rotation.y = isSpinning ? pBody.heading + spinOffset : pBody.heading;

      // Inward lean for the looping turn with a subtle carving oscillation
      tilt.rotation.z = -0.14 + Math.sin(nextTheta * 6) * 0.06;
      tilt.rotation.x = 0.085;

      wakeAccumRef.current += stepDist;
      if (wakeAccumRef.current > 0.34) {
        wakeAccumRef.current = 0;
        onSnowWake([nextX, groundY + 0.05, nextZ]);
      }
    }
  });

  const activeBubble = showHiBubble && phase === 'penguin_entering' ? 'Hi!' : speechText;

  return (
    <group
      ref={rootRef}
      onPointerOver={(e) => {
        if (phase !== 'revealed') return;
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onPointerDown={(e) => {
        const p = physicsWorldRef.current.penguin;
        handlePointerDown(e, [p.x, p.z]);
      }}
    >
      <group ref={bodyTiltRef}>
        <primitive object={clonedScene} />
      </group>

      {activeBubble && (
        <Html position={[0.02, 1.44, 0]} center zIndexRange={[50, 0]}>
          <div
            data-testid="penguin-bubble"
            className={`animate-bubble-pop pointer-events-none relative w-max rounded-2xl border-2 border-[#e5c488] bg-[#fffaf0] text-center font-serif font-bold tracking-wide text-[#3b0f14] shadow-[0_12px_32px_rgba(0,0,0,0.55)] ${
              activeBubble === 'Hi!'
                ? 'px-5 py-2 text-xl sm:text-2xl'
                : 'max-w-[165px] px-3.5 py-2 text-xs leading-snug sm:max-w-[220px] sm:px-4 sm:text-sm'
            }`}
          >
            {activeBubble}
            <span className="absolute -bottom-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-[#e5c488] bg-[#fffaf0]" />
          </div>
        </Html>
      )}
    </group>
  );
}

useGLTF.preload(PENGUIN_GLB);
