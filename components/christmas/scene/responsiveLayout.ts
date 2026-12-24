export type LayoutTier = 'mobile_portrait' | 'mobile_landscape' | 'tablet' | 'desktop';

export interface SceneLayout {
  tier: LayoutTier;
  aspect: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  minDistance: number;
  maxDistance: number;
  treeScale: number;
  penguinScale: number;
  snowmanScale: number;
  giftScale: number;
  penguinHome: [number, number, number];
  snowmanPos: [number, number, number];
  snowmanVisitPos: [number, number, number];
  centerPausePos: [number, number, number];
  giftPositions: Record<string, [number, number, number]>;
  maxPlayRadius: number;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes balanced 3D camera framing, character/tree/gift scales, and world positions
 * across portrait phones, landscape phones, tablets, and desktop viewports.
 */
export function getSceneLayout(width: number, height: number): SceneLayout {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;

  if (aspect < 0.88) {
    // Portrait phone / narrow vertical screen: dynamically fit width ~3.7 world units
    const tanHalfFov = Math.tan((42 * Math.PI) / 360);
    const desiredHalfWidth = 1.92;
    const zDist = clamp(desiredHalfWidth / (aspect * tanHalfFov), 8.2, 11.4);

    return {
      tier: 'mobile_portrait',
      aspect,
      cameraPos: [0, 1.88, zDist],
      cameraTarget: [0.04, 1.24, 0.2],
      minDistance: 6.2,
      maxDistance: 13.0,
      treeScale: 1.18,
      penguinScale: 0.72,
      snowmanScale: 1.14,
      giftScale: 0.85,
      penguinHome: [-1.18, 0, 1.38],
      snowmanPos: [1.26, 0, 0.74],
      snowmanVisitPos: [0.64, 0, 1.14],
      centerPausePos: [-0.14, 0, 1.72],
      giftPositions: {
        'gift-burgundy': [-0.52, 0, 0.68],
        'gift-espresso': [0.46, 0, 0.72],
        'gift-gold': [0.02, 0, 0.86],
        'gift-ivory': [-0.78, 0, 0.2],
        'gift-wine': [0.76, 0, 0.24],
      },
      maxPlayRadius: 2.35,
    };
  }

  if (safeH < 540 && aspect >= 1.15) {
    // Landscape phone: low vertical headroom, wider horizontal spread
    return {
      tier: 'mobile_landscape',
      aspect,
      cameraPos: [0, 1.54, 7.2],
      cameraTarget: [0.16, 1.18, 0.2],
      minDistance: 4.8,
      maxDistance: 9.8,
      treeScale: 1.16,
      penguinScale: 0.74,
      snowmanScale: 1.14,
      giftScale: 0.88,
      penguinHome: [-1.58, 0, 1.26],
      snowmanPos: [1.95, 0, 0.45],
      snowmanVisitPos: [1.18, 0, 0.98],
      centerPausePos: [-0.16, 0, 1.68],
      giftPositions: {
        'gift-burgundy': [-0.56, 0, 0.72],
        'gift-espresso': [0.48, 0, 0.76],
        'gift-gold': [0.02, 0, 0.88],
        'gift-ivory': [-0.84, 0, 0.22],
        'gift-wine': [0.82, 0, 0.26],
      },
      maxPlayRadius: 2.85,
    };
  }

  if (safeW < 1024 || aspect < 1.25) {
    // Tablet / compact laptop
    return {
      tier: 'tablet',
      aspect,
      cameraPos: [0, 1.62, 7.25],
      cameraTarget: [0.2, 1.28, 0.2],
      minDistance: 4.6,
      maxDistance: 9.8,
      treeScale: 1.3,
      penguinScale: 0.8,
      snowmanScale: 1.28,
      giftScale: 0.95,
      penguinHome: [-1.62, 0, 1.36],
      snowmanPos: [2.1, 0, 0.42],
      snowmanVisitPos: [1.28, 0, 1.05],
      centerPausePos: [-0.18, 0, 1.78],
      giftPositions: {
        'gift-burgundy': [-0.6, 0, 0.74],
        'gift-espresso': [0.5, 0, 0.78],
        'gift-gold': [0.02, 0, 0.92],
        'gift-ivory': [-0.9, 0, 0.22],
        'gift-wine': [0.88, 0, 0.26],
      },
      maxPlayRadius: 3.15,
    };
  }

  // Full desktop
  return {
    tier: 'desktop',
    aspect,
    cameraPos: [0, 1.56, 6.45],
    cameraTarget: [0.24, 1.3, 0.2],
    minDistance: 4.2,
    maxDistance: 9.2,
    treeScale: 1.38,
    penguinScale: 0.84,
    snowmanScale: 1.36,
    giftScale: 1.0,
    penguinHome: [-1.78, 0, 1.38],
    snowmanPos: [2.35, 0, 0.36],
    snowmanVisitPos: [1.44, 0, 1.05],
    centerPausePos: [-0.18, 0, 1.85],
    giftPositions: {
      'gift-burgundy': [-0.62, 0, 0.76],
      'gift-espresso': [0.52, 0, 0.82],
      'gift-gold': [0.02, 0, 0.94],
      'gift-ivory': [-0.94, 0, 0.22],
      'gift-wine': [0.92, 0, 0.28],
    },
    maxPlayRadius: 3.55,
  };
}
