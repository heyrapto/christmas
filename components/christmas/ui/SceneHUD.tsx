'use client';

import { useProgress } from '@react-three/drei';
import { ExperiencePhase, LIGHT_PATTERN_LABELS, LightPattern } from '../types';

interface SceneHUDProps {
  phase: ExperiencePhase;
  isPlaying: boolean;
  showMerryChristmas: boolean;
  lightPattern: LightPattern;
  patternNoticeVisible: boolean;
  onEnterChristmas: () => void;
  onToggleMusic: () => void;
}

/**
 * Ultra-minimal, cinematic overlay controls:
 * - Closed-curtain invitation seal ("Enter Christmas") to unlock audio & start the show
 * - "Merry Christmas" typography reveal after curtains open & music begins
 * - Subtle music pause/resume pill and transient light-pattern whisper after reveal
 */
/**
 * Isolated loader progress subscriber so asset-loading store updates only
 * re-render this tiny leaf instead of the whole 3D experience tree.
 */
function LoadingProgress() {
  const { progress } = useProgress();
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="h-px w-36 overflow-hidden bg-[#d4a56a]/20">
        <div
          className="h-full bg-gradient-to-r from-[#b88649] via-[#f2d6a2] to-[#b88649] transition-all duration-300"
          style={{ width: `${Math.max(8, Math.round(progress))}%` }}
        />
      </div>
      <span className="text-xs tracking-[0.2em] text-[#e5c799]/60">
        Preparing the stage…
      </span>
    </div>
  );
}

export function SceneHUD({
  phase,
  isPlaying,
  showMerryChristmas,
  lightPattern,
  patternNoticeVisible,
  onEnterChristmas,
  onToggleMusic,
}: SceneHUDProps) {
  const showCurtainPrompt = phase === 'loading' || phase === 'curtains_closed';
  const showMusicControl = phase === 'curtains_opening' || phase === 'revealed';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Closed curtain invitation */}
      {showCurtainPrompt && (
        <div
          className={`pointer-events-auto absolute inset-0 flex flex-col items-center justify-center px-6 transition-opacity duration-700 ${
            phase === 'curtains_closed' ? 'cursor-pointer' : 'cursor-wait'
          }`}
          onClick={() => {
            if (phase === 'curtains_closed') {
              onEnterChristmas();
            }
          }}
        >
          {/* Delicate antique-gold vertical seam gleam */}
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-[#d4a56a]/20 to-transparent" />

          <div className="relative flex flex-col items-center gap-6 text-center">
            <p className="font-serif text-xs uppercase tracking-[0.38em] text-[#e5c799]/75 sm:text-sm">
              A Winter Evening Awaits
            </p>

            {phase === 'loading' ? (
              <LoadingProgress />
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEnterChristmas();
                }}
                className="group relative inline-flex items-center gap-3 rounded-full border border-[#ddb87c]/45 bg-[#200b0d]/75 px-8 py-3.5 text-sm font-medium tracking-[0.22em] text-[#f5e3c3] uppercase shadow-[0_12px_45px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-500 hover:scale-[1.03] hover:border-[#f0cf93]/80 hover:bg-[#2d1013]/85 hover:shadow-[0_0_32px_rgba(224,176,105,0.28)] active:scale-[0.98]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#ecc888] shadow-[0_0_8px_#ecc888] transition-transform duration-500 group-hover:scale-125" />
                <span>Enter Christmas</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Graceful "Merry Christmas" reveal in the night sky after curtains open & music plays */}
      {showMerryChristmas && (
        <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center justify-center px-4 text-center sm:top-5">
          <div className="animate-merry-title flex flex-col items-center gap-1">
            <div className="flex items-center gap-2.5 opacity-70 sm:gap-3">
              <span className="h-px w-6 bg-gradient-to-r from-transparent to-[#e4bf82] sm:w-12" />
              <span className="h-1 w-1 rotate-45 bg-[#f2d297]" />
              <span className="h-px w-6 bg-gradient-to-l from-transparent to-[#e4bf82] sm:w-12" />
            </div>
            <h1 className="font-serif text-xl font-medium tracking-[0.16em] text-[#f7e7cc] uppercase drop-shadow-[0_4px_24px_rgba(255,210,130,0.32)] sm:text-3xl sm:tracking-[0.2em]">
              Merry Christmas
            </h1>
          </div>
        </div>
      )}

      {/* Subtle bottom discovery whisper & light pattern notice */}
      {phase === 'revealed' && (
        <div className="absolute inset-x-0 bottom-16 flex flex-col items-center gap-1.5 px-3 md:bottom-6">
          <div
            className={`rounded-full border border-[#d8b377]/25 bg-[#1b0e0c]/65 px-3 py-1 text-[10px] tracking-[0.14em] text-[#f0d8b2] uppercase backdrop-blur-md transition-all duration-500 sm:px-3.5 sm:py-1.5 sm:text-[11px] sm:tracking-[0.16em] ${
              patternNoticeVisible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-1 opacity-0'
            }`}
          >
            Lights: {LIGHT_PATTERN_LABELS[lightPattern]}
          </div>
          <p className="max-w-[calc(100vw-1.5rem)] rounded-full border border-[#d8b377]/20 bg-[#1c0d0c]/60 px-3 py-1 text-center text-[10px] tracking-[0.06em] text-[#f2dfc2]/80 backdrop-blur-md transition-opacity duration-700 md:max-w-[calc(100vw-17rem)] md:px-3.5 md:text-[11px] md:tracking-[0.08em]">
            Click gifts for letters · Drag boxes or skate penguin · Click tree or snow
          </p>
        </div>
      )}

      {/* Bottom-right elegant music toggle */}
      {showMusicControl && (
        <div className="pointer-events-auto absolute right-4 bottom-4 sm:right-7 sm:bottom-7">
          <button
            type="button"
            onClick={onToggleMusic}
            aria-label={isPlaying ? 'Pause Christmas music' : 'Play Christmas music'}
            className="group flex items-center gap-2.5 rounded-full border border-[#d9b478]/35 bg-[#1c0d0c]/72 px-4 py-2.5 text-xs tracking-[0.14em] text-[#f2dfc2] shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all duration-300 hover:border-[#efd098]/70 hover:bg-[#2a1311]/85"
          >
            <span className="flex h-4 w-4 items-center justify-center text-[#ecc785]">
              {isPlaying ? (
                <svg viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
                  <rect x="3" y="2.5" width="3.2" height="11" rx="0.9" />
                  <rect x="9.8" y="2.5" width="3.2" height="11" rx="0.9" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5 translate-x-[1px]">
                  <path d="M4 2.8a.7.7 0 0 1 1.06-.6l8.2 5.2a.7.7 0 0 1 0 1.2l-8.2 5.2A.7.7 0 0 1 4 13.2V2.8Z" />
                </svg>
              )}
            </span>
            <span className="hidden sm:inline">
              {isPlaying ? 'Music On' : 'Music Paused'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
