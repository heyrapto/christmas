'use client';

import { ThreeEvent, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface UseGroundDragOptions {
  enabled: boolean;
  initialPosition: [number, number, number];
  minRadiusFromTree?: number;
  maxRadius?: number;
  onDragStateChange?: (dragging: boolean) => void;
  onClick?: () => void;
  onDrop?: (pos: [number, number, number]) => void;
}

/**
 * Enables smooth XZ dragging across the y=0 snow floor for 3D objects,
 * separating short clicks from drags and keeping objects within the snowy clearing.
 */
export function useGroundDrag({
  enabled,
  initialPosition,
  minRadiusFromTree = 0.5,
  maxRadius = 3.4,
  onDragStateChange,
  onClick,
  onDrop,
}: UseGroundDragOptions) {
  const { camera, gl } = useThree();

  const positionRef = useRef(new THREE.Vector3(...initialPosition));
  const [isDragging, setIsDragging] = useState(false);

  const dragActiveRef = useRef(false);
  const movedFarRef = useRef(false);
  const downScreenRef = useRef({ x: 0, y: 0 });
  const dragOffsetRef = useRef(new THREE.Vector3());

  const groundPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycasterRef = useRef(new THREE.Raycaster());
  const hitPointRef = useRef(new THREE.Vector3());
  const ndcRef = useRef(new THREE.Vector2());

  // Sync position when responsive layout updates initialPosition and user hasn't dragged it yet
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

  const clampPosition = useCallback(
    (x: number, z: number): [number, number] => {
      const r = Math.hypot(x, z);
      if (r < minRadiusFromTree) {
        const angle = r > 0.001 ? Math.atan2(z, x) : 0.7;
        x = Math.cos(angle) * minRadiusFromTree;
        z = Math.sin(angle) * minRadiusFromTree;
      } else if (r > maxRadius) {
        const scale = maxRadius / r;
        x *= scale;
        z *= scale;
      }
      return [x, z];
    },
    [maxRadius, minRadiusFromTree]
  );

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
      }

      if (movedFarRef.current) {
        const groundHit = projectToGround(e.clientX, e.clientY);
        if (groundHit) {
          const [cx, cz] = clampPosition(
            groundHit.x + dragOffsetRef.current.x,
            groundHit.z + dragOffsetRef.current.z
          );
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
        onDrop?.([positionRef.current.x, positionRef.current.y, positionRef.current.z]);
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
  }, [clampPosition, onClick, onDragStateChange, onDrop, projectToGround]);

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!enabled) return;
      e.stopPropagation();

      dragActiveRef.current = true;
      movedFarRef.current = false;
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
    isDragging,
    handlePointerDown,
  };
}
