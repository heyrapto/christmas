'use client';

import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useCallback, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHRISTMAS_LETTERS } from '../data/christmasLetters';
import { GiftConfig } from '../types';
import { getSnowSurfaceY } from './snowSurface';
import { useGroundDrag } from './useGroundDrag';

interface InteractiveGiftsProps {
  onGiftOpen: (point: [number, number, number]) => void;
  onSelectLetter: (giftId: string) => void;
  onDragStateChange: (dragging: boolean) => void;
  onSnowDrop: (point: [number, number, number]) => void;
  canInteract: boolean;
}

const GIFTS: GiftConfig[] = [
  {
    id: 'gift-burgundy',
    position: [-0.62, 0, 0.76],
    rotationY: 0.36,
    size: [0.42, 0.32, 0.42],
    boxColor: '#56161d',
    ribbonColor: '#deb772',
  },
  {
    id: 'gift-espresso',
    position: [0.52, 0, 0.82],
    rotationY: -0.44,
    size: [0.36, 0.26, 0.36],
    boxColor: '#301a14',
    ribbonColor: '#f3e7d4',
  },
  {
    id: 'gift-gold',
    position: [0.02, 0, 0.94],
    rotationY: 0.14,
    size: [0.3, 0.22, 0.3],
    boxColor: '#a4793c',
    ribbonColor: '#4c131a',
  },
  {
    id: 'gift-ivory',
    position: [-0.94, 0, 0.22],
    rotationY: 0.72,
    size: [0.34, 0.28, 0.32],
    boxColor: '#e6d9c7',
    ribbonColor: '#7a252a',
  },
  {
    id: 'gift-wine',
    position: [0.92, 0, 0.28],
    rotationY: -0.68,
    size: [0.32, 0.24, 0.32],
    boxColor: '#41121a',
    ribbonColor: '#d4a35f',
  },
];

