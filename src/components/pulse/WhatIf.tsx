'use client';

import { useState } from 'react';
import { blendScore, levelFor, LEVEL_LABEL, type PulseFactor } from '@/lib/pulse';

/** Move a slider to see how the pulse score would change. Nothing is saved. */
export default function WhatIf({ factors }: { factors: PulseFactor[] }) {
  const [values, setValues] = useState(() => factors.map((f) => f.value ?? 0));
  const [touched, setTouched] = useState<boolean[]>(() => factors.map((f) => f.value !== null));
  const score = blendScore(factors.map((f, i) => ({ weight: f.weight, value: touched[i] ? values[i] : null })));

  return (
    <div className="space-y-3">
      {factors.map((factor, i) => (
        <label key={factor.key} className="block text-sm">
          <span className="flex justify-between text-gray-700"><span>{factor.label}</span><b>{touched[i] ? `${values[i]}%` : '—'}</b></span>
          <input
            type="range" min={0} max={100} value={values[i]} className="w-full accent-brand-600"
            onChange={(event) => {
              setValues(values.map((v, n) => (n === i ? Number(event.target.value) : v)));
              setTouched(touched.map((t, n) => (n === i ? true : t)));
            }}
          />
        </label>
      ))}
      <p className="text-sm text-gray-700" aria-live="polite">
        Projected pulse: <b className="text-lg text-gray-900">{score ?? '—'}</b> · {LEVEL_LABEL[levelFor(score)]}
      </p>
    </div>
  );
}
