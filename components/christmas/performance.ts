export type QualityTier = 'low' | 'medium' | 'high';

export interface PerformanceProfile {
  tier: QualityTier;
  minDpr: number;
  maxDpr: number;
  initialDpr: number;
  antialias: boolean;
  shadows: false | 'percentage' | 'soft';
  shadowMapSize: number;
  snowFlakes: number;
  curtainSegments: [number, number];
}

interface NavigatorWithHints extends Navigator {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/**
 * Detects a conservative rendering profile for the current device so low-end
 * hardware (budget phones, older laptops, data-saver mode) skips expensive
 * effects like shadows, MSAA, and full-resolution rendering from the start.
 * `AdaptiveDpr` further lowers resolution if frame times stay high.
 */
export function detectPerformanceProfile(): PerformanceProfile {
  const nativeDpr =
    typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  let tier: QualityTier = 'high';

  if (typeof window !== 'undefined') {
    const nav = navigator as NavigatorWithHints;
    const cores = nav.hardwareConcurrency || 0;
    const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 0;
    const saveData = Boolean(nav.connection?.saveData);
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const ua = nav.userAgent || '';
    const isMobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const isAppleMobile =
      /iPhone|iPad|iPod/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

    const lowEnd =
      saveData ||
      (isMobile &&
        !isAppleMobile &&
        ((memory > 0 && memory <= 4) || (cores > 0 && cores <= 4))) ||
      (!isMobile &&
        ((cores > 0 && cores <= 4 && memory > 0 && memory <= 4) ||
          (cores > 0 && cores <= 2) ||
          (memory > 0 && memory <= 2)));

    if (lowEnd) {
      tier = 'low';
    } else if (
      isMobile ||
      (cores > 0 && cores <= 6) ||
      (memory > 0 && memory <= 4)
    ) {
      tier = 'medium';
    } else {
      tier = 'high';
    }
  }

  const presets = {
    low: {
      minDpr: 0.7,
      maxDpr: 1,
      antialias: false,
      shadows: false as const,
      shadowMapSize: 0,
      snowFlakes: 550,
      curtainSegments: [32, 20] as [number, number],
    },
    medium: {
      minDpr: 0.85,
      maxDpr: 1.5,
      antialias: true,
      shadows: 'percentage' as const,
      shadowMapSize: 1024,
      snowFlakes: 950,
      curtainSegments: [40, 28] as [number, number],
    },
    high: {
      minDpr: 1,
      maxDpr: 2,
      antialias: true,
      shadows: 'percentage' as const,
      shadowMapSize: 2048,
      snowFlakes: 1550,
      curtainSegments: [56, 40] as [number, number],
    },
  } as const;

  const preset = presets[tier];
  const maxDpr = Math.max(0.75, Math.min(nativeDpr, preset.maxDpr));
  const minDpr = Math.min(maxDpr, preset.minDpr);
  const initialDpr = Math.max(minDpr, Math.min(maxDpr, nativeDpr));

  return {
    tier,
    minDpr,
    maxDpr,
    initialDpr,
    antialias: preset.antialias,
    shadows: preset.shadows,
    shadowMapSize: preset.shadowMapSize,
    snowFlakes: preset.snowFlakes,
    curtainSegments: [...preset.curtainSegments] as [number, number],
  };
}
