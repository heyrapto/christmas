'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MUSIC_SRC = '/nastelbom-we-wish-you-a-merry-christmas-643250.mp3';
const TARGET_VOLUME = 0.42;

/**
 * Manages background Christmas instrumental playback with smooth volume fading
 * and gentle procedural Web Audio chimes for gift/light interactions.
 */
export function useChristmasAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  useEffect(() => {
    // Defer downloading the 3MB soundtrack until the first user gesture so it
    // never competes with the 3D scene assets during initial page load.
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = 0;
    audio.src = MUSIC_SRC;
    audioRef.current = audio;

    const handleEnded = () => setIsPlaying(false);
    const handlePause = () => setIsPlaying(false);
    const handlePlay = () => setIsPlaying(true);

    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('play', handlePlay);

    return () => {
      if (fadeFrameRef.current !== null) {
        cancelAnimationFrame(fadeFrameRef.current);
      }
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('play', handlePlay);
      audio.pause();
      audioRef.current = null;
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
    };
  }, []);

  const rampVolume = useCallback(
    (target: number, durationMs: number, onComplete?: () => void) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (fadeFrameRef.current !== null) {
        cancelAnimationFrame(fadeFrameRef.current);
      }

      const startVol = audio.volume;
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / Math.max(1, durationMs));
        const eased = 1 - Math.pow(1 - t, 3);
        audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * eased));

        if (t < 1) {
          fadeFrameRef.current = requestAnimationFrame(tick);
        } else {
          fadeFrameRef.current = null;
          onComplete?.();
        }
      };

      fadeFrameRef.current = requestAnimationFrame(tick);
    },
    []
  );

  const unlockAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.preload !== 'auto') {
      audio.preload = 'auto';
      audio.load();
    }
    if (!audioCtxRef.current && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx();
      }
    }
    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
  }, []);

  const startMusic = useCallback(async () => {
    unlockAudio();
    const audio = audioRef.current;
    if (!audio) return;

    try {
      audio.volume = 0;
      await audio.play();
      setHasStarted(true);
      setIsPlaying(true);
      rampVolume(TARGET_VOLUME, 2400);
    } catch {
      // Browser blocked autoplay; user can start via the music toggle.
      setIsPlaying(false);
    }
  }, [rampVolume, unlockAudio]);

  const toggleMusic = useCallback(async () => {
    unlockAudio();
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      try {
        await audio.play();
        setHasStarted(true);
        setIsPlaying(true);
        rampVolume(TARGET_VOLUME, 900);
      } catch {
        setIsPlaying(false);
      }
    } else {
      rampVolume(0, 500, () => {
        audio.pause();
        setIsPlaying(false);
      });
    }
  }, [rampVolume, unlockAudio]);

  const playSparkleChime = useCallback((variant: 'gift' | 'lights' | 'snow' = 'gift') => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const notes =
      variant === 'gift'
        ? [587.33, 880, 1174.66]
        : variant === 'lights'
          ? [523.25, 659.25, 783.99]
          : [987.77, 1318.51];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(
        variant === 'snow' ? 0.018 : 0.032,
        now + idx * 0.055 + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.6);
    });
  }, []);

  return {
    isPlaying,
    hasStarted,
    unlockAudio,
    startMusic,
    toggleMusic,
    playSparkleChime,
  };
}
