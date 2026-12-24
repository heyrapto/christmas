import * as THREE from 'three';

export interface GiftBodyState {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rotationY: number;
  angVel: number;
  radius: number;
  mass: number;
  bounceY: number;
  bounceVelY: number;
  tiltX: number;
  tiltZ: number;
  isDragging: boolean;
  userMoved: boolean;
  hitCooldown: number;
}

export interface PenguinBodyState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  mass: number;
  heading: number;
  isDragging: boolean;
  stunTimer: number;
  bonkTiltX: number;
  bonkTiltZ: number;
  hitCooldown: number;
}

export interface TreeBodyState {
  x: number;
  z: number;
  radius: number;
  shakeX: number;
  shakeZ: number;
  shakeVelX: number;
  shakeVelZ: number;
  hitCooldown: number;
}

export interface SnowmanBodyState {
  x: number;
  z: number;
  radius: number;
  wobbleX: number;
  wobbleZ: number;
  wobbleVelX: number;
  wobbleVelZ: number;
  hitCooldown: number;
}

export interface PhysicsCallbacks {
  onTreeBump?: (point: [number, number, number], heavy: boolean) => void;
  onGiftHit?: (point: [number, number, number], speed: number) => void;
  onSnowmanBump?: (point: [number, number, number], heavy: boolean) => void;
  onPenguinBonk?: (kind: 'tree' | 'snowman') => void;
}

export interface ScenePhysicsWorld {
  maxRadius: number;
  tree: TreeBodyState;
  snowman: SnowmanBodyState;
  penguin: PenguinBodyState;
  gifts: Record<string, GiftBodyState>;
  callbacks: PhysicsCallbacks;
}

export function createPhysicsWorld(): ScenePhysicsWorld {
  return {
    maxRadius: 3.55,
    tree: {
      x: 0,
      z: 0,
      radius: 0.56,
      shakeX: 0,
      shakeZ: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      hitCooldown: 0,
    },
    snowman: {
      x: 2.35,
      z: 0.36,
      radius: 0.52,
      wobbleX: 0,
      wobbleZ: 0,
      wobbleVelX: 0,
      wobbleVelZ: 0,
      hitCooldown: 0,
    },
    penguin: {
      x: -1.78,
      z: 1.38,
      vx: 0,
      vz: 0,
      radius: 0.33,
      mass: 2.4,
      heading: 0.42,
      isDragging: false,
      stunTimer: 0,
      bonkTiltX: 0,
      bonkTiltZ: 0,
      hitCooldown: 0,
    },
    gifts: {},
    callbacks: {},
  };
}

function clampToPlayfield(x: number, z: number, maxR: number): [number, number] {
  const r = Math.hypot(x, z);
  if (r > maxR && r > 0.0001) {
    const s = maxR / r;
    return [x * s, z * s];
  }
  return [x, z];
}

/**
 * Advances all ground-plane rigid-body collisions, momentum transfers, angular spin,
 * snow friction, and spring-damper tree/snowman wobbles in a single deterministic step.
 */