function GiftBox({
  gift,
  onGiftOpen,
  onSelectLetter,
  onDragStateChange,
  onSnowDrop,
  canInteract,
}: {
  gift: GiftConfig;
  onGiftOpen: (point: [number, number, number]) => void;
  onSelectLetter: (giftId: string) => void;
  onDragStateChange: (dragging: boolean) => void;
  onSnowDrop: (point: [number, number, number]) => void;
  canInteract: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [letterHovered, setLetterHovered] = useState(false);

  const rootRef = useRef<THREE.Group>(null);
  const lidGroupRef = useRef<THREE.Group>(null);
  const boxGroupRef = useRef<THREE.Group>(null);
  const letterGroupRef = useRef<THREE.Group>(null);
  const innerLightRef = useRef<THREE.PointLight>(null);

  const openValRef = useRef(0);
  const popImpulseRef = useRef(0);
  const letterDownPos = useRef<{ x: number; y: number } | null>(null);

  const [w, h, d] = gift.size;
  const lidHeight = Math.max(0.055, h * 0.24);
  const baseHeight = h - lidHeight * 0.55;
  const letterMeta = CHRISTMAS_LETTERS[gift.id];

  const handleBoxClick = useCallback(() => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    popImpulseRef.current = 1;
    if (nextOpen && rootRef.current) {
      onGiftOpen([
        rootRef.current.position.x,
        h + 0.14,
        rootRef.current.position.z,
      ]);
    }
  }, [h, isOpen, onGiftOpen]);

  const handleBoxDrop = useCallback(
    (pos: [number, number, number]) => {
      onSnowDrop([pos[0], 0.12, pos[2]]);
    },
    [onSnowDrop]
  );

  const { positionRef, isDragging, handlePointerDown } = useGroundDrag({
    enabled: canInteract,
    initialPosition: gift.position,
    minRadiusFromTree: 0.52,
    maxRadius: 3.4,
    onDragStateChange,
    onClick: handleBoxClick,
    onDrop: handleBoxDrop,
  });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const target = isOpen ? 1 : 0;
    openValRef.current = THREE.MathUtils.lerp(openValRef.current, target, dt * 7.5);
    popImpulseRef.current = THREE.MathUtils.lerp(popImpulseRef.current, 0, dt * 6);

    if (rootRef.current) {
      rootRef.current.position.x = THREE.MathUtils.lerp(
        rootRef.current.position.x,
        positionRef.current.x,
        isDragging ? 0.45 : 0.22
      );
      rootRef.current.position.z = THREE.MathUtils.lerp(
        rootRef.current.position.z,
        positionRef.current.z,
        isDragging ? 0.45 : 0.22
      );
      rootRef.current.position.y = getSnowSurfaceY(
        rootRef.current.position.x,
        rootRef.current.position.z
      );
    }

    if (lidGroupRef.current) {
      const o = openValRef.current;
      lidGroupRef.current.rotation.x = -o * 1.48;
      lidGroupRef.current.position.y = baseHeight + o * 0.08;
      lidGroupRef.current.position.z = -d * 0.52 + o * 0.02;
    }

    if (boxGroupRef.current) {
      const dragSkim = isDragging ? 0.015 : 0;
      const bounce = Math.sin(popImpulseRef.current * Math.PI) * 0.04;
      boxGroupRef.current.position.y = THREE.MathUtils.lerp(
        boxGroupRef.current.position.y,
        dragSkim + bounce,
        dt * 12
      );
      const s = isDragging ? 1.04 : hovered && canInteract ? 1.025 : 1.0;
      boxGroupRef.current.scale.setScalar(
        THREE.MathUtils.lerp(boxGroupRef.current.scale.x, s, dt * 10)
      );
    }

    // Emerging 3D folded Christmas letter floating gently above the open box
    if (letterGroupRef.current) {
      const o = openValRef.current;
      letterGroupRef.current.visible = o > 0.05;
      const hoverBoost = letterHovered ? 0.055 : 0;
      const bob = Math.sin(t * 2.6 + gift.rotationY * 3) * 0.018;
      letterGroupRef.current.position.y = THREE.MathUtils.lerp(
        baseHeight * 0.55,
        h + 0.2 + bob + hoverBoost,
        o
      );
      letterGroupRef.current.rotation.y = Math.sin(t * 1.3 + gift.rotationY) * 0.14;
      letterGroupRef.current.rotation.x = THREE.MathUtils.lerp(-0.25, -0.18, o);
      const ls = o * (letterHovered ? 1.18 : 1.0);
      letterGroupRef.current.scale.setScalar(Math.max(0.001, ls));
    }

    if (innerLightRef.current) {
      innerLightRef.current.intensity = openValRef.current * 1.35;
    }
  });

  const handleLetterPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!canInteract || !isOpen) return;
    e.stopPropagation();
    letterDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleLetterPointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!canInteract || !isOpen || !letterDownPos.current) return;
    const dx = e.clientX - letterDownPos.current.x;
    const dy = e.clientY - letterDownPos.current.y;
    letterDownPos.current = null;
    if (Math.hypot(dx, dy) > 8) return;

    e.stopPropagation();
    onSelectLetter(gift.id);
  };

  return (
    <group ref={rootRef} position={gift.position} rotation={[0, gift.rotationY, 0]}>
      <group
        ref={boxGroupRef}
        onPointerOver={(e) => {
          if (!canInteract) return;
          e.stopPropagation();
          setHovered(true);
          if (!isDragging) document.body.style.cursor = 'grab';
        }}
        onPointerOut={() => {
          setHovered(false);
          if (!isDragging) document.body.style.cursor = 'auto';
        }}
        onPointerDown={handlePointerDown}
      >
        {/* Box body */}
        <mesh position={[0, baseHeight * 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, baseHeight, d]} />
          <meshStandardMaterial color={gift.boxColor} roughness={0.62} metalness={0.08} />
        </mesh>

        {/* Crossed vertical satin ribbons on box sides */}
        <mesh position={[0, baseHeight * 0.5, 0]} castShadow>
          <boxGeometry args={[w + 0.008, baseHeight + 0.002, d * 0.18]} />
          <meshStandardMaterial color={gift.ribbonColor} roughness={0.32} metalness={0.45} />
        </mesh>
        <mesh position={[0, baseHeight * 0.5, 0]} castShadow>
          <boxGeometry args={[w * 0.18, baseHeight + 0.002, d + 0.008]} />
          <meshStandardMaterial color={gift.ribbonColor} roughness={0.32} metalness={0.45} />
        </mesh>

        {/* Warm golden surprise glow inside the box */}
        <mesh position={[0, baseHeight - 0.01, 0]}>
          <planeGeometry args={[w * 0.85, d * 0.85]} />
          <meshBasicMaterial
            color="#ffe09e"
            transparent
            opacity={isOpen ? 0.72 : 0}
            side={THREE.DoubleSide}
          />
        </mesh>
        <pointLight
          ref={innerLightRef}
          position={[0, baseHeight + 0.08, 0]}
          color="#ffd788"
          intensity={0}
          distance={1.6}
        />

        {/* Hinged lid group */}
        <group ref={lidGroupRef} position={[0, baseHeight, -d * 0.52]}>
          <group position={[0, lidHeight * 0.35, d * 0.52]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[w * 1.06, lidHeight, d * 1.06]} />
              <meshStandardMaterial color={gift.boxColor} roughness={0.58} metalness={0.1} />
            </mesh>

            {/* Lid ribbons */}
            <mesh>
              <boxGeometry args={[w * 1.08, lidHeight + 0.008, d * 0.19]} />
              <meshStandardMaterial color={gift.ribbonColor} roughness={0.28} metalness={0.5} />
            </mesh>
            <mesh>
              <boxGeometry args={[w * 0.19, lidHeight + 0.008, d * 1.08]} />
              <meshStandardMaterial color={gift.ribbonColor} roughness={0.28} metalness={0.5} />
            </mesh>

            {/* Decorative bow loops */}
            <group position={[0, lidHeight * 0.56, 0]}>
              <mesh position={[-0.032, 0.02, 0]} rotation={[0, 0, 0.45]} castShadow>
                <torusGeometry args={[0.032, 0.011, 10, 18]} />
                <meshStandardMaterial color={gift.ribbonColor} roughness={0.25} metalness={0.52} />
              </mesh>
              <mesh position={[0.032, 0.02, 0]} rotation={[0, 0, -0.45]} castShadow>
                <torusGeometry args={[0.032, 0.011, 10, 18]} />
                <meshStandardMaterial color={gift.ribbonColor} roughness={0.25} metalness={0.52} />
              </mesh>
              <mesh position={[0, 0.014, 0]} castShadow>
                <sphereGeometry args={[0.018, 12, 12]} />
                <meshStandardMaterial color={gift.ribbonColor} roughness={0.25} metalness={0.55} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 3D Folded Christmas Letter rising out of the open box */}
        <group
          ref={letterGroupRef}
          visible={false}
          onPointerOver={(e) => {
            if (!canInteract || !isOpen) return;
            e.stopPropagation();
            setLetterHovered(true);
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            setLetterHovered(false);
            if (!isDragging) document.body.style.cursor = 'auto';
          }}
          onPointerDown={handleLetterPointerDown}
          onPointerUp={handleLetterPointerUp}
        >
          {/* Warm cream parchment envelope */}
          <mesh castShadow>
            <boxGeometry args={[0.24, 0.16, 0.016]} />
            <meshStandardMaterial
              color="#f7ebd4"
              roughness={0.55}
              emissive="#ffdfa6"
              emissiveIntensity={letterHovered ? 0.55 : 0.22}
            />
          </mesh>
          {/* Folded envelope flap */}
          <mesh position={[0, 0.032, 0.01]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.155, 0.155, 0.006]} />
            <meshStandardMaterial
              color="#efe0c2"
              roughness={0.55}
              emissive="#ffdfa6"
              emissiveIntensity={letterHovered ? 0.45 : 0.15}
            />
          </mesh>
          {/* Wax seal */}
          <mesh position={[0, -0.006, 0.017]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.008, 16]} />
            <meshStandardMaterial
              color={letterMeta?.sealColor ?? '#7a252a'}
              roughness={0.32}
              metalness={0.2}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/**
 * Cluster of draggable, interactive Christmas presents around the tree base.
 * Opening a present reveals a floating 3D Christmas letter that unfolds on click.
 */
export function InteractiveGifts({
  onGiftOpen,
  onSelectLetter,
  onDragStateChange,
  onSnowDrop,
  canInteract,
}: InteractiveGiftsProps) {
  return (
    <group>
      {GIFTS.map((gift) => (
        <GiftBox
          key={gift.id}
          gift={gift}
          onGiftOpen={onGiftOpen}
          onSelectLetter={onSelectLetter}
          onDragStateChange={onDragStateChange}
          onSnowDrop={onSnowDrop}
          canInteract={canInteract}
        />
      ))}
    </group>
  );
}
