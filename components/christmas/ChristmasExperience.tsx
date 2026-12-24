'use client';

import { useProgress } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useChristmasAudio } from './audio/useChristmasAudio';
import { CHRISTMAS_LETTERS } from './data/christmasLetters';
import { ChristmasTreeScene } from './scene/ChristmasTreeScene';
import { EnvironmentStage } from './scene/EnvironmentStage';
import { InteractiveGifts } from './scene/InteractiveGifts';
import { PenguinActor } from './scene/PenguinActor';
import { ResponsiveRig } from './scene/ResponsiveRig';
import { SnowmanActor } from './scene/SnowmanActor';
import { SnowSystem } from './scene/SnowSystem';
import { VelvetCurtains } from './scene/VelvetCurtains';
import {
  ExperiencePhase,
  LIGHT_PATTERN_ORDER,
  LightPattern,
  SnowBurstEvent,
} from './types';
import { ChristmasLetterModal } from './ui/ChristmasLetterModal';
import { SceneHUD } from './ui/SceneHUD';

function SceneReadinessWatcher({ onReady }: { onReady: () => void }) {
  const firedRef = useRef(false);

  // Commits only once all sibling useGLTF models inside <Suspense> have resolved
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!firedRef.current) {
        firedRef.current = true;
        onReady();
      }
    });
    return () => cancelAnimationFrame(id);
  }, [onReady]);

  return null;
}

/**
 * Full-screen interactive 3D Christmas world combining the velvet curtain opening,
 * penguin cameo performance, glowing Christmas tree, presents, snowman, snow, and music.
 */
