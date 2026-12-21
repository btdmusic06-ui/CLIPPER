'use client';

import { motion } from 'motion/react';
import { useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

export function RawPolished() {
  const reduced = useReducedMotion();
  const [polished, setPolished] = useState(true);

  return (
    <div className="mt-10 glow-card rounded-[28px] border border-white/[0.13] p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">Record it rough. Post it polished.</h3>
          <p className="text-sm text-zinc-400 mt-2 max-w-xl">Toggle the Studio preview between the source framing and a captioned 9:16 revision. The live editor uses the same controls after a project finishes processing.</p>
        </div>
        <div className="flex rounded-full border border-white/10 p-1 bg-black/40">
          <button type="button" onClick={() => setPolished(false)} className={`rounded-full px-4 py-2 text-sm font-semibold ${!polished ? 'bg-white text-black' : 'text-zinc-300'}`}>Raw</button>
          <button type="button" onClick={() => setPolished(true)} className={`rounded-full px-4 py-2 text-sm font-semibold ${polished ? 'bg-white text-black' : 'text-zinc-300'}`}>Polished</button>
        </div>
      </div>
      <div className="mt-8 grid md:grid-cols-2 gap-6 items-center">
        <motion.div
          layout={!reduced}
          className={`mx-auto bg-black border border-white/10 overflow-hidden ${polished ? 'w-[220px] aspect-[9/16] rounded-[28px]' : 'w-full max-w-md aspect-video rounded-2xl'}`}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="w-full h-full relative bg-gradient-to-br from-zinc-800 to-black">
            {polished ? (
              <>
                <p className="absolute top-4 inset-x-3 text-center text-sm font-black">PRODUCT WALKTHROUGH</p>
                <p className="absolute bottom-10 inset-x-3 text-center text-lg font-extrabold">
                  SHIP THE <span className="text-cyan-300">CLIP</span> TODAY
                </p>
              </>
            ) : (
              <p className="absolute inset-0 grid place-items-center text-sm text-zinc-500">Uncropped source frame</p>
            )}
          </div>
        </motion.div>
        <ul className="space-y-3 text-sm text-zinc-300">
          <li className={polished ? 'text-white' : 'text-zinc-500'}>9:16 reframe with optional face tracking</li>
          <li className={polished ? 'text-white' : 'text-zinc-500'}>Word-level captions in karaoke, clean, or bold styles</li>
          <li className={polished ? 'text-white' : 'text-zinc-500'}>Brand logo overlay saved into the revision settings</li>
          <li className={polished ? 'text-white' : 'text-zinc-500'}>Speech denoise and loudness cleanup when FFmpeg filters are available</li>
        </ul>
      </div>
    </div>
  );
}
