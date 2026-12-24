import * as THREE from 'three';

/**
 * Exact height of the sculpted snow ground at world (x, z),
 * keeping the central tree/gift clearing level and gently rolling outward.
 */
export function getSnowSurfaceY(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const outerWeight = THREE.MathUtils.smoothstep(r, 1.9, 7.2);
  const drift =
    (Math.sin(x * 0.7 + 0.4) * Math.cos(z * 0.62 - 0.3) * 0.14 +
      Math.sin(x * 1.45 - z * 1.15) * 0.04) *
    outerWeight;
  const treeMound = Math.exp(-r * r * 0.85) * 0.02;
  return drift + treeMound - 0.002;
}
