'use client';

import { ThreeEvent, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface UseGroundDragOptions {
  enabled: boolean;
  initialPosition: [number, number, number];
  maxRadius?: number;
  onDragStateChange?: (dragging: boolean) => void;
  onClick?: () => void;
  onDrop?: (pos: [number, number, number], vel: [number, number]) => void;
}

/**
 * Enables smooth XZ dragging across the y=0 snow floor while tracking real
 * pointer velocity for coasting/flinging and rigid-body collisions.
 */
export function useGroundDrag({
  enabled,
  initialPosition,
  maxRadius = 3.55,
  onDragStateChange,
  onClick,
  onDrop,
}: UseGroundDragOptions) {
  const { camera, gl } = useThree();

  const positionRef = useRef(new THREE.Vector3(...initialPosition));
  const velocityRef = useRef({ vx: 0, vz: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragActiveRef = useRef(false);
  const movedFarRef = useRef(false);
  const downScreenRef = useRef({ x: 0, y: 0 });
  const dragOffsetRef = useRef(new THREE.Vector3());
  const lastSampleRef = useRef({ x: initialPosition[0], z: initialPosition[2], time: 0 });

  const groundPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycasterRef = useRef(new THREE.Raycaster());
  const hitPointRef = useRef(new THREE.Vector3());
  const ndcRef = useRef(new THREE.Vector2());

  const hasUserMovedRef = useRef(false);
  useEffect(() => {
    if (!hasUserMovedRef.current) {
      positionRef.current.set(initialPosition[0], initialPosition[1], initialPosition[2]);
    }
  }, [initialPosition]);

  const projectToGround = useCallback(
    (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = ndcRef.current;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      const raycaster = raycasterRef.current;
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.ray.intersectPlane(groundPlaneRef.current, hitPointRef.current);
      return hit ? hitPointRef.current : null;
    },
    [camera, gl.domElement]
  );

  const clampOuter = useCallback(
    (x: number, z: number): [number, number] => {
      const r = Math.hypot(x, z);
      if (r > maxRadius && r > 0.0001) {
        const s = maxRadius / r;
        return [x * s, z * s];
      }
      return [x, z];
    },
    [maxRadius]
  );

  const cancelDrag = useCallback(() => {
    if (!dragActiveRef.current) return;
    dragActiveRef.current = false;
    setIsDragging(false);
    document.body.style.cursor = 'auto';
    onDragStateChange?.(false);
  }, [onDragStateChange]);

  useEffect(() => {
    const handleWindowMove = (e: PointerEvent) => {
      if (!dragActiveRef.current) return;
      const dist = Math.hypot(
        e.clientX - downScreenRef.current.x,
        e.clientY - downScreenRef.current.y
      );
      if (dist > 8 && !movedFarRef.current) {
        movedFarRef.current = true;
        hasUserMovedRef.current = true;
        setIsDragging(true);
        document.body.style.cursor = 'grabbing';
        lastSampleRef.current = {
          x: positionRef.current.x,
          z: positionRef.current.z,
          time: performance.now(),
        };
      }

      if (movedFarRef.current) {
        const groundHit = projectToGround(e.clientX, e.clientY);
        if (groundHit) {
          const [cx, cz] = clampOuter(
            groundHit.x + dragOffsetRef.current.x,
            groundHit.z + dragOffsetRef.current.z
          );
          const now = performance.now();
          const dt = Math.max(0.008, (now - lastSampleRef.current.time) / 1000);
          const instVx = (cx - lastSampleRef.current.x) / dt;
          const instVz = (cz - lastSampleRef.current.z) / dt;

          // Exponentially smooth velocity while capping peak fling speed
          const maxSpeed = 6.5;
          const nextVx = velocityRef.current.vx * 0.45 + instVx * 0.55;
          const nextVz = velocityRef.current.vz * 0.45 + instVz * 0.55;
          const mag = Math.hypot(nextVx, nextVz);
          if (mag > maxSpeed) {
            velocityRef.current.vx = (nextVx / mag) * maxSpeed;
            velocityRef.current.vz = (nextVz / mag) * maxSpeed;
          } else {
            velocityRef.current.vx = nextVx;
            velocityRef.current.vz = nextVz;
          }

          lastSampleRef.current = { x: cx, z: cz, time: now };
          positionRef.current.x = cx;
          positionRef.current.z = cz;
        }
      }
    };

    const handleWindowUp = () => {
      if (!dragActiveRef.current) return;
      dragActiveRef.current = false;
      onDragStateChange?.(false);

      if (movedFarRef.current) {
        setIsDragging(false);
        document.body.style.cursor = 'auto';
        const ageSec = (performance.now() - lastSampleRef.current.time) / 1000;
        const vx = ageSec < 0.12 ? velocityRef.current.vx : 0;
        const vz = ageSec < 0.12 ? velocityRef.current.vz : 0;
        velocityRef.current = { vx: 0, vz: 0 };
        onDrop?.([positionRef.current.x, positionRef.current.y, positionRef.current.z], [vx, vz]);
      } else {
        onClick?.();
      }
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp, true);
    window.addEventListener('pointercancel', handleWindowUp, true);
    window.addEventListener('blur', handleWindowUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp, true);
      window.removeEventListener('pointercancel', handleWindowUp, true);
      window.removeEventListener('blur', handleWindowUp);
    };
  }, [clampOuter, onClick, onDragStateChange, onDrop, projectToGround]);

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>, currentWorldPos?: [number, number]) => {
      if (!enabled) return;
      e.stopPropagation();

      if (currentWorldPos) {
        positionRef.current.x = currentWorldPos[0];
        positionRef.current.z = currentWorldPos[1];
      }

      dragActiveRef.current = true;
      movedFarRef.current = false;
      velocityRef.current = { vx: 0, vz: 0 };
      downScreenRef.current = { x: e.clientX, y: e.clientY };

      const groundHit = projectToGround(e.clientX, e.clientY);
      if (groundHit) {
        dragOffsetRef.current.set(
          positionRef.current.x - groundHit.x,
          0,
          positionRef.current.z - groundHit.z
        );
      } else {
        dragOffsetRef.current.set(0, 0, 0);
      }

      onDragStateChange?.(true);
    },
    [enabled, onDragStateChange, projectToGround]
  );

  return {
    positionRef,
    velocityRef,
    isDragging,
    handlePointerDown,
    cancelDrag,
  };
}
