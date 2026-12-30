import type { ranksFor } from '@/lib/ranks';

export default function RankTable({ rows }: { rows: Awaited<ReturnType<typeof ranksFor>> }) {
  if (!rows.length) return <p className="card p-8 text-center text-sm text-gray-500">Ranks appear after a test is finished and its results are open.</p>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead><tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">{['Test', 'Score', 'Rank', 'Percentile', 'Average', 'Top'].map((h) => <th key={h} className="px-4 py-2">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((r) => (
            <tr key={r.testId}>
              <td className="px-4 py-2 font-medium text-gray-900">{r.title}</td>
              <td className="px-4 py-2">{r.score}%</td>
              <td className="px-4 py-2 font-bold">{r.rank} of {r.total}</td>
              <td className="px-4 py-2">{r.percentile ?? '—'}</td>
              <td className="px-4 py-2">{r.average}%</td>
              <td className="px-4 py-2">{r.top}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
