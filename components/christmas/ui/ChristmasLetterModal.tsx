'use client';

import { useEffect } from 'react';
import { ChristmasLetterData } from '../data/christmasLetters';

interface ChristmasLetterModalProps {
  letter: ChristmasLetterData | null;
  onClose: () => void;
}

/**
 * Full-screen heirloom Christmas parchment letter that unfolds in 3D perspective
 * when a floating letter emerging from a gift box is clicked.
 */
export function ChristmasLetterModal({ letter, onClose }: ChristmasLetterModalProps) {
  useEffect(() => {
    if (!letter) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [letter, onClose]);

  if (!letter) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="christmas-letter-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d0505]/78 p-3 backdrop-blur-md sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-letter-unfold relative flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#cfa86a]/60 bg-gradient-to-b from-[#fbf4e4] via-[#f6ebd3] to-[#eddcb9] text-[#2f1512] shadow-[0_32px_90px_rgba(0,0,0,0.75)]"
      >
        {/* Subtle inner antique-gold filigree frame */}
        <div className="pointer-events-none absolute inset-3 rounded-lg border border-[#b98d4b]/35 sm:inset-5" />
        <div className="pointer-events-none absolute inset-4 rounded-md border border-[#b98d4b]/18 sm:inset-6" />

        {/* Unfolding top envelope crease shadow */}
        <div className="animate-flap-unfold pointer-events-none h-2 w-full bg-gradient-to-b from-[#b98d4b]/20 to-transparent" />

        <div className="relative flex-1 overflow-y-auto px-5 py-6 sm:px-14 sm:py-12">
          {/* Postmark & tradition header */}
          <div className="flex flex-col items-center gap-2.5 text-center sm:gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#e9c88c]/70 shadow-[0_4px_14px_rgba(0,0,0,0.28)] sm:h-11 sm:w-11"
              style={{ backgroundColor: letter.sealColor }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="h-4 w-4 text-[#f7e2b5] sm:h-5 sm:w-5"
              >
                <path d="M12 2.5 14.6 8.6l6.6.6-5 4.4 1.5 6.4L12 16.6 6.3 20l1.5-6.4-5-4.4 6.6-.6L12 2.5Z" />
              </svg>
            </div>

            <span className="text-[10px] font-medium tracking-[0.2em] text-[#7a4b31]/80 uppercase sm:text-[11px] sm:tracking-[0.26em]">
              {letter.traditionLabel} · {letter.postmark}
            </span>

            <h2
              id="christmas-letter-title"
              className="mt-1 font-serif text-2xl font-semibold tracking-wide text-[#421318] sm:text-4xl"
            >
              {letter.title}
            </h2>

            <div className="mt-1 flex items-center gap-3 opacity-60">
              <span className="h-px w-10 bg-[#8d5c37] sm:w-12" />
              <span className="h-1.5 w-1.5 rotate-45 bg-[#8d5c37]" />
              <span className="h-px w-10 bg-[#8d5c37] sm:w-12" />
            </div>
          </div>

          {/* Letter body */}
          <div className="mx-auto mt-5 max-w-xl space-y-4 font-serif text-base leading-relaxed text-[#381b16] sm:mt-8 sm:space-y-5 sm:text-[21px] sm:leading-[1.75]">
            <p className="italic text-[#5c2623]">{letter.salutation}</p>

            {letter.paragraphs.map((para, idx) => (
              <p
                key={idx}
                className={
                  letter.isPoem
                    ? 'whitespace-pre-line text-center italic text-[#3c1a18]'
                    : 'text-[#351a15]'
                }
              >
                {para}
              </p>
            ))}

            <div className="pt-4 text-right">
              <p className="italic text-[#613429]">{letter.closing}</p>
              <p className="mt-1 text-xl font-semibold tracking-wide text-[#4a151b] sm:text-2xl">
                {letter.signature}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="relative flex items-center justify-center border-t border-[#b98d4b]/25 bg-[#efe0c1]/70 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#7c4d2d]/45 bg-[#44151a] px-7 py-2.5 text-xs font-medium tracking-[0.22em] text-[#f8ead0] uppercase shadow-[0_6px_20px_rgba(68,21,26,0.28)] transition-all duration-300 hover:scale-[1.03] hover:bg-[#591c23] active:scale-[0.98]"
          >
            Fold &amp; Keep
          </button>
        </div>
      </div>
    </div>
  );
}
