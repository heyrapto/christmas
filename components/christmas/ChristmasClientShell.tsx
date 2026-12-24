'use client';

import dynamic from 'next/dynamic';

const ChristmasExperience = dynamic(
  () => import('@/components/christmas/ChristmasExperience'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-dvh w-screen items-center justify-center bg-radial from-[#2b0c10] via-[#1b0709] to-[#0d0304]">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="font-serif text-xs uppercase tracking-[0.38em] text-[#e5c799]/75 sm:text-sm">
            A Winter Evening Awaits
          </p>
          <span className="text-xs tracking-[0.2em] text-[#e5c799]/55">
            Preparing the stage…
          </span>
        </div>
      </div>
    ),
  }
);

export default function ChristmasClientShell() {
  return <ChristmasExperience />;
}
