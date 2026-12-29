'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

const LENGTHS = [15, 25, 45];

/** A distraction-free countdown for one study sprint. */
export default function FocusMode() {
  const [minutes, setMinutes] = useState(25);
  const [left, setLeft] = useState(25 * 60);
  const [endsAt, setEndsAt] = useState<number | null>(null);

  // Counting from the end time keeps the clock right when the tab is in the background.
  useEffect(() => {
    if (!endsAt) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      setLeft(remaining);
      if (!remaining) setEndsAt(null);
    }, 250);
    return () => clearInterval(timer);
  }, [endsAt]);

  const reset = (next = minutes) => { setMinutes(next); setLeft(next * 60); setEndsAt(null); };
  const clock = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;

  return (
    <div className="text-center">
      <p className="font-display text-5xl font-black tabular-nums text-gray-900" role="timer">{clock}</p>
      <p className="mt-1 text-xs text-gray-500" aria-live="polite">{left === 0 ? 'Sprint complete. Take a five-minute break.' : endsAt ? 'Stay with one topic until the timer ends.' : 'Pick a length and start.'}</p>
      <div className="mt-3 flex justify-center gap-2">
        {LENGTHS.map((length) => (
          <button key={length} type="button" onClick={() => reset(length)} aria-pressed={minutes === length} className={`min-h-[36px] rounded-full border px-3 text-xs font-bold ${minutes === length ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-gray-200 text-gray-600'}`}>
            {length} min
          </button>
        ))}
      </div>
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm" onClick={() => (endsAt ? setEndsAt(null) : setEndsAt(Date.now() + (left || minutes * 60) * 1000))}>
          {endsAt ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {endsAt ? 'Pause' : 'Start'}
        </button>
        <button type="button" className="btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm" onClick={() => reset()}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
        </button>
      </div>
    </div>
  );
}
