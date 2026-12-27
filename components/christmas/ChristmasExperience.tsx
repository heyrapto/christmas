'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useChristmasAudio } from './audio/useChristmasAudio';
import { CHRISTMAS_LETTERS } from './data/christmasLetters';
import { PENGUIN_SNOWMAN_CONVERSATIONS } from './data/conversations';
import { detectPerformanceProfile } from './performance';
import { ChristmasTreeScene } from './scene/ChristmasTreeScene';
import { EnvironmentStage } from './scene/EnvironmentStage';
import { InteractiveGifts } from './scene/InteractiveGifts';
import { PenguinActor } from './scene/PenguinActor';
import { getSceneLayout } from './scene/responsiveLayout';
import { ResponsiveRig } from './scene/ResponsiveRig';
import {
  createPhysicsWorld,
  ScenePhysicsWorld,
  stepScenePhysics,
} from './scene/scenePhysics';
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

function PhysicsStepper({
  physicsWorldRef,
  active,
}: {
  physicsWorldRef: React.MutableRefObject<ScenePhysicsWorld>;
  active: boolean;
}) {
  useFrame((_, delta) => {
    if (!active) return;
    stepScenePhysics(physicsWorldRef.current, delta);
  });
  return null;
}

/**
 * Gently lowers device pixel ratio when average frame times stay below ~35fps
 * and restores it when there is clear headroom. Skips the initial warm-up
 * period so shader compilation and asset uploads don't trigger a downgrade.
 */
function AdaptiveDpr({
  initial,
  min,
  max,
}: {
  initial: number;
  min: number;
  max: number;
}) {
  const setDpr = useThree((state) => state.setDpr);
  const currentRef = useRef(initial);
  const accRef = useRef(0);
  const framesRef = useRef(0);
  const cooldownRef = useRef(0);
  const warmupRef = useRef(2.5);

  useFrame((_, delta) => {
    if (delta > 0.25) return;
    if (warmupRef.current > 0) {
      warmupRef.current -= delta;
      return;
    }
    accRef.current += delta;
    framesRef.current += 1;
    cooldownRef.current = Math.max(0, cooldownRef.current - delta);
    if (framesRef.current < 45) return;

    const avg = accRef.current / framesRef.current;
    accRef.current = 0;
    framesRef.current = 0;
    if (cooldownRef.current > 0) return;

    let next = currentRef.current;
    if (avg > 1 / 32) {
      next = Math.max(min, currentRef.current - 0.25);
    } else if (avg < 1 / 70 && currentRef.current < max) {
      next = Math.min(max, currentRef.current + 0.25);
    } else {
      return;
    }

    if (Math.abs(next - currentRef.current) < 0.01) return;
    currentRef.current = next;
    setDpr(next);
    cooldownRef.current = 1.2;
  });

  return null;
}

/**
 * Full-screen interactive 3D Christmas world combining:
 * - Velvet curtain reveal with ice-skating penguin & "Hi!" greeting
 * - Responsive camera & proportional scales across desktop and mobile devices
 * - Real-time ground-plane rigid-body collisions (gifts, tree, snowman, skating penguin)
 * - Alternating speech-bubble conversations between the penguin and snowman
 * - Unfolding heirloom Christmas letters inside each present
 */