export function stepScenePhysics(world: ScenePhysicsWorld, rawDelta: number) {
  const dt = Math.min(rawDelta, 0.04);
  if (dt <= 0) return;

  const { tree, snowman, penguin, gifts, callbacks } = world;
  const giftList = Object.values(gifts);

  // Cooldown timers
  tree.hitCooldown = Math.max(0, tree.hitCooldown - dt);
  snowman.hitCooldown = Math.max(0, snowman.hitCooldown - dt);
  penguin.hitCooldown = Math.max(0, penguin.hitCooldown - dt);
  penguin.stunTimer = Math.max(0, penguin.stunTimer - dt);

  // 1. Update Gift Boxes (snow friction, angular damping, bounce springs)
  for (const g of giftList) {
    g.hitCooldown = Math.max(0, g.hitCooldown - dt);
    if (!g.isDragging) {
      g.x += g.vx * dt;
      g.z += g.vz * dt;
      g.rotationY += g.angVel * dt;

      const linFriction = Math.exp(-4.1 * dt);
      g.vx *= linFriction;
      g.vz *= linFriction;
      g.angVel *= Math.exp(-5.0 * dt);

      if (Math.hypot(g.vx, g.vz) < 0.015) {
        g.vx = 0;
        g.vz = 0;
      }
      if (Math.abs(g.angVel) < 0.015) {
        g.angVel = 0;
      }

      const [cx, cz] = clampToPlayfield(g.x, g.z, world.maxRadius);
      if (cx !== g.x || cz !== g.z) {
        g.x = cx;
        g.z = cz;
        g.vx *= -0.35;
        g.vz *= -0.35;
      }
    }

    // Vertical hop & rock damping
    g.bounceVelY -= 16 * dt;
    g.bounceY += g.bounceVelY * dt;
    if (g.bounceY < 0) {
      g.bounceY = 0;
      g.bounceVelY = Math.abs(g.bounceVelY) > 0.45 ? -g.bounceVelY * 0.25 : 0;
    }
    g.tiltX = THREE.MathUtils.lerp(g.tiltX, 0, Math.min(1, dt * 9));
    g.tiltZ = THREE.MathUtils.lerp(g.tiltZ, 0, Math.min(1, dt * 9));
  }

  // 2. Penguin vs Tree (heavy immovable obstacle: sharp hit bonks penguin back; glancing brush slides)
  {
    const dx = penguin.x - tree.x;
    const dz = penguin.z - tree.z;
    const dist = Math.hypot(dx, dz);
    const minDist = penguin.radius + tree.radius;

    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 0;
      const nz = dist > 0.0001 ? dz / dist : 1;
      const overlap = minDist - dist;
      penguin.x += nx * overlap;
      penguin.z += nz * overlap;

      const vn = penguin.vx * nx + penguin.vz * nz;
      if (vn < 0) {
        const speed = Math.hypot(penguin.vx, penguin.vz);
        const impactCos = Math.min(1, Math.max(0, -vn / Math.max(0.01, speed)));
        const isHeavyHit = impactCos > 0.42 && speed > 0.92;

        // Shake tree away from impact angle
        const impulseMag = Math.min(4.5, -vn * 1.15);
        tree.shakeVelX -= nx * impulseMag;
        tree.shakeVelZ -= nz * impulseMag;

        if (isHeavyHit) {
          // Strong elastic rebound off the trunk/branches
          const restitution = 0.78;
          penguin.vx -= (1 + restitution) * vn * nx;
          penguin.vz -= (1 + restitution) * vn * nz;
          // Ensure noticeable recoil even when dragged straight in
          if (Math.hypot(penguin.vx, penguin.vz) < 1.8) {
            penguin.vx = nx * 2.1;
            penguin.vz = nz * 2.1;
          }
          penguin.stunTimer = 0.56;
          penguin.bonkTiltX = -0.34;
          penguin.bonkTiltZ = (nx * Math.cos(penguin.heading) - nz * Math.sin(penguin.heading)) * 0.38;

          if (tree.hitCooldown <= 0) {
            tree.hitCooldown = 0.35;
            callbacks.onTreeBump?.([tree.x + nx * tree.radius, 0.9, tree.z + nz * tree.radius], true);
            callbacks.onPenguinBonk?.('tree');
          }
        } else {
          // Glancing hit: deflect smoothly tangentially around the tree
          const restitution = 0.35;
          penguin.vx -= (1 + restitution) * vn * nx;
          penguin.vz -= (1 + restitution) * vn * nz;
          if (tree.hitCooldown <= 0 && speed > 0.6) {
            tree.hitCooldown = 0.45;
            callbacks.onTreeBump?.([tree.x + nx * tree.radius, 0.75, tree.z + nz * tree.radius], false);
          }
        }
      }
    }
  }

  // 3. Penguin vs Snowman (elastic roly-poly snow bump)
  {
    const dx = penguin.x - snowman.x;
    const dz = penguin.z - snowman.z;
    const dist = Math.hypot(dx, dz);
    const minDist = penguin.radius + snowman.radius;

    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : -1;
      const nz = dist > 0.0001 ? dz / dist : 0;
      const overlap = minDist - dist;
      penguin.x += nx * overlap;
      penguin.z += nz * overlap;

      const vn = penguin.vx * nx + penguin.vz * nz;
      if (vn < 0) {
        const speed = Math.hypot(penguin.vx, penguin.vz);
        const impactCos = Math.min(1, Math.max(0, -vn / Math.max(0.01, speed)));
        const isBump = impactCos > 0.42 && speed > 0.98;

        const wobblePush = Math.min(5.2, -vn * 1.45);
        snowman.wobbleVelX -= nx * wobblePush;
        snowman.wobbleVelZ -= nz * wobblePush;

        const restitution = isBump ? 0.72 : 0.3;
        penguin.vx -= (1 + restitution) * vn * nx;
        penguin.vz -= (1 + restitution) * vn * nz;

        if (isBump) {
          penguin.stunTimer = 0.36;
          penguin.bonkTiltX = -0.22;
        }

        if (snowman.hitCooldown <= 0 && speed > 0.65) {
          snowman.hitCooldown = 0.45;
          callbacks.onSnowmanBump?.([snowman.x + nx * snowman.radius, 0.65, snowman.z + nz * snowman.radius], isBump);
          if (isBump) callbacks.onPenguinBonk?.('snowman');
        }
      }
    }
  }

  // 4. Penguin vs Gift Boxes (penguin pushes, slides, and spins lightweight presents!)
  for (const g of giftList) {
    const dx = g.x - penguin.x;
    const dz = g.z - penguin.z;
    const dist = Math.hypot(dx, dz);
    const minDist = g.radius + penguin.radius;

    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 0;
      const nz = dist > 0.0001 ? dz / dist : 1;
      const overlap = minDist - dist;

      if (g.isDragging) {
        penguin.x -= nx * overlap;
        penguin.z -= nz * overlap;
      } else {
        // Penguin keeps majority of ground, box yields and slides away
        g.x += nx * overlap * 0.82;
        g.z += nz * overlap * 0.82;
        penguin.x -= nx * overlap * 0.18;
        penguin.z -= nz * overlap * 0.18;
      }

      const rvx = g.vx - penguin.vx;
      const rvz = g.vz - penguin.vz;
      const vn = rvx * nx + rvz * nz;

      if (vn < 0) {
        const restitution = 0.58;
        const invMp = 1 / penguin.mass;
        const invMg = g.isDragging ? 0 : 1 / g.mass;
        const j = (-(1 + restitution) * vn) / (invMp + invMg);

        const impX = j * nx;
        const impZ = j * nz;

        if (!g.isDragging) {
          g.vx += impX * invMg;
          g.vz += impZ * invMg;

          // Tangential torque from angled contact spins the gift box naturally
          const tx = -nz;
          const tz = nx;
          const vt = rvx * tx + rvz * tz;
          const spinTorque = -vt * 2.4 + (Math.sin(g.rotationY) * impX - Math.cos(g.rotationY) * impZ) * 1.1;
          g.angVel += spinTorque * invMg;

          // Gentle scoot hop & rock on impact
          const hitSpeed = -vn;
          if (hitSpeed > 0.45) {
            g.bounceVelY = Math.max(g.bounceVelY, Math.min(2.1, hitSpeed * 0.55));
            g.tiltX += nz * Math.min(0.28, hitSpeed * 0.09);
            g.tiltZ -= nx * Math.min(0.28, hitSpeed * 0.09);
          }

          if (g.hitCooldown <= 0 && hitSpeed > 0.7) {
            g.hitCooldown = 0.25;
            callbacks.onGiftHit?.([g.x, 0.18, g.z], hitSpeed);
          }
        }

        // Light feedback on the penguin proportional to box mass
        penguin.vx -= impX * invMp * 0.72;
        penguin.vz -= impZ * invMp * 0.72;
      }
    }
  }

  // 5. Gift vs Gift collisions (sliding presents knock & spin neighboring presents!)
  for (let i = 0; i < giftList.length; i++) {
    for (let j = i + 1; j < giftList.length; j++) {
      const a = giftList[i];
      const b = giftList[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const minDist = a.radius + b.radius;

      if (dist < minDist) {
        const nx = dist > 0.0001 ? dx / dist : 1;
        const nz = dist > 0.0001 ? dz / dist : 0;
        const overlap = minDist - dist;

        const invA = a.isDragging ? 0 : 1 / a.mass;
        const invB = b.isDragging ? 0 : 1 / b.mass;
        const invSum = invA + invB;
        if (invSum <= 0) continue;

        a.x -= nx * overlap * (invA / invSum);
        a.z -= nz * overlap * (invA / invSum);
        b.x += nx * overlap * (invB / invSum);
        b.z += nz * overlap * (invB / invSum);

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const vn = rvx * nx + rvz * nz;

        if (vn < 0) {
          const imp = (-(1 + 0.52) * vn) / invSum;
          a.vx -= imp * nx * invA;
          a.vz -= imp * nz * invA;
          b.vx += imp * nx * invB;
          b.vz += imp * nz * invB;

          const vt = rvx * -nz + rvz * nx;
          a.angVel += vt * 1.4 * invA;
          b.angVel -= vt * 1.4 * invB;

          if (-vn > 0.8 && b.hitCooldown <= 0) {
            b.hitCooldown = 0.25;
            callbacks.onGiftHit?.([(a.x + b.x) * 0.5, 0.16, (a.z + b.z) * 0.5], -vn);
          }
        }
      }
    }
  }

  // 6. Gift vs Tree & Gift vs Snowman collisions
  for (const g of giftList) {
    // Gift vs Tree
    {
      const dx = g.x - tree.x;
      const dz = g.z - tree.z;
      const dist = Math.hypot(dx, dz);
      const minDist = g.radius + tree.radius * 0.86;
      if (dist < minDist) {
        const nx = dist > 0.0001 ? dx / dist : 0;
        const nz = dist > 0.0001 ? dz / dist : 1;
        const overlap = minDist - dist;
        g.x += nx * overlap;
        g.z += nz * overlap;
        const vn = g.vx * nx + g.vz * nz;
        if (vn < 0) {
          g.vx -= 1.5 * vn * nx;
          g.vz -= 1.5 * vn * nz;
          tree.shakeVelX -= nx * Math.min(2.0, -vn * 0.4);
          tree.shakeVelZ -= nz * Math.min(2.0, -vn * 0.4);
        }
      }
    }

    // Gift vs Snowman
    {
      const dx = g.x - snowman.x;
      const dz = g.z - snowman.z;
      const dist = Math.hypot(dx, dz);
      const minDist = g.radius + snowman.radius;
      if (dist < minDist) {
        const nx = dist > 0.0001 ? dx / dist : -1;
        const nz = dist > 0.0001 ? dz / dist : 0;
        const overlap = minDist - dist;
        g.x += nx * overlap;
        g.z += nz * overlap;
        const vn = g.vx * nx + g.vz * nz;
        if (vn < 0) {
          g.vx -= 1.55 * vn * nx;
          g.vz -= 1.55 * vn * nz;
          snowman.wobbleVelX -= nx * Math.min(2.5, -vn * 0.65);
          snowman.wobbleVelZ -= nz * Math.min(2.5, -vn * 0.65);
        }
      }
    }
  }

  // 7. Spring-damper physics for Tree sway & Snowman roly-poly wobble
  const treeSpring = 46;
  const treeDamp = 5.5;
  tree.shakeVelX += (-treeSpring * tree.shakeX - treeDamp * tree.shakeVelX) * dt;
  tree.shakeVelZ += (-treeSpring * tree.shakeZ - treeDamp * tree.shakeVelZ) * dt;
  tree.shakeX += tree.shakeVelX * dt;
  tree.shakeZ += tree.shakeVelZ * dt;

  const snowSpring = 38;
  const snowDamp = 4.6;
  snowman.wobbleVelX += (-snowSpring * snowman.wobbleX - snowDamp * snowman.wobbleVelX) * dt;
  snowman.wobbleVelZ += (-snowSpring * snowman.wobbleZ - snowDamp * snowman.wobbleVelZ) * dt;
  snowman.wobbleX += snowman.wobbleVelX * dt;
  snowman.wobbleZ += snowman.wobbleVelZ * dt;

  // Recover penguin bonk tilt
  penguin.bonkTiltX = THREE.MathUtils.lerp(penguin.bonkTiltX, 0, Math.min(1, dt * 6));
  penguin.bonkTiltZ = THREE.MathUtils.lerp(penguin.bonkTiltZ, 0, Math.min(1, dt * 6));
}
