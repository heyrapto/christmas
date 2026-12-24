export type ExperiencePhase =
  | 'loading'
  | 'curtains_closed'
  | 'penguin_entering'
  | 'curtains_opening'
  | 'revealed';

export type LightPattern =
  | 'warm_glow'
  | 'twinkle'
  | 'golden_cascade'
  | 'candlelight';

export interface SnowBurstEvent {
  id: number;
  origin: [number, number, number];
  createdAt: number;
  palette?: 'snow' | 'gold';
}

export interface GiftConfig {
  id: string;
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
}

export const LIGHT_PATTERN_LABELS: Record<LightPattern, string> = {
  warm_glow: 'Warm Hearth Glow',
  twinkle: 'Starlight Twinkle',
  golden_cascade: 'Golden Cascade',
  candlelight: 'Candlelight Flicker',
};

export const LIGHT_PATTERN_ORDER: LightPattern[] = [
  'warm_glow',
  'twinkle',
  'golden_cascade',
  'candlelight',
];