export default function ChristmasExperience() {
  const [phase, setPhase] = useState<ExperiencePhase>('loading');
  const [lightPattern, setLightPattern] = useState<LightPattern>('warm_glow');
  const [patternNoticeVisible, setPatternNoticeVisible] = useState(false);
  const [showMerryChristmas, setShowMerryChristmas] = useState(false);
  const [activeLetterId, setActiveLetterId] = useState<string | null>(null);
  const [isDraggingObject, setIsDraggingObject] = useState(false);
  const [burstEvents, setBurstEvents] = useState<SnowBurstEvent[]>([]);
  const [greetSignal, setGreetSignal] = useState(0);
  const [isMobile, setIsMobile] = useState(false);

  const { progress } = useProgress();
  const openProgressRef = useRef(0);
  const tugStrengthRef = useRef(0);
  const burstIdRef = useRef(1);
  const patternTimerRef = useRef<number | null>(null);

  const { isPlaying, unlockAudio, startMusic, toggleMusic, playSparkleChime } =
    useChristmasAudio();

  useEffect(() => {
    const updateMobile = () => setIsMobile(window.innerWidth < 768);
    updateMobile();
    window.addEventListener('resize', updateMobile);
    return () => window.removeEventListener('resize', updateMobile);
  }, []);

  useEffect(() => {
    return () => {
      if (patternTimerRef.current !== null) {
        window.clearTimeout(patternTimerRef.current);
      }
    };
  }, []);

  const handleSceneReady = useCallback(() => {
    setPhase((prev) => (prev === 'loading' ? 'curtains_closed' : prev));
  }, []);

  const handleEnterChristmas = useCallback(() => {
    if (phase !== 'curtains_closed') return;
    unlockAudio();
    setPhase('penguin_entering');
  }, [phase, unlockAudio]);

  const handleCurtainsStartOpening = useCallback(() => {
    setPhase('curtains_opening');
    void startMusic();
  }, [startMusic]);

  const handleRevealComplete = useCallback(() => {
    setPhase('revealed');
    window.setTimeout(() => {
      setShowMerryChristmas(true);
    }, 280);
  }, []);

  const spawnBurst = useCallback(
    (origin: [number, number, number], palette: 'snow' | 'gold' = 'snow') => {
      const id = burstIdRef.current++;
      setBurstEvents((prev) => [...prev.slice(-6), { id, origin, createdAt: Date.now(), palette }]);
    },
    []
  );

  const handleToggleLights = useCallback(() => {
    setLightPattern((prev) => {
      const idx = LIGHT_PATTERN_ORDER.indexOf(prev);
      return LIGHT_PATTERN_ORDER[(idx + 1) % LIGHT_PATTERN_ORDER.length];
    });
    playSparkleChime('lights');
    setPatternNoticeVisible(true);
    if (patternTimerRef.current !== null) {
      window.clearTimeout(patternTimerRef.current);
    }
    patternTimerRef.current = window.setTimeout(() => {
      setPatternNoticeVisible(false);
    }, 2400);
  }, [playSparkleChime]);

  const handleGiftOpen = useCallback(
    (point: [number, number, number]) => {
      spawnBurst(point, 'gold');
      playSparkleChime('gift');
    },
    [playSparkleChime, spawnBurst]
  );

  const handleSnowBurst = useCallback(
    (point: [number, number, number], palette: 'snow' | 'gold' = 'snow') => {
      spawnBurst(point, palette);
      playSparkleChime('snow');
    },
    [playSparkleChime, spawnBurst]
  );

  const handleSnowWake = useCallback(
    (point: [number, number, number]) => {
      spawnBurst(point, 'snow');
    },
    [spawnBurst]
  );

  const handleGreetSnowman = useCallback(() => {
    setGreetSignal((s) => s + 1);
  }, []);

  const handleSelectLetter = useCallback(
    (giftId: string) => {
      setActiveLetterId(giftId);
      playSparkleChime('gift');
    },
    [playSparkleChime]
  );

  const canInteract = phase === 'revealed' && activeLetterId === null;
  const activeLetter = activeLetterId ? CHRISTMAS_LETTERS[activeLetterId] ?? null : null;

  return (
    <main className="relative h-dvh w-screen select-none overflow-hidden bg-[#19080a]">
      <Canvas
        shadows
        dpr={isMobile ? [1, 1.5] : [1, 2]}
        camera={{ fov: 42, near: 0.1, far: 65, position: [0, 1.48, 6.15] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <ResponsiveRig phase={phase} isDraggingObject={isDraggingObject} />

        {/* Closed velvet curtains stay visible immediately even while GLBs stream in */}
        <VelvetCurtains
          openProgressRef={openProgressRef}
          tugStrengthRef={tugStrengthRef}
        />

        <EnvironmentStage onSceneClick={handleSnowBurst} canInteract={canInteract} />
        <SnowSystem burstEvents={burstEvents} isMobile={isMobile} />

        <Suspense fallback={null}>
          <SceneReadinessWatcher onReady={handleSceneReady} />

          <ChristmasTreeScene
            lightPattern={lightPattern}
            onToggleLights={handleToggleLights}
            onSparkleBurst={handleSnowBurst}
            canInteract={canInteract}
          />

          <InteractiveGifts
            onGiftOpen={handleGiftOpen}
            onSelectLetter={handleSelectLetter}
            onDragStateChange={setIsDraggingObject}
            onSnowDrop={(pt) => handleSnowBurst(pt, 'snow')}
            canInteract={canInteract}
          />

          <SnowmanActor
            position={isMobile ? [1.36, 0, 0.96] : [2.35, 0, 0.35]}
            greetSignal={greetSignal}
            onSparkleBurst={handleSnowBurst}
            canInteract={canInteract}
          />

          <PenguinActor
            phase={phase}
            isCompactViewport={isMobile}
            openProgressRef={openProgressRef}
            tugStrengthRef={tugStrengthRef}
            onCurtainsStartOpening={handleCurtainsStartOpening}
            onRevealComplete={handleRevealComplete}
            onGreetSnowman={handleGreetSnowman}
            onSparkleBurst={handleSnowBurst}
            onSnowWake={handleSnowWake}
            onDragStateChange={setIsDraggingObject}
          />
        </Suspense>
      </Canvas>

      <SceneHUD
        phase={phase}
        loadProgress={progress}
        isPlaying={isPlaying}
        showMerryChristmas={showMerryChristmas}
        lightPattern={lightPattern}
        patternNoticeVisible={patternNoticeVisible}
        onEnterChristmas={handleEnterChristmas}
        onToggleMusic={() => void toggleMusic()}
      />

      <ChristmasLetterModal
        letter={activeLetter}
        onClose={() => setActiveLetterId(null)}
      />
    </main>
  );
}