export default function ChristmasExperience() {
  const [phase, setPhase] = useState<ExperiencePhase>('loading');
  const [lightPattern, setLightPattern] = useState<LightPattern>('warm_glow');
  const [patternNoticeVisible, setPatternNoticeVisible] = useState(false);
  const [showMerryChristmas, setShowMerryChristmas] = useState(false);
  const [activeLetterId, setActiveLetterId] = useState<string | null>(null);
  const [isDraggingObject, setIsDraggingObject] = useState(false);
  const [greetSignal, setGreetSignal] = useState(0);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });
  const [quality] = useState(() => detectPerformanceProfile());

  const [penguinSpeech, setPenguinSpeech] = useState<string | null>(null);
  const [snowmanSpeech, setSnowmanSpeech] = useState<string | null>(null);

  const physicsWorldRef = useRef<ScenePhysicsWorld>(createPhysicsWorld());
  const burstQueueRef = useRef<SnowBurstEvent[]>([]);
  const openProgressRef = useRef(0);
  const tugStrengthRef = useRef(0);
  const burstIdRef = useRef(1);
  const patternTimerRef = useRef<number | null>(null);
  const dialogueTimersRef = useRef<number[]>([]);
  const bonkTimerRef = useRef<number | null>(null);
  const convoIndexRef = useRef(0);
  const lastConvoTimeRef = useRef(0);

  const { isPlaying, unlockAudio, startMusic, toggleMusic, playSparkleChime } =
    useChristmasAudio();

  useEffect(() => {
    const updateViewport = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  const layout = useMemo(
    () => getSceneLayout(viewport.width, viewport.height),
    [viewport.width, viewport.height]
  );

  // Sync responsive world colliders whenever viewport tier changes
  useEffect(() => {
    const world = physicsWorldRef.current;
    world.maxRadius = layout.maxPlayRadius;
    world.tree.radius = 0.44 * layout.treeScale;
    world.snowman.x = layout.snowmanPos[0];
    world.snowman.z = layout.snowmanPos[2];
    world.snowman.radius = 0.39 * layout.snowmanScale;
  }, [layout]);

  const clearDialogueTimers = useCallback(() => {
    for (const id of dialogueTimersRef.current) {
      window.clearTimeout(id);
    }
    dialogueTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      if (patternTimerRef.current !== null) {
        window.clearTimeout(patternTimerRef.current);
      }
      if (bonkTimerRef.current !== null) {
        window.clearTimeout(bonkTimerRef.current);
      }
      clearDialogueTimers();
    };
  }, [clearDialogueTimers]);

  const spawnBurst = useCallback(
    (origin: [number, number, number], palette: 'snow' | 'gold' = 'snow') => {
      const id = burstIdRef.current++;
      const queue = burstQueueRef.current;
      queue.push({ id, origin, createdAt: Date.now(), palette });
      // Keep the queue bounded if many wake events fire between frames.
      if (queue.length > 24) {
        queue.splice(0, queue.length - 24);
      }
    },
    []
  );

  // Wire physics impact callbacks (tree bonk, gift slide/spin, snowman wobble)
  useEffect(() => {
    physicsWorldRef.current.callbacks = {
      onTreeBump: (point, heavy) => {
        spawnBurst(point, heavy ? 'gold' : 'snow');
        playSparkleChime(heavy ? 'lights' : 'snow');
      },
      onGiftHit: (point) => {
        spawnBurst(point, 'snow');
      },
      onSnowmanBump: (point, heavy) => {
        spawnBurst(point, 'snow');
        if (heavy) {
          setGreetSignal((s) => s + 1);
          playSparkleChime('snow');
        }
      },
      onPenguinBonk: (kind) => {
        // Brief funny reaction bubble when penguin slams into the tree or snowman
        if (dialogueTimersRef.current.length > 0) return;
        if (bonkTimerRef.current !== null) {
          window.clearTimeout(bonkTimerRef.current);
        }
        if (kind === 'tree') {
          setPenguinSpeech('Whoa—sturdy pine!');
          bonkTimerRef.current = window.setTimeout(() => setPenguinSpeech(null), 1450);
        } else {
          setSnowmanSpeech('Easy there, skater!');
          bonkTimerRef.current = window.setTimeout(() => setSnowmanSpeech(null), 1450);
        }
      },
    };
  }, [playSparkleChime, spawnBurst]);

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

  const handleMeetSnowman = useCallback(() => {
    const now = Date.now();
    if (now - lastConvoTimeRef.current < 8500) return;
    lastConvoTimeRef.current = now;

    clearDialogueTimers();
    if (bonkTimerRef.current !== null) {
      window.clearTimeout(bonkTimerRef.current);
      bonkTimerRef.current = null;
    }

    const lines =
      PENGUIN_SNOWMAN_CONVERSATIONS[
        convoIndexRef.current % PENGUIN_SNOWMAN_CONVERSATIONS.length
      ];
    convoIndexRef.current += 1;

    let offsetMs = 0;
    for (const line of lines) {
      const startId = window.setTimeout(() => {
        if (line.speaker === 'penguin') {
          setSnowmanSpeech(null);
          setPenguinSpeech(line.text);
        } else {
          setPenguinSpeech(null);
          setSnowmanSpeech(line.text);
        }
      }, offsetMs);
      dialogueTimersRef.current.push(startId);
      offsetMs += line.durationMs;
    }

    const endId = window.setTimeout(() => {
      setPenguinSpeech(null);
      setSnowmanSpeech(null);
      dialogueTimersRef.current = [];
    }, offsetMs);
    dialogueTimersRef.current.push(endId);
  }, [clearDialogueTimers]);

  const handleSelectLetter = useCallback(
    (giftId: string) => {
      setActiveLetterId(giftId);
      playSparkleChime('gift');
    },
    [playSparkleChime]
  );

  const canInteract = phase === 'revealed' && activeLetterId === null;
  const activeLetter = activeLetterId ? CHRISTMAS_LETTERS[activeLetterId] ?? null : null;

  const glConfig = useMemo(
    () => ({
      antialias: quality.antialias,
      powerPreference: 'high-performance' as const,
      toneMapping: THREE.ACESFilmicToneMapping,
      toneMappingExposure: 1.08,
      alpha: false,
      stencil: false,
      depth: true,
    }),
    [quality.antialias]
  );

  const cameraConfig = useMemo(
    () => ({
      fov: 42,
      near: 0.1,
      far: 65,
      position: layout.cameraPos,
    }),
    [layout.cameraPos]
  );

  return (
    <main className="relative h-dvh w-screen select-none overflow-hidden bg-[#19080a]">
      <Canvas
        shadows={quality.shadows}
        dpr={quality.initialDpr}
        camera={cameraConfig}
        gl={glConfig}
      >
        <AdaptiveDpr
          initial={quality.initialDpr}
          min={quality.minDpr}
          max={quality.maxDpr}
        />

        <ResponsiveRig
          phase={phase}
          layout={layout}
          isDraggingObject={isDraggingObject}
        />

        {/* Closed velvet curtains stay visible immediately even while GLBs stream in */}
        <VelvetCurtains
          openProgressRef={openProgressRef}
          tugStrengthRef={tugStrengthRef}
          segments={quality.curtainSegments}
        />

        <EnvironmentStage
          onSceneClick={handleSnowBurst}
          canInteract={canInteract}
          shadowMapSize={quality.shadowMapSize}
        />
        <SnowSystem
          burstQueueRef={burstQueueRef}
          flakeCount={quality.snowFlakes}
        />

        <Suspense fallback={null}>
          <SceneReadinessWatcher onReady={handleSceneReady} />

          <ChristmasTreeScene
            treeScale={layout.treeScale}
            lightPattern={lightPattern}
            physicsWorldRef={physicsWorldRef}
            onToggleLights={handleToggleLights}
            onSparkleBurst={handleSnowBurst}
            canInteract={canInteract}
          />

          <InteractiveGifts
            giftScale={layout.giftScale}
            giftPositions={layout.giftPositions}
            physicsWorldRef={physicsWorldRef}
            onGiftOpen={handleGiftOpen}
            onSelectLetter={handleSelectLetter}
            onDragStateChange={setIsDraggingObject}
            onSnowDrop={(pt) => handleSnowBurst(pt, 'snow')}
            canInteract={canInteract}
          />

          <SnowmanActor
            position={layout.snowmanPos}
            snowmanScale={layout.snowmanScale}
            physicsWorldRef={physicsWorldRef}
            greetSignal={greetSignal}
            speechText={snowmanSpeech}
            onSparkleBurst={handleSnowBurst}
            canInteract={canInteract}
          />

          <PenguinActor
            phase={phase}
            layout={layout}
            physicsWorldRef={physicsWorldRef}
            openProgressRef={openProgressRef}
            tugStrengthRef={tugStrengthRef}
            speechText={penguinSpeech}
            onCurtainsStartOpening={handleCurtainsStartOpening}
            onRevealComplete={handleRevealComplete}
            onGreetSnowman={handleGreetSnowman}
            onMeetSnowman={handleMeetSnowman}
            onSparkleBurst={handleSnowBurst}
            onSnowWake={handleSnowWake}
            onDragStateChange={setIsDraggingObject}
          />

          <PhysicsStepper
            physicsWorldRef={physicsWorldRef}
            active={phase === 'revealed'}
          />
        </Suspense>
      </Canvas>

      <SceneHUD
        phase={phase}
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
