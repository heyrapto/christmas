'use client';

import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { GiftConfig } from '../types';

interface InteractiveGiftsProps {
  onGiftOpen: (point: [number, number, number]) => void;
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
  canInteract,
}: {
  gift: GiftConfig;
  onGiftOpen: (point: [number, number, number]) => void;
  canInteract: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const lidGroupRef = useRef<THREE.Group>(null);
  const boxGroupRef = useRef<THREE.Group>(null);
  const innerLightRef = useRef<THREE.PointLight>(null);
  const openValRef = useRef(0);
  const popImpulseRef = useRef(0);
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const [w, h, d] = gift.size;
  const lidHeight = Math.max(0.055, h * 0.24);
  const baseHeight = h - lidHeight * 0.55;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const target = isOpen ? 1 : 0;
    openValRef.current = THREE.MathUtils.lerp(openValRef.current, target, dt * 7.5);
    popImpulseRef.current = THREE.MathUtils.lerp(popImpulseRef.current, 0, dt * 6);

    if (lidGroupRef.current) {
      const o = openValRef.current;
      // Hinge at the rear edge of the box + gentle upward pop
      lidGroupRef.current.rotation.x = -o * 1.48;
      lidGroupRef.current.position.y = baseHeight + o * 0.08;
      lidGroupRef.current.position.z = -d * 0.52 + o * 0.02;
    }

    if (boxGroupRef.current) {
      const hoverLift = hovered && canInteract ? 0.025 : 0;
      const bounce = Math.sin(popImpulseRef.current * Math.PI) * 0.045;
      boxGroupRef.current.position.y = THREE.MathUtils.lerp(
        boxGroupRef.current.position.y,
        hoverLift + bounce,
        dt * 12
      );
      const s = hovered && canInteract ? 1.04 : 1.0;
      boxGroupRef.current.scale.setScalar(
        THREE.MathUtils.lerp(boxGroupRef.current.scale.x, s, dt * 10)
      );
    }

    if (innerLightRef.current) {
      innerLightRef.current.intensity = openValRef.current * 1.35;
    }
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
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    popImpulseRef.current = 1;
    if (nextOpen) {
      onGiftOpen([gift.position[0], h + 0.12, gift.position[2]]);
    }
  };

  return (
    <group
      position={gift.position}
      rotation={[0, gift.rotationY, 0]}
      onPointerOver={(e) => {
        if (!canInteract) return;
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handleClick}
    >
      <group ref={boxGroupRef}>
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
      </group>
    </group>
  );
}

/**
 * Cluster of interactive wrapped Christmas presents nestled around the tree base.
 */
export function InteractiveGifts({ onGiftOpen, canInteract }: InteractiveGiftsProps) {
  return (
    <group>
      {GIFTS.map((gift) => (
        <GiftBox
          key={gift.id}
          gift={gift}
          onGiftOpen={onGiftOpen}
          canInteract={canInteract}
        />
      ))}
    </group>
  );
}
