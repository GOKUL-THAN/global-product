import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Info, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { LEVEL_LABEL, type Pulse, type PulseLevel, type PulseSignal } from '@/lib/pulse';

const LEVEL_COLOR: Record<PulseLevel, string> = { 'on-track': '#34d399', watch: '#fbbf24', 'at-risk': '#f87171', new: '#94a3b8' };
const LEVEL_BADGE: Record<PulseLevel, string> = {
  'on-track': 'bg-emerald-100 text-emerald-800', watch: 'bg-amber-100 text-amber-800',
  'at-risk': 'bg-red-100 text-red-700', new: 'bg-slate-100 text-slate-600',
};

export function LevelBadge({ level }: { level: PulseLevel }) {
  return <span className={clsx('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold', LEVEL_BADGE[level])}>{LEVEL_LABEL[level]}</span>;
}

/** The dark glowing panel that heads every Pulse screen. */
export function HoloPanel({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <section className="holo relative overflow-hidden rounded-2xl p-5 text-white sm:p-7">
      <div className="relative">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-300">{eyebrow}</p>
        <h1 className="mt-1 font-display font-bold !text-white">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-white/75">{subtitle}</p>}
        {children && <div className="mt-5">{children}</div>}
      </div>
    </section>
  );
}

export function ScoreOrb({ score, level, size = 152 }: { score: number | null; level: PulseLevel; size?: number }) {
  const r = 52;
  const length = 2 * Math.PI * r;
  const color = LEVEL_COLOR[level];
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={score === null ? 'No pulse score yet' : `Pulse score ${score} out of 100`} className="shrink-0">
      <circle className="holo-orbit" cx="60" cy="60" r="58" fill="none" stroke={color} strokeOpacity="0.45" strokeDasharray="2 9" />
      <circle cx="60" cy="60" r={r} fill="rgba(2,6,23,0.55)" stroke="rgba(148,163,184,0.25)" strokeWidth="7" />
      <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - (score ?? 0) / 100)} transform="rotate(-90 60 60)" style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      <text x="60" y="62" textAnchor="middle" fontSize="30" fontWeight="800" fill="#fff">{score ?? '—'}</text>
      <text x="60" y="80" textAnchor="middle" fontSize="9" letterSpacing="2" fill="#a5f3fc">PULSE</text>
    </svg>
  );
}

/** Radar of subject averages. With fewer than three subjects a radar has no shape, so bars are shown. */
export function SkillRadar({ mastery }: { mastery: Pulse['mastery'] }) {
  if (!mastery.length) return <p className="text-sm text-gray-500">Subject strengths appear after the first test is graded.</p>;
  const items = mastery.slice(0, 7);
  if (items.length < 3) return <Bars items={items.map((m) => ({ label: m.subject, value: m.value, note: `${m.count} test${m.count > 1 ? 's' : ''}` }))} />;

  const point = (index: number, value: number): [number, number] => {
    const angle = (Math.PI * 2 * index) / items.length - Math.PI / 2;
    return [160 + Math.cos(angle) * value, 130 + Math.sin(angle) * value];
  };
  const ring = (value: number) => items.map((_, i) => point(i, value).join(',')).join(' ');

  return (
    <svg viewBox="-45 0 410 260" className="mx-auto w-full max-w-sm" role="img" aria-label={items.map((m) => `${m.subject} ${m.value}%`).join(', ')}>
      {[25, 50, 75, 100].map((v) => <polygon key={v} points={ring(v * 0.9)} fill="none" stroke="#e2e8f0" />)}
      {items.map((m, i) => <line key={m.subject} x1="160" y1="130" x2={point(i, 90)[0]} y2={point(i, 90)[1]} stroke="#e2e8f0" />)}
      <polygon points={items.map((m, i) => point(i, m.value * 0.9).join(',')).join(' ')} fill="rgba(37,99,235,0.18)" stroke="#2563eb" strokeWidth="2" />
      {items.map((m, i) => {
        const [x, y] = point(i, 108);
        return (
          <text key={m.subject} x={x} y={y} textAnchor={x > 175 ? 'start' : x < 145 ? 'end' : 'middle'} fontSize="10" fill="#475569">
            {m.subject.length > 14 ? `${m.subject.slice(0, 13)}…` : m.subject} {m.value}%
          </text>
        );
      })}
    </svg>
  );
}

export function Bars({ items }: { items: { label: string; value: number | null; note?: string }[] }) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate font-medium text-gray-700">{item.label}{item.note && <span className="ml-1.5 text-xs font-normal text-gray-400">{item.note}</span>}</span>
            <b className="text-gray-900">{item.value === null ? '—' : `${item.value}%`}</b>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-cyan-400" style={{ width: `${item.value ?? 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SignalList({ signals, empty = 'No warnings. Nothing needs attention right now.' }: { signals: PulseSignal[]; empty?: string }) {
  if (!signals.length) return <p className="text-sm text-gray-500">{empty}</p>;
  const style = { good: ['text-emerald-600', CheckCircle2], warn: ['text-amber-600', Info], bad: ['text-red-600', AlertTriangle] } as const;
  return (
    <ul className="space-y-2">
      {signals.map((signal) => {
        const [color, Icon] = style[signal.tone];
        return <li key={signal.text} className="flex gap-2 text-sm text-gray-700"><Icon className={clsx('mt-0.5 h-4 w-4 shrink-0', color)} aria-hidden="true" />{signal.text}</li>;
      })}
    </ul>
  );
}

export function Forecast({ pulse }: { pulse: Pulse }) {
  if (!pulse.forecast) return <p className="text-sm text-gray-500">A score forecast appears after three graded tests.</p>;
  const { next, trend } = pulse.forecast;
  const Icon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus;
  const points = pulse.history.map((v, i) => `${(i / Math.max(1, pulse.history.length - 1)) * 240},${66 - v * 0.6}`).join(' ');
  return (
    <div>
      <p className="flex items-center gap-2 font-display text-3xl font-black text-gray-900">
        {next}% <Icon className={clsx('h-6 w-6', trend === 'up' ? 'text-emerald-600' : trend === 'down' ? 'text-red-600' : 'text-gray-400')} aria-hidden="true" />
      </p>
      <p className="text-xs text-gray-500">Where the next test lands if the recent trend holds. An estimate, not a promise.</p>
      <svg viewBox="0 0 240 70" className="mt-3 w-full" role="img" aria-label={`Recent scores: ${pulse.history.join(', ')}`}>
        <polyline points={points} fill="none" stroke="#2563eb" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

export function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx('card p-5', className)}>
      <h2 className="mb-3 font-display font-bold text-gray-900">{title}</h2>
      {children}
    </section>
  );
}
