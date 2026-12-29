import { dayLabel, SCHEDULE_DAYS, type EventKind, type ScheduleEvent } from '@/lib/schedule';

const KIND: Record<EventKind, [string, string]> = {
  class: ['Class', 'bg-blue-100 text-blue-800'],
  live: ['Live', 'bg-cyan-100 text-cyan-800'],
  assignment: ['Due', 'bg-amber-100 text-amber-800'],
  test: ['Test', 'bg-purple-100 text-purple-800'],
  holiday: ['Holiday', 'bg-emerald-100 text-emerald-800'],
};

export default function ScheduleList({ events }: { events: ScheduleEvent[] }) {
  if (!events.length) return <p className="card p-8 text-center text-sm text-gray-500">Nothing is scheduled in the next {SCHEDULE_DAYS} days.</p>;
  const days = Array.from(new Set(events.map((e) => e.day)));
  return (
    <div className="space-y-4">
      {days.map((day) => (
        <section key={day} className="card p-4">
          <h2 className="mb-2 font-display text-sm font-bold text-gray-900">{dayLabel(day)}</h2>
          <ul className="divide-y divide-gray-100">
            {events.filter((e) => e.day === day).map((event, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="w-24 shrink-0 text-xs tabular-nums text-gray-500">{event.time || 'All day'}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${KIND[event.kind][1]}`}>{KIND[event.kind][0]}</span>
                <span className="font-medium text-gray-900">{event.title}</span>
                <span className="text-xs text-gray-500">{event.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
